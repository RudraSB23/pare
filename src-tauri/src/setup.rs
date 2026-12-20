use crate::hardware::DetectedHardware;
use crate::portable::PortablePaths;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Instant;
use tauri::ipc::Channel;
use tokio::fs::OpenOptions;
use tokio::io::AsyncWriteExt;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize)]
pub struct SetupStatus {
    pub needs_setup: bool,
    pub has_llama_cpu: bool,
    pub has_llama_vulkan: bool,
    pub has_llama_cuda: bool,
    pub has_sd_vulkan: bool,
    pub has_sd_cuda: bool,
    pub llama_cpu_bytes: u64,
    pub llama_vulkan_bytes: u64,
    pub llama_cuda_bytes: u64,
    pub sd_vulkan_bytes: u64,
    pub sd_cuda_bytes: u64,
    pub has_nvidia_gpu: bool,
    pub has_any_gpu: bool,
    pub gpu_name: Option<String>,
    pub gpu_vendor: Option<String>,
    pub local_model_count: usize,
    pub portable_root: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct StarterModelOption {
    pub repo_id: String,
    pub remote_path: String,
    pub category: String,
    pub mmproj_remote_path: Option<String>,
    pub display_name: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SetupOptions {
    pub install_llama_cpu: bool,
    #[serde(default)]
    pub install_llama_vulkan: bool,
    pub install_llama_cuda: bool,
    #[serde(default)]
    pub install_sd_vulkan: bool,
    pub install_sd_cuda: bool,
    pub starter_model: Option<StarterModelOption>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "event", content = "data")]
pub enum SetupProgressEvent {
    Stage {
        step_index: usize,
        total_steps: usize,
        label: String,
        detail: String,
    },
    DownloadProgress {
        label: String,
        downloaded_bytes: u64,
        total_bytes: u64,
        speed_bps: f64,
        eta_secs: Option<u64>,
    },
    Extracting {
        label: String,
    },
    Completed {
        installed_cpu: bool,
        installed_vulkan: bool,
        installed_cuda: bool,
        installed_sd_vulkan: bool,
        installed_sd: bool,
        installed_model: bool,
    },
    Cancelled,
    Error {
        message: String,
    },
}

#[derive(Debug, Clone, Deserialize)]
pub struct GhAsset {
    pub name: String,
    pub browser_download_url: String,
    #[serde(default)]
    pub size: u64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct GhRelease {
    #[serde(default)]
    pub tag_name: String,
    #[serde(default)]
    pub draft: bool,
    #[serde(default)]
    pub assets: Vec<GhAsset>,
}

pub struct SetupManager {
    cancel_flag: Arc<AtomicBool>,
    client: reqwest::Client,
}

impl SetupManager {
    pub fn new() -> Self {
        let client = reqwest::Client::builder()
            .user_agent("PARE-Setup/1.0")
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self {
            cancel_flag: Arc::new(AtomicBool::new(false)),
            client,
        }
    }

    pub fn reset_cancel(&self) {
        self.cancel_flag.store(false, Ordering::SeqCst);
    }

    pub fn cancel(&self) {
        self.cancel_flag.store(true, Ordering::SeqCst);
    }

    pub fn is_cancelled(&self) -> bool {
        self.cancel_flag.load(Ordering::SeqCst)
    }
}

fn count_local_models_fast(models_dir: &Path) -> usize {
    let mut count = 0usize;
    for sub in ["text", "vision", "image", ""] {
        let dir = if sub.is_empty() {
            models_dir.to_path_buf()
        } else {
            models_dir.join(sub)
        };
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            let name = p
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            if name.contains("mmproj") || name.contains("mtp") || name.ends_with(".part") {
                continue;
            }
            if name.ends_with(".gguf") || name.ends_with(".safetensors") || name.ends_with(".ckpt") {
                count += 1;
            }
        }
    }
    count
}

pub fn check_setup_status(paths: &PortablePaths, detected: &DetectedHardware) -> SetupStatus {
    let has_llama_cpu = paths
        .runtimes_dir
        .join("llama-cpu")
        .join("llama-server.exe")
        .is_file();
    let has_llama_vulkan = paths
        .runtimes_dir
        .join("llama-vulkan")
        .join("llama-server.exe")
        .is_file();
    let has_llama_cuda = paths
        .runtimes_dir
        .join("llama-cuda")
        .join("llama-server.exe")
        .is_file();
    let has_sd_vulkan = paths
        .runtimes_dir
        .join("sd-vulkan")
        .join("sd-server.exe")
        .is_file();
    let has_sd_cuda = paths
        .runtimes_dir
        .join("sd-cuda")
        .join("sd-server.exe")
        .is_file();

    let needs_setup = !has_llama_cpu && !has_llama_vulkan && !has_llama_cuda;
    let has_nvidia_gpu = detected
        .gpus
        .iter()
        .any(|g| g.vendor.eq_ignore_ascii_case("NVIDIA"));
    let has_any_gpu = !detected.gpus.is_empty();
    let primary_gpu = detected.gpus.first();
    let gpu_name = primary_gpu.map(|g| g.name.clone());
    let gpu_vendor = primary_gpu.map(|g| g.vendor.clone());
    let local_model_count = count_local_models_fast(&paths.models_dir);

    let llama_cpu_bytes = if has_llama_cpu {
        crate::portable::dir_size_bytes(&paths.runtimes_dir.join("llama-cpu"))
    } else {
        0
    };
    let llama_vulkan_bytes = if has_llama_vulkan {
        crate::portable::dir_size_bytes(&paths.runtimes_dir.join("llama-vulkan"))
    } else {
        0
    };
    let llama_cuda_bytes = if has_llama_cuda {
        crate::portable::dir_size_bytes(&paths.runtimes_dir.join("llama-cuda"))
    } else {
        0
    };
    let sd_vulkan_bytes = if has_sd_vulkan {
        crate::portable::dir_size_bytes(&paths.runtimes_dir.join("sd-vulkan"))
    } else {
        0
    };
    let sd_cuda_bytes = if has_sd_cuda {
        crate::portable::dir_size_bytes(&paths.runtimes_dir.join("sd-cuda"))
    } else {
        0
    };

    SetupStatus {
        needs_setup,
        has_llama_cpu,
        has_llama_vulkan,
        has_llama_cuda,
        has_sd_vulkan,
        has_sd_cuda,
        llama_cpu_bytes,
        llama_vulkan_bytes,
        llama_cuda_bytes,
        sd_vulkan_bytes,
        sd_cuda_bytes,
        has_nvidia_gpu,
        has_any_gpu,
        gpu_name,
        gpu_vendor,
        local_model_count,
        portable_root: paths.pare_dir.to_string_lossy().to_string(),
    }
}

pub fn delete_runtime_engine(paths: &PortablePaths, engine_id: &str) -> Result<u64, String> {
    let allowed = [
        "llama-cpu",
        "llama-vulkan",
        "llama-cuda",
        "sd-vulkan",
        "sd-cuda",
    ];
    if !allowed.contains(&engine_id) {
        return Err(format!("Unsupported engine id: {engine_id}"));
    }
    let dir = paths.runtimes_dir.join(engine_id);
    if !dir.exists() {
        return Ok(0);
    }
    let freed = crate::portable::dir_size_bytes(&dir);
    fs::remove_dir_all(&dir)
        .map_err(|e| format!("Failed deleting engine '{engine_id}': {e}"))?;
    Ok(freed)
}

fn is_supported_archive(name_lower: &str) -> bool {
    name_lower.ends_with(".zip") || name_lower.ends_with(".tar.gz")
}

fn find_preferred_asset<F>(assets: &[GhAsset], predicate: F) -> Option<GhAsset>
where
    F: Fn(&str) -> bool,
{
    assets
        .iter()
        .find(|a| {
            let l = a.name.to_lowercase();
            l.ends_with(".zip") && predicate(&l)
        })
        .or_else(|| {
            assets.iter().find(|a| {
                let l = a.name.to_lowercase();
                is_supported_archive(&l) && predicate(&l)
            })
        })
        .cloned()
}

pub fn pick_llama_cpu_asset(assets: &[GhAsset]) -> Option<GhAsset> {
    find_preferred_asset(assets, |l| l.contains("bin-win-cpu-x64"))
}

pub fn pick_llama_vulkan_asset(assets: &[GhAsset]) -> Option<GhAsset> {
    find_preferred_asset(assets, |l| l.contains("bin-win-vulkan") && l.contains("x64"))
}

pub fn pick_sd_vulkan_asset(assets: &[GhAsset]) -> Option<GhAsset> {
    find_preferred_asset(assets, |l| l.contains("bin-win-vulkan") && l.contains("x64"))
}

pub fn pick_llama_cuda_assets(assets: &[GhAsset]) -> Option<(GhAsset, Option<GhAsset>)> {
    // Prefer CUDA 12.x for widest Windows NVIDIA driver compatibility
    let main = find_preferred_asset(assets, |l| {
        !l.starts_with("cudart") && l.contains("bin-win-cuda-12") && l.contains("x64")
    })
    .or_else(|| {
        find_preferred_asset(assets, |l| {
            !l.starts_with("cudart") && l.contains("bin-win-cuda") && l.contains("x64")
        })
    })?;

    // Extract CUDA tag substring like "cuda-12.4" to pair matching cudart
    let main_lower = main.name.to_lowercase();
    let cuda_tag = main_lower.find("cuda-").map(|idx| {
        let rest = &main_lower[idx..];
        rest.split('-').take(2).collect::<Vec<_>>().join("-")
    });

    let cudart = find_preferred_asset(assets, |l| {
        let is_cudart = l.starts_with("cudart") && l.contains("x64");
        if !is_cudart {
            return false;
        }
        if let Some(ref tag) = cuda_tag {
            l.contains(tag)
        } else {
            true
        }
    })
    .or_else(|| {
        find_preferred_asset(assets, |l| {
            l.starts_with("cudart") && l.contains("cuda-12") && l.contains("x64")
        })
    })
    .or_else(|| {
        find_preferred_asset(assets, |l| l.starts_with("cudart") && l.contains("x64"))
    });

    Some((main, cudart))
}

pub fn pick_sd_cuda_assets(assets: &[GhAsset]) -> Option<(GhAsset, Option<GhAsset>)> {
    let main = find_preferred_asset(assets, |l| {
        !l.starts_with("cudart") && l.contains("bin-win-cuda12") && l.contains("x64")
    })
    .or_else(|| {
        find_preferred_asset(assets, |l| {
            !l.starts_with("cudart") && l.contains("bin-win-cuda") && l.contains("x64")
        })
    })?;

    let cudart = find_preferred_asset(assets, |l| {
        l.starts_with("cudart") && l.contains("win") && l.contains("x64")
    });

    Some((main, cudart))
}

pub fn find_llama_cpu_in_releases(releases: &[GhRelease]) -> Option<(String, GhAsset)> {
    for rel in releases.iter().filter(|r| !r.draft) {
        if let Some(asset) = pick_llama_cpu_asset(&rel.assets) {
            return Some((rel.tag_name.clone(), asset));
        }
    }
    None
}

pub fn find_llama_vulkan_in_releases(releases: &[GhRelease]) -> Option<(String, GhAsset)> {
    for rel in releases.iter().filter(|r| !r.draft) {
        if let Some(asset) = pick_llama_vulkan_asset(&rel.assets) {
            return Some((rel.tag_name.clone(), asset));
        }
    }
    None
}

pub fn find_sd_vulkan_in_releases(releases: &[GhRelease]) -> Option<(String, GhAsset)> {
    for rel in releases.iter().filter(|r| !r.draft) {
        if let Some(asset) = pick_sd_vulkan_asset(&rel.assets) {
            return Some((rel.tag_name.clone(), asset));
        }
    }
    None
}

pub fn find_llama_cuda_in_releases(
    releases: &[GhRelease],
) -> Option<(String, GhAsset, Option<GhAsset>)> {
    for rel in releases.iter().filter(|r| !r.draft) {
        if let Some((main, cudart)) = pick_llama_cuda_assets(&rel.assets) {
            return Some((rel.tag_name.clone(), main, cudart));
        }
    }
    None
}

pub fn find_sd_cuda_in_releases(
    releases: &[GhRelease],
) -> Option<(String, GhAsset, Option<GhAsset>)> {
    for rel in releases.iter().filter(|r| !r.draft) {
        if let Some((main, cudart)) = pick_sd_cuda_assets(&rel.assets) {
            return Some((rel.tag_name.clone(), main, cudart));
        }
    }
    None
}

fn summarize_release_tags(releases: &[GhRelease]) -> String {
    let tags: Vec<&str> = releases
        .iter()
        .filter(|r| !r.draft)
        .map(|r| r.tag_name.as_str())
        .filter(|t| !t.is_empty())
        .collect();
    if tags.is_empty() {
        "none".to_string()
    } else {
        tags.join(", ")
    }
}

async fn fetch_github_releases(
    client: &reqwest::Client,
    repo: &str,
) -> Result<Vec<GhRelease>, String> {
    let url = format!("https://api.github.com/repos/{repo}/releases?per_page=10");
    let resp = client
        .get(&url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("Failed contacting GitHub for {repo}: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("GitHub API for {repo} returned HTTP {}", resp.status()));
    }
    let releases: Vec<GhRelease> = resp
        .json()
        .await
        .map_err(|e| format!("Failed parsing GitHub releases JSON for {repo}: {e}"))?;
    Ok(releases)
}

async fn download_to_file(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    label: &str,
    cancel_flag: &AtomicBool,
    channel: &Channel<SetupProgressEvent>,
) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Failed creating temp directory: {e}"))?;
    }

    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Download failed for {label}: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Download for {label} returned HTTP {}", resp.status()));
    }

    let total_bytes = resp.content_length().unwrap_or(0);
    let mut file = OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(true)
        .open(dest)
        .await
        .map_err(|e| format!("Failed writing {}: {e}", dest.display()))?;

    let mut stream = resp.bytes_stream();
    let mut downloaded = 0u64;
    let started = Instant::now();
    let mut last_emit = Instant::now();

    let _ = channel.send(SetupProgressEvent::DownloadProgress {
        label: label.to_string(),
        downloaded_bytes: 0,
        total_bytes,
        speed_bps: 0.0,
        eta_secs: None,
    });

    while let Some(chunk_res) = stream.next().await {
        if cancel_flag.load(Ordering::SeqCst) {
            let _ = file.flush().await;
            drop(file);
            let _ = tokio::fs::remove_file(dest).await;
            return Err("__CANCELLED__".to_string());
        }

        let chunk = chunk_res.map_err(|e| format!("Stream read failed for {label}: {e}"))?;
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Disk write failed for {label}: {e}"))?;
        downloaded += chunk.len() as u64;

        if last_emit.elapsed().as_millis() >= 200 {
            let elapsed = started.elapsed().as_secs_f64().max(0.05);
            let speed_bps = downloaded as f64 / elapsed;
            let eta_secs = if total_bytes > downloaded && speed_bps > 100.0 {
                Some(((total_bytes - downloaded) as f64 / speed_bps) as u64)
            } else {
                None
            };
            let _ = channel.send(SetupProgressEvent::DownloadProgress {
                label: label.to_string(),
                downloaded_bytes: downloaded,
                total_bytes,
                speed_bps,
                eta_secs,
            });
            last_emit = Instant::now();
        }
    }

    file.flush().await.map_err(|e| e.to_string())?;
    let _ = channel.send(SetupProgressEvent::DownloadProgress {
        label: label.to_string(),
        downloaded_bytes: downloaded,
        total_bytes: total_bytes.max(downloaded),
        speed_bps: 0.0,
        eta_secs: Some(0),
    });
    Ok(())
}

fn flatten_if_nested(dest: &Path, expected_exe: &str) {
    if dest.join(expected_exe).is_file() {
        return;
    }
    let Ok(entries) = fs::read_dir(dest) else {
        return;
    };
    let subdirs: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect();
    if subdirs.len() == 1 && subdirs[0].join(expected_exe).is_file() {
        let nested = &subdirs[0];
        if let Ok(inner_entries) = fs::read_dir(nested) {
            for entry in inner_entries.flatten() {
                let src = entry.path();
                if let Some(name) = src.file_name() {
                    let target = dest.join(name);
                    let _ = fs::rename(&src, &target);
                }
            }
        }
        let _ = fs::remove_dir_all(nested);
    }
}

fn extract_zip_sync(zip_path: &Path, dest_dir: &Path, expected_exe: &str) -> Result<(), String> {
    fs::create_dir_all(dest_dir)
        .map_err(|e| format!("Failed creating runtime folder {}: {e}", dest_dir.display()))?;

    // Prefer Windows built-in bsdtar (`tar.exe`), which handles .zip natively and fast
    let mut tar_cmd = Command::new("tar.exe");
    tar_cmd
        .arg("-xf")
        .arg(zip_path)
        .arg("-C")
        .arg(dest_dir);
    #[cfg(windows)]
    tar_cmd.creation_flags(CREATE_NO_WINDOW);

    let tar_ok = tar_cmd
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false);

    if !tar_ok {
        let mut ps = Command::new("powershell");
        ps.args([
            "-NoProfile",
            "-Command",
            &format!(
                "Expand-Archive -LiteralPath '{}' -DestinationPath '{}' -Force",
                zip_path.to_string_lossy().replace('\'', "''"),
                dest_dir.to_string_lossy().replace('\'', "''")
            ),
        ]);
        #[cfg(windows)]
        ps.creation_flags(CREATE_NO_WINDOW);

        let out = ps
            .output()
            .map_err(|e| format!("Failed extracting archive: {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            return Err(format!("Archive extraction failed: {err}"));
        }
    }

    flatten_if_nested(dest_dir, expected_exe);
    Ok(())
}

fn copy_cuda_dlls_if_needed(llama_cuda_dir: &Path, sd_cuda_dir: &Path) {
    let Ok(entries) = fs::read_dir(llama_cuda_dir) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let name = p
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        if (name.starts_with("cudart64") || name.starts_with("cublas")) && name.ends_with(".dll") {
            let target = sd_cuda_dir.join(entry.file_name());
            if !target.exists() {
                let _ = fs::copy(&p, &target);
            }
        }
    }
}

pub async fn run_full_setup(
    manager: &SetupManager,
    paths: &PortablePaths,
    options: SetupOptions,
    channel: Channel<SetupProgressEvent>,
) -> Result<SetupStatus, String> {
    manager.reset_cancel();
    let _ = paths.ensure_dirs();

    let total_steps = (options.install_llama_cpu as usize)
        + (options.install_llama_vulkan as usize)
        + (options.install_llama_cuda as usize)
        + (options.install_sd_vulkan as usize)
        + (options.install_sd_cuda as usize)
        + (options.starter_model.is_some() as usize);

    if total_steps == 0 {
        return Err("Select at least one engine or model to install.".to_string());
    }

    let mut step_index = 0usize;
    let mut installed_cpu = false;
    let mut installed_vulkan = false;
    let mut installed_cuda = false;
    let mut installed_sd_vulkan = false;
    let mut installed_sd = false;
    let mut installed_model = false;

    let need_llama_release =
        options.install_llama_cpu || options.install_llama_vulkan || options.install_llama_cuda;
    let llama_releases = if need_llama_release {
        fetch_github_releases(&manager.client, "ggml-org/llama.cpp").await?
    } else {
        Vec::new()
    };

    let need_sd_release = options.install_sd_vulkan || options.install_sd_cuda;
    let sd_releases = if need_sd_release {
        fetch_github_releases(&manager.client, "leejet/stable-diffusion.cpp").await?
    } else {
        Vec::new()
    };

    if options.install_llama_cpu {
        step_index += 1;
        let (tag, asset) = find_llama_cpu_in_releases(&llama_releases).ok_or_else(|| {
            format!(
                "Could not find Windows CPU binary in recent llama.cpp releases (checked: {})",
                summarize_release_tags(&llama_releases)
            )
        })?;

        let _ = channel.send(SetupProgressEvent::Stage {
            step_index,
            total_steps,
            label: "Installing Standard CPU Engine".to_string(),
            detail: format!("Downloading llama.cpp {tag} (CPU)"),
        });

        let zip_path = paths.temp_dir.join(&asset.name);
        download_to_file(
            &manager.client,
            &asset.browser_download_url,
            &zip_path,
            &asset.name,
            &manager.cancel_flag,
            &channel,
        )
        .await?;

        let _ = channel.send(SetupProgressEvent::Extracting {
            label: "Extracting CPU engine to .pare/runtimes/llama-cpu/...".to_string(),
        });
        let dest = paths.runtimes_dir.join("llama-cpu");
        let zp = zip_path.clone();
        tokio::task::spawn_blocking(move || extract_zip_sync(&zp, &dest, "llama-server.exe"))
            .await
            .map_err(|e| e.to_string())??;
        let _ = tokio::fs::remove_file(&zip_path).await;
        installed_cpu = true;
    }

    if options.install_llama_vulkan {
        step_index += 1;
        let (tag, asset) = find_llama_vulkan_in_releases(&llama_releases).ok_or_else(|| {
            format!(
                "Could not find Windows Vulkan binary in recent llama.cpp releases (checked: {})",
                summarize_release_tags(&llama_releases)
            )
        })?;

        let _ = channel.send(SetupProgressEvent::Stage {
            step_index,
            total_steps,
            label: "Installing Universal GPU Engine (Vulkan)".to_string(),
            detail: format!("Downloading llama.cpp {tag} (Vulkan)"),
        });

        let zip_path = paths.temp_dir.join(&asset.name);
        download_to_file(
            &manager.client,
            &asset.browser_download_url,
            &zip_path,
            &asset.name,
            &manager.cancel_flag,
            &channel,
        )
        .await?;

        let _ = channel.send(SetupProgressEvent::Extracting {
            label: "Extracting Vulkan engine to .pare/runtimes/llama-vulkan/...".to_string(),
        });
        let dest = paths.runtimes_dir.join("llama-vulkan");
        let zp = zip_path.clone();
        tokio::task::spawn_blocking(move || extract_zip_sync(&zp, &dest, "llama-server.exe"))
            .await
            .map_err(|e| e.to_string())??;
        let _ = tokio::fs::remove_file(&zip_path).await;
        installed_vulkan = true;
    }

    if options.install_llama_cuda {
        step_index += 1;
        let (tag, main_asset, cudart_asset) = find_llama_cuda_in_releases(&llama_releases)
            .ok_or_else(|| {
                format!(
                    "Could not find Windows CUDA binary in recent llama.cpp releases (checked: {})",
                    summarize_release_tags(&llama_releases)
                )
            })?;

        let _ = channel.send(SetupProgressEvent::Stage {
            step_index,
            total_steps,
            label: "Installing NVIDIA GPU Engine".to_string(),
            detail: format!("Downloading llama.cpp {tag} (CUDA + runtime DLLs)"),
        });

        let dest = paths.runtimes_dir.join("llama-cuda");
        let main_zip = paths.temp_dir.join(&main_asset.name);
        download_to_file(
            &manager.client,
            &main_asset.browser_download_url,
            &main_zip,
            &main_asset.name,
            &manager.cancel_flag,
            &channel,
        )
        .await?;

        let _ = channel.send(SetupProgressEvent::Extracting {
            label: "Extracting GPU engine to .pare/runtimes/llama-cuda/...".to_string(),
        });
        let mz = main_zip.clone();
        let d1 = dest.clone();
        tokio::task::spawn_blocking(move || extract_zip_sync(&mz, &d1, "llama-server.exe"))
            .await
            .map_err(|e| e.to_string())??;
        let _ = tokio::fs::remove_file(&main_zip).await;

        if let Some(cu_asset) = cudart_asset {
            let cu_zip = paths.temp_dir.join(&cu_asset.name);
            download_to_file(
                &manager.client,
                &cu_asset.browser_download_url,
                &cu_zip,
                &cu_asset.name,
                &manager.cancel_flag,
                &channel,
            )
            .await?;

            let _ = channel.send(SetupProgressEvent::Extracting {
                label: "Extracting CUDA runtime libraries...".to_string(),
            });
            let cz = cu_zip.clone();
            let d2 = dest.clone();
            tokio::task::spawn_blocking(move || extract_zip_sync(&cz, &d2, "cudart64_12.dll"))
                .await
                .map_err(|e| e.to_string())??;
            let _ = tokio::fs::remove_file(&cu_zip).await;
        }
        installed_cuda = true;
    }

    if options.install_sd_vulkan {
        step_index += 1;
        let (tag, sd_vk) = find_sd_vulkan_in_releases(&sd_releases).ok_or_else(|| {
            format!(
                "Could not find Windows Vulkan binary in recent stable-diffusion.cpp releases (checked: {})",
                summarize_release_tags(&sd_releases)
            )
        })?;

        let _ = channel.send(SetupProgressEvent::Stage {
            step_index,
            total_steps,
            label: "Installing Image Creator Engine (Vulkan)".to_string(),
            detail: format!("Downloading stable-diffusion.cpp {tag} (Vulkan)"),
        });

        let dest = paths.runtimes_dir.join("sd-vulkan");
        let sd_zip = paths.temp_dir.join(&sd_vk.name);
        download_to_file(
            &manager.client,
            &sd_vk.browser_download_url,
            &sd_zip,
            &sd_vk.name,
            &manager.cancel_flag,
            &channel,
        )
        .await?;

        let _ = channel.send(SetupProgressEvent::Extracting {
            label: "Extracting Image Vulkan engine to .pare/runtimes/sd-vulkan/...".to_string(),
        });
        let sz = sd_zip.clone();
        let d1 = dest.clone();
        tokio::task::spawn_blocking(move || extract_zip_sync(&sz, &d1, "sd-server.exe"))
            .await
            .map_err(|e| e.to_string())??;
        let _ = tokio::fs::remove_file(&sd_zip).await;
        installed_sd_vulkan = true;
    }

    if options.install_sd_cuda {
        step_index += 1;
        let (tag, sd_main, sd_cudart) =
            find_sd_cuda_in_releases(&sd_releases).ok_or_else(|| {
                format!(
                    "Could not find Windows CUDA binary in recent stable-diffusion.cpp releases (checked: {})",
                    summarize_release_tags(&sd_releases)
                )
            })?;

        let _ = channel.send(SetupProgressEvent::Stage {
            step_index,
            total_steps,
            label: "Installing Image Creator Engine".to_string(),
            detail: format!("Downloading stable-diffusion.cpp {tag} (CUDA)"),
        });

        let dest = paths.runtimes_dir.join("sd-cuda");
        let sd_zip = paths.temp_dir.join(&sd_main.name);
        download_to_file(
            &manager.client,
            &sd_main.browser_download_url,
            &sd_zip,
            &sd_main.name,
            &manager.cancel_flag,
            &channel,
        )
        .await?;

        let _ = channel.send(SetupProgressEvent::Extracting {
            label: "Extracting Image engine to .pare/runtimes/sd-cuda/...".to_string(),
        });
        let sz = sd_zip.clone();
        let d1 = dest.clone();
        tokio::task::spawn_blocking(move || extract_zip_sync(&sz, &d1, "sd-server.exe"))
            .await
            .map_err(|e| e.to_string())??;
        let _ = tokio::fs::remove_file(&sd_zip).await;

        if let Some(cu_asset) = sd_cudart {
            let cu_zip = paths.temp_dir.join(&cu_asset.name);
            download_to_file(
                &manager.client,
                &cu_asset.browser_download_url,
                &cu_zip,
                &cu_asset.name,
                &manager.cancel_flag,
                &channel,
            )
            .await?;

            let _ = channel.send(SetupProgressEvent::Extracting {
                label: "Extracting Image CUDA runtime libraries...".to_string(),
            });
            let cz = cu_zip.clone();
            let d2 = dest.clone();
            tokio::task::spawn_blocking(move || extract_zip_sync(&cz, &d2, "cudart64_12.dll"))
                .await
                .map_err(|e| e.to_string())??;
            let _ = tokio::fs::remove_file(&cu_zip).await;
        } else {
            copy_cuda_dlls_if_needed(&paths.runtimes_dir.join("llama-cuda"), &dest);
        }
        installed_sd = true;
    }

    if let Some(starter) = options.starter_model {
        step_index += 1;
        let _ = channel.send(SetupProgressEvent::Stage {
            step_index,
            total_steps,
            label: format!("Downloading Starter Model: {}", starter.display_name),
            detail: starter.repo_id.clone(),
        });

        let subdir = match starter.category.as_str() {
            "image" => "image",
            "vision" => "vision",
            _ if starter.mmproj_remote_path.is_some() => "vision",
            _ => "text",
        };
        let filename = starter
            .remote_path
            .rsplit('/')
            .next()
            .unwrap_or(&starter.remote_path);
        let dest = paths.models_dir.join(subdir).join(filename);
        let dl_url = format!(
            "https://huggingface.co/{}/resolve/main/{}",
            starter.repo_id, starter.remote_path
        );

        download_to_file(
            &manager.client,
            &dl_url,
            &dest,
            filename,
            &manager.cancel_flag,
            &channel,
        )
        .await?;

        if let Some(mm_remote) = starter.mmproj_remote_path {
            let stem = dest
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("vision_model");
            let mm_dest = paths.models_dir.join("mmproj").join(format!("{stem}.gguf"));
            let mm_url = format!(
                "https://huggingface.co/{}/resolve/main/{}",
                starter.repo_id, mm_remote
            );
            download_to_file(
                &manager.client,
                &mm_url,
                &mm_dest,
                &format!("{stem} (vision)"),
                &manager.cancel_flag,
                &channel,
            )
            .await?;
        }
        installed_model = true;
    }

    let _ = channel.send(SetupProgressEvent::Completed {
        installed_cpu,
        installed_vulkan,
        installed_cuda,
        installed_sd_vulkan,
        installed_sd,
        installed_model,
    });

    let detected = crate::hardware::detect_hardware(paths, None);
    Ok(check_setup_status(paths, &detected))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mock_asset(name: &str) -> GhAsset {
        GhAsset {
            name: name.to_string(),
            browser_download_url: format!("https://example.com/{name}"),
            size: 1000,
        }
    }

    #[test]
    fn picks_llama_cpu_and_cuda12_with_matching_cudart() {
        let assets = vec![
            mock_asset("llama-b5000-bin-win-cpu-x64.zip"),
            mock_asset("llama-b5000-bin-win-cuda-12.4-x64.zip"),
            mock_asset("llama-b5000-bin-win-cuda-13.1-x64.zip"),
            mock_asset("cudart-llama-bin-win-cuda-12.4-x64.zip"),
            mock_asset("cudart-llama-bin-win-cuda-13.1-x64.zip"),
        ];

        let cpu = pick_llama_cpu_asset(&assets).expect("cpu found");
        assert_eq!(cpu.name, "llama-b5000-bin-win-cpu-x64.zip");

        let (cuda, cudart) = pick_llama_cuda_assets(&assets).expect("cuda found");
        assert_eq!(cuda.name, "llama-b5000-bin-win-cuda-12.4-x64.zip");
        assert_eq!(
            cudart.expect("cudart paired").name,
            "cudart-llama-bin-win-cuda-12.4-x64.zip"
        );
    }

    #[test]
    fn picks_sd_cuda_asset() {
        let assets = vec![
            mock_asset("sd-master-1234-bin-win-cuda12-x64.zip"),
            mock_asset("cudart-sd-bin-win-cu12-x64.zip"),
        ];
        let (sd, cu) = pick_sd_cuda_assets(&assets).expect("sd found");
        assert_eq!(sd.name, "sd-master-1234-bin-win-cuda12-x64.zip");
        assert_eq!(cu.expect("cudart").name, "cudart-sd-bin-win-cu12-x64.zip");
    }

    #[test]
    fn skips_tag_only_and_draft_llama_releases() {
        let releases = vec![
            GhRelease {
                tag_name: "v1.1.1".to_string(),
                draft: false,
                assets: vec![mock_asset("nightly-tag.txt")],
            },
            GhRelease {
                tag_name: "b99999".to_string(),
                draft: true,
                assets: vec![
                    mock_asset("llama-b99999-bin-win-cpu-x64.zip"),
                    mock_asset("llama-b99999-bin-win-cuda-12.4-x64.zip"),
                ],
            },
            GhRelease {
                tag_name: "b13171".to_string(),
                draft: false,
                assets: vec![
                    mock_asset("cudart-llama-bin-win-cuda-12.4-x64.zip"),
                    mock_asset("cudart-llama-bin-win-cuda-13.5-arm64.zip"),
                    mock_asset("cudart-llama-bin-win-cuda-13.5-x64.zip"),
                    mock_asset("llama-b13171-bin-win-cpu-arm64.zip"),
                    mock_asset("llama-b13171-bin-win-cpu-x64.zip"),
                    mock_asset("llama-b13171-bin-win-cuda-12.4-x64.zip"),
                    mock_asset("llama-b13171-bin-win-cuda-13.5-arm64.zip"),
                    mock_asset("llama-b13171-bin-win-cuda-13.5-x64.zip"),
                ],
            },
        ];

        let (cpu_tag, cpu_asset) = find_llama_cpu_in_releases(&releases).expect("cpu release");
        assert_eq!(cpu_tag, "b13171");
        assert_eq!(cpu_asset.name, "llama-b13171-bin-win-cpu-x64.zip");

        let (cuda_tag, cuda_asset, cudart_asset) =
            find_llama_cuda_in_releases(&releases).expect("cuda release");
        assert_eq!(cuda_tag, "b13171");
        assert_eq!(cuda_asset.name, "llama-b13171-bin-win-cuda-12.4-x64.zip");
        assert_eq!(
            cudart_asset.expect("cudart paired").name,
            "cudart-llama-bin-win-cuda-12.4-x64.zip"
        );
    }

    #[test]
    fn finds_sd_cuda_release_in_live_layout() {
        let releases = vec![
            GhRelease {
                tag_name: "master-1228-22b3fe8".to_string(),
                draft: false,
                assets: vec![
                    mock_asset("cudart-sd-bin-win-cu12-x64.zip"),
                    mock_asset("sd-master-22b3fe8-bin-win-cpu-x64.zip"),
                    mock_asset("sd-master-22b3fe8-bin-win-cuda12-x64.zip"),
                    mock_asset("sd-master-22b3fe8-bin-win-vulkan-x64.zip"),
                ],
            },
        ];
        let (tag, sd, cu) = find_sd_cuda_in_releases(&releases).expect("sd release");
        assert_eq!(tag, "master-1228-22b3fe8");
        assert_eq!(sd.name, "sd-master-22b3fe8-bin-win-cuda12-x64.zip");
        assert_eq!(cu.expect("cudart").name, "cudart-sd-bin-win-cu12-x64.zip");

        let (vk_tag, sd_vk) = find_sd_vulkan_in_releases(&releases).expect("sd vulkan release");
        assert_eq!(vk_tag, "master-1228-22b3fe8");
        assert_eq!(sd_vk.name, "sd-master-22b3fe8-bin-win-vulkan-x64.zip");
    }

    #[test]
    fn picks_llama_vulkan_in_releases() {
        let releases = vec![GhRelease {
            tag_name: "b13526".to_string(),
            draft: false,
            assets: vec![
                mock_asset("llama-b13526-bin-win-cpu-x64.zip"),
                mock_asset("llama-b13526-bin-win-vulkan-x64.zip"),
                mock_asset("llama-b13526-bin-win-cuda-12.4-x64.zip"),
            ],
        }];
        let (tag, vk) = find_llama_vulkan_in_releases(&releases).expect("llama vulkan");
        assert_eq!(tag, "b13526");
        assert_eq!(vk.name, "llama-b13526-bin-win-vulkan-x64.zip");
    }

    #[test]
    fn detects_needs_setup_on_empty_portable_root() {
        let temp_root = std::env::temp_dir().join(format!("pare_setup_{}", uuid::Uuid::new_v4()));
        let paths = PortablePaths::from_root(temp_root.clone());
        paths.ensure_dirs().expect("dirs");
        let det = crate::hardware::detect_hardware(&paths, None);
        let status = check_setup_status(&paths, &det);
        assert!(status.needs_setup);
        assert!(!status.has_llama_cpu);
        assert!(!status.has_llama_vulkan);
        assert!(!status.has_llama_cuda);
        assert!(!status.has_sd_vulkan);
        let _ = fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn deletes_allowed_runtime_engine_and_rejects_traversal() {
        let temp_root = std::env::temp_dir().join(format!("pare_del_eng_{}", uuid::Uuid::new_v4()));
        let paths = PortablePaths::from_root(temp_root.clone());
        paths.ensure_dirs().expect("dirs");

        let eng_dir = paths.runtimes_dir.join("llama-vulkan");
        fs::create_dir_all(&eng_dir).unwrap();
        fs::write(eng_dir.join("llama-server.exe"), b"binary-bytes").unwrap();

        let freed = delete_runtime_engine(&paths, "llama-vulkan").expect("delete ok");
        assert!(freed >= 12);
        assert!(!eng_dir.exists());

        assert!(delete_runtime_engine(&paths, "../models").is_err());
        assert!(delete_runtime_engine(&paths, "unknown").is_err());

        let _ = fs::remove_dir_all(&temp_root);
    }
}
