use crate::fit_engine::{assess_llm_fit, assess_sd_fit, FitAssessment, FitTier};
use crate::gguf::infer_quant_from_filename;
use crate::hardware::{EffectiveHardware, HardwareConfig};
use crate::portable::PortablePaths;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Instant;
use tauri::ipc::Channel;
use tokio::fs::OpenOptions;
use tokio::io::AsyncWriteExt;
use tokio::sync::Mutex;

#[derive(Debug, Clone, Serialize)]
pub struct CatalogModel {
    pub id: String,
    pub repo_id: String,
    pub name: String,
    pub author: String,
    pub description: String,
    pub params_label: String,
    pub category: String, // "text" | "vision" | "code" | "reasoning" | "image"
    pub recommended_filename: String,
    pub recommended_quant: String,
    pub approx_size_bytes: u64,
    pub approx_layers: u32,
    pub mmproj_filename: Option<String>,
    pub mmproj_size_bytes: u64,
    pub fit: FitAssessment,
    pub match_score: i32,
    pub match_badge: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HfSearchResult {
    pub repo_id: String,
    pub downloads: u64,
    pub likes: u64,
    pub pipeline_tag: Option<String>,
    pub tags: Vec<String>,
    pub last_modified: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HfRepoFile {
    pub path: String,
    pub filename: String,
    pub size_bytes: u64,
    pub quant: String,
    pub is_mmproj: bool,
    pub paired_mmproj: Option<String>,
    pub paired_mmproj_size: u64,
    pub fit: FitAssessment,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "event", content = "data")]
pub enum DownloadEvent {
    Started {
        download_id: String,
        filename: String,
        total_bytes: u64,
    },
    Progress {
        download_id: String,
        filename: String,
        downloaded_bytes: u64,
        total_bytes: u64,
        speed_bps: f64,
        eta_secs: Option<u64>,
    },
    Finished {
        download_id: String,
        filename: String,
        saved_path: String,
    },
    Cancelled {
        download_id: String,
        filename: String,
    },
    Error {
        download_id: String,
        message: String,
    },
}

pub struct DownloadManager {
    active: Mutex<HashMap<String, Arc<AtomicBool>>>,
    client: reqwest::Client,
}

impl DownloadManager {
    pub fn new() -> Self {
        let client = reqwest::Client::builder()
            .user_agent("PARE-Pendrive-AI/1.0")
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self {
            active: Mutex::new(HashMap::new()),
            client,
        }
    }

    pub async fn register(&self, id: &str) -> Arc<AtomicBool> {
        let flag = Arc::new(AtomicBool::new(false));
        self.active.lock().await.insert(id.to_string(), flag.clone());
        flag
    }

    pub async fn cancel(&self, id: &str) -> bool {
        if let Some(flag) = self.active.lock().await.get(id) {
            flag.store(true, Ordering::SeqCst);
            true
        } else {
            false
        }
    }

    pub async fn remove(&self, id: &str) {
        self.active.lock().await.remove(id);
    }

    pub fn client(&self) -> &reqwest::Client {
        &self.client
    }
}

struct CuratedSeed {
    repo_id: &'static str,
    name: &'static str,
    author: &'static str,
    description: &'static str,
    params_label: &'static str,
    category: &'static str,
    filename: &'static str,
    quant: &'static str,
    size_bytes: u64,
    layers: u32,
    mmproj_filename: Option<&'static str>,
    mmproj_size_bytes: u64,
}

const CURATED_SEEDS: &[CuratedSeed] = &[
    CuratedSeed {
        repo_id: "bartowski/Qwen2.5-3B-Instruct-GGUF",
        name: "Qwen 2.5 3B Instruct",
        author: "Qwen / bartowski",
        description: "Ultra-fast everyday assistant. Fits easily in 4 GB VRAM or modern CPU RAM.",
        params_label: "3B",
        category: "text",
        filename: "Qwen2.5-3B-Instruct-Q4_K_M.gguf",
        quant: "Q4_K_M",
        size_bytes: 2_060_000_000,
        layers: 36,
        mmproj_filename: None,
        mmproj_size_bytes: 0,
    },
    CuratedSeed {
        repo_id: "bartowski/Llama-3.2-3B-Instruct-GGUF",
        name: "Llama 3.2 3B Instruct",
        author: "Meta / bartowski",
        description: "Snappy general-purpose Llama 3.2 model tuned for compact laptops and USB sticks.",
        params_label: "3B",
        category: "text",
        filename: "Llama-3.2-3B-Instruct-Q4_K_M.gguf",
        quant: "Q4_K_M",
        size_bytes: 2_020_000_000,
        layers: 28,
        mmproj_filename: None,
        mmproj_size_bytes: 0,
    },
    CuratedSeed {
        repo_id: "bartowski/Qwen2.5-Coder-7B-Instruct-GGUF",
        name: "Qwen 2.5 Coder 7B",
        author: "Qwen / bartowski",
        description: "Top-tier local coding & debugging model for Rust, Python, TypeScript, and SQL.",
        params_label: "7B",
        category: "code",
        filename: "Qwen2.5-Coder-7B-Instruct-Q4_K_M.gguf",
        quant: "Q4_K_M",
        size_bytes: 4_680_000_000,
        layers: 28,
        mmproj_filename: None,
        mmproj_size_bytes: 0,
    },
    CuratedSeed {
        repo_id: "bartowski/DeepSeek-R1-Distill-Qwen-7B-GGUF",
        name: "DeepSeek-R1 Distill 7B",
        author: "DeepSeek / bartowski",
        description: "Step-by-step chain-of-thought reasoning model with collapsible thinking traces.",
        params_label: "7B",
        category: "reasoning",
        filename: "DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf",
        quant: "Q4_K_M",
        size_bytes: 4_680_000_000,
        layers: 28,
        mmproj_filename: None,
        mmproj_size_bytes: 0,
    },
    CuratedSeed {
        repo_id: "bartowski/Meta-Llama-3.1-8B-Instruct-GGUF",
        name: "Llama 3.1 8B Instruct",
        author: "Meta / bartowski",
        description: "Balanced 8B workhorse for writing, analysis, and long-context conversations.",
        params_label: "8B",
        category: "text",
        filename: "Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf",
        quant: "Q4_K_M",
        size_bytes: 4_920_000_000,
        layers: 32,
        mmproj_filename: None,
        mmproj_size_bytes: 0,
    },
    CuratedSeed {
        repo_id: "ggml-org/Qwen2.5-VL-3B-Instruct-GGUF",
        name: "Qwen 2.5 VL 3B (Vision)",
        author: "Qwen / ggml-org",
        description: "Multimodal vision-language model — analyzes screenshots, UI mockups, and documents in 4–6 GB VRAM.",
        params_label: "3B + ViT",
        category: "vision",
        filename: "Qwen2.5-VL-3B-Instruct-Q4_K_M.gguf",
        quant: "Q4_K_M",
        size_bytes: 2_100_000_000,
        layers: 36,
        mmproj_filename: Some("mmproj-Qwen2.5-VL-3B-Instruct-f16.gguf"),
        mmproj_size_bytes: 660_000_000,
    },
    CuratedSeed {
        repo_id: "ggml-org/Qwen2.5-VL-7B-Instruct-GGUF",
        name: "Qwen 2.5 VL 7B (Vision)",
        author: "Qwen / ggml-org",
        description: "High-accuracy multimodal vision model with OCR and diagram comprehension.",
        params_label: "7B + ViT",
        category: "vision",
        filename: "Qwen2.5-VL-7B-Instruct-Q4_K_M.gguf",
        quant: "Q4_K_M",
        size_bytes: 4_680_000_000,
        layers: 28,
        mmproj_filename: Some("mmproj-Qwen2.5-VL-7B-Instruct-f16.gguf"),
        mmproj_size_bytes: 1_350_000_000,
    },
    CuratedSeed {
        repo_id: "bartowski/Phi-4-mini-instruct-GGUF",
        name: "Phi-4 Mini 3.8B",
        author: "Microsoft / bartowski",
        description: "Compact high-density reasoning & STEM model tailored for 4–6 GB GPUs.",
        params_label: "3.8B",
        category: "reasoning",
        filename: "Phi-4-mini-instruct-Q4_K_M.gguf",
        quant: "Q4_K_M",
        size_bytes: 2_490_000_000,
        layers: 32,
        mmproj_filename: None,
        mmproj_size_bytes: 0,
    },
    CuratedSeed {
        repo_id: "bartowski/gemma-2-2b-it-GGUF",
        name: "Gemma 2 2B Instruct",
        author: "Google / bartowski",
        description: "Featherweight 1.6 GB model for low-spec host PCs and fast CPU fallback.",
        params_label: "2B",
        category: "text",
        filename: "gemma-2-2b-it-Q4_K_M.gguf",
        quant: "Q4_K_M",
        size_bytes: 1_710_000_000,
        layers: 26,
        mmproj_filename: None,
        mmproj_size_bytes: 0,
    },
    CuratedSeed {
        repo_id: "bartowski/Qwen2.5-14B-Instruct-GGUF",
        name: "Qwen 2.5 14B Instruct",
        author: "Qwen / bartowski",
        description: "Workstation-class 14B model for 12 GB+ GPUs or hybrid GPU+RAM offload.",
        params_label: "14B",
        category: "text",
        filename: "Qwen2.5-14B-Instruct-Q4_K_M.gguf",
        quant: "Q4_K_M",
        size_bytes: 8_990_000_000,
        layers: 48,
        mmproj_filename: None,
        mmproj_size_bytes: 0,
    },
    CuratedSeed {
        repo_id: "gpustack/stable-diffusion-v1-5-GGUF",
        name: "Stable Diffusion 1.5 (GGUF)",
        author: "Runway / gpustack",
        description: "Fast 512x512 text-to-image diffusion model optimized for 4–6 GB NVIDIA GPUs.",
        params_label: "SD 1.5",
        category: "image",
        filename: "stable-diffusion-v1-5-Q8_0.gguf",
        quant: "Q8_0",
        size_bytes: 1_900_000_000,
        layers: 1,
        mmproj_filename: None,
        mmproj_size_bytes: 0,
    },
    CuratedSeed {
        repo_id: "stabilityai/sdxl-turbo",
        name: "SDXL Turbo (FP16)",
        author: "Stability AI",
        description: "Single/4-step high-resolution image synthesis; fits 6 GB GPUs with CPU offload.",
        params_label: "SDXL",
        category: "image",
        filename: "sd_xl_turbo_1.0_fp16.safetensors",
        quant: "FP16",
        size_bytes: 6_940_000_000,
        layers: 1,
        mmproj_filename: None,
        mmproj_size_bytes: 0,
    },
];

pub fn build_dynamic_recommendations(
    effective: &EffectiveHardware,
    config: &HardwareConfig,
) -> Vec<CatalogModel> {
    let mut list: Vec<CatalogModel> = CURATED_SEEDS
        .iter()
        .map(|seed| {
            let fit = if seed.category == "image" {
                assess_sd_fit(seed.size_bytes, effective)
            } else {
                assess_llm_fit(
                    seed.size_bytes,
                    seed.mmproj_size_bytes,
                    seed.layers,
                    config.ctx_size,
                    &config.kv_cache_type,
                    effective,
                    config,
                )
            };

            let (base_score, match_badge) = match fit.tier {
                FitTier::FullGpu => {
                    // Reward models that utilize VRAM well without wasting headroom
                    let utilization_bonus = if effective.vram_total_mb > 0 {
                        ((fit.estimated_vram_mb as f64 / effective.vram_total_mb as f64) * 25.0)
                            .round() as i32
                    } else {
                        10
                    };
                    (
                        100 + utilization_bonus,
                        format!("Optimal Full GPU ({:.1} GB)", seed.size_bytes as f64 / 1e9),
                    )
                }
                FitTier::Hybrid => (
                    70 + ((fit.recommended_ngl as f32 / fit.total_layers.max(1) as f32) * 20.0) as i32,
                    format!(
                        "Hybrid Fit ({}/{} GPU layers)",
                        fit.recommended_ngl, fit.total_layers
                    ),
                ),
                FitTier::CpuOnly => (
                    45,
                    format!("CPU Ready (~{:.1} tok/s)", fit.estimated_tps),
                ),
                FitTier::WontFit => (0, "Exceeds Active Hardware".to_string()),
            };

            CatalogModel {
                id: format!("{}::{}", seed.repo_id, seed.filename),
                repo_id: seed.repo_id.to_string(),
                name: seed.name.to_string(),
                author: seed.author.to_string(),
                description: seed.description.to_string(),
                params_label: seed.params_label.to_string(),
                category: seed.category.to_string(),
                recommended_filename: seed.filename.to_string(),
                recommended_quant: seed.quant.to_string(),
                approx_size_bytes: seed.size_bytes,
                approx_layers: seed.layers,
                mmproj_filename: seed.mmproj_filename.map(|s| s.to_string()),
                mmproj_size_bytes: seed.mmproj_size_bytes,
                fit,
                match_score: base_score,
                match_badge,
            }
        })
        .collect();

    list.sort_by(|a, b| b.match_score.cmp(&a.match_score));
    list
}

#[derive(Debug, Deserialize)]
struct HfApiModelRaw {
    id: String,
    #[serde(default)]
    downloads: u64,
    #[serde(default)]
    likes: u64,
    #[serde(rename = "pipeline_tag")]
    pipeline_tag: Option<String>,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(rename = "lastModified")]
    last_modified: Option<String>,
}

pub async fn search_hf_models(
    client: &reqwest::Client,
    query: &str,
    filter_kind: &str,
) -> Result<Vec<HfSearchResult>, String> {
    let trimmed = query.trim();
    let mut url = reqwest::Url::parse("https://huggingface.co/api/models")
        .map_err(|e| e.to_string())?;
    {
        let mut pairs = url.query_pairs_mut();
        if !trimmed.is_empty() {
            pairs.append_pair("search", trimmed);
        }
        if filter_kind == "image" {
            pairs.append_pair("pipeline_tag", "text-to-image");
        } else {
            pairs.append_pair("filter", "gguf");
        }
        pairs.append_pair("sort", "downloads");
        pairs.append_pair("direction", "-1");
        pairs.append_pair("limit", "24");
    }

    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Hugging Face API request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Hugging Face API returned {}", resp.status()));
    }
    let raw: Vec<HfApiModelRaw> = resp
        .json()
        .await
        .map_err(|e| format!("Failed parsing Hugging Face response: {e}"))?;

    Ok(raw
        .into_iter()
        .map(|m| HfSearchResult {
            repo_id: m.id,
            downloads: m.downloads,
            likes: m.likes,
            pipeline_tag: m.pipeline_tag,
            tags: m.tags,
            last_modified: m.last_modified,
        })
        .collect())
}

#[derive(Debug, Deserialize)]
struct HfTreeEntryRaw {
    #[serde(rename = "type")]
    entry_type: String,
    path: String,
    #[serde(default)]
    size: u64,
}

pub async fn list_hf_repo_files(
    client: &reqwest::Client,
    repo_id: &str,
    is_image_repo: bool,
    effective: &EffectiveHardware,
    config: &HardwareConfig,
) -> Result<Vec<HfRepoFile>, String> {
    let url = format!("https://huggingface.co/api/models/{repo_id}/tree/main?recursive=true");
    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Failed listing repo files: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Hugging Face tree API returned {}", resp.status()));
    }
    let entries: Vec<HfTreeEntryRaw> = resp
        .json()
        .await
        .map_err(|e| format!("Failed parsing repo file tree: {e}"))?;

    let mut mmprojs: Vec<(String, u64)> = Vec::new();
    let mut model_files: Vec<HfTreeEntryRaw> = Vec::new();

    for entry in entries {
        if entry.entry_type != "file" {
            continue;
        }
        let lower = entry.path.to_lowercase();
        let is_valid = if is_image_repo {
            lower.ends_with(".gguf") || lower.ends_with(".safetensors") || lower.ends_with(".ckpt")
        } else {
            lower.ends_with(".gguf")
        };
        if !is_valid {
            continue;
        }
        if lower.contains("mmproj") {
            mmprojs.push((entry.path.clone(), entry.size));
        } else {
            model_files.push(entry);
        }
    }

    // Pick best default mmproj if repo has one (prefer f16 or bf16, else first)
    let default_mmproj = mmprojs
        .iter()
        .find(|(p, _)| p.to_lowercase().contains("f16") || p.to_lowercase().contains("q8"))
        .or_else(|| mmprojs.first())
        .cloned();

    let mut files: Vec<HfRepoFile> = model_files
        .into_iter()
        .map(|entry| {
            let filename = entry
                .path
                .rsplit('/')
                .next()
                .unwrap_or(&entry.path)
                .to_string();
            let quant = infer_quant_from_filename(&filename).unwrap_or_else(|| {
                if filename.ends_with(".safetensors") {
                    "SAFETENSORS".to_string()
                } else {
                    "GGUF".to_string()
                }
            });
            let (paired_mmproj, paired_mmproj_size) = if !is_image_repo {
                if let Some((mp, msz)) = &default_mmproj {
                    (Some(mp.clone()), *msz)
                } else {
                    (None, 0)
                }
            } else {
                (None, 0)
            };

            let fit = if is_image_repo {
                assess_sd_fit(entry.size, effective)
            } else {
                assess_llm_fit(
                    entry.size,
                    paired_mmproj_size,
                    32,
                    config.ctx_size,
                    &config.kv_cache_type,
                    effective,
                    config,
                )
            };

            HfRepoFile {
                path: entry.path,
                filename,
                size_bytes: entry.size,
                quant,
                is_mmproj: false,
                paired_mmproj,
                paired_mmproj_size,
                fit,
            }
        })
        .collect();

    files.sort_by(|a, b| a.size_bytes.cmp(&b.size_bytes));
    Ok(files)
}

async fn download_single_file(
    client: &reqwest::Client,
    repo_id: &str,
    remote_path: &str,
    dest_path: &PathBuf,
    download_id: &str,
    display_name: &str,
    cancel_flag: &AtomicBool,
    channel: &Channel<DownloadEvent>,
) -> Result<(), String> {
    if let Some(parent) = dest_path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Failed creating target dir: {e}"))?;
    }

    let part_path = PathBuf::from(format!("{}.part", dest_path.to_string_lossy()));
    let existing_len = tokio::fs::metadata(&part_path)
        .await
        .map(|m| m.len())
        .unwrap_or(0);

    let url = format!("https://huggingface.co/{repo_id}/resolve/main/{remote_path}");
    let mut req = client.get(&url);
    if existing_len > 0 {
        req = req.header("Range", format!("bytes={existing_len}-"));
    }

    let resp = req.send().await.map_err(|e| format!("Download request failed: {e}"))?;
    let status = resp.status();

    let (resume_offset, total_bytes) = if status == reqwest::StatusCode::PARTIAL_CONTENT {
        let content_len = resp.content_length().unwrap_or(0);
        (existing_len, existing_len + content_len)
    } else if status.is_success() {
        (0, resp.content_length().unwrap_or(0))
    } else if status == reqwest::StatusCode::RANGE_NOT_SATISFIABLE && existing_len > 0 {
        // Already completely downloaded in .part
        tokio::fs::rename(&part_path, dest_path)
            .await
            .map_err(|e| format!("Failed finalizing file: {e}"))?;
        return Ok(());
    } else {
        return Err(format!("Hugging Face returned HTTP {status}"));
    };

    let _ = channel.send(DownloadEvent::Started {
        download_id: download_id.to_string(),
        filename: display_name.to_string(),
        total_bytes,
    });

    let mut file = if resume_offset > 0 {
        OpenOptions::new()
            .append(true)
            .open(&part_path)
            .await
            .map_err(|e| format!("Failed opening .part file: {e}"))?
    } else {
        OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .open(&part_path)
            .await
            .map_err(|e| format!("Failed creating .part file: {e}"))?
    };

    let mut stream = resp.bytes_stream();
    let mut downloaded = resume_offset;
    let started_at = Instant::now();
    let mut last_emit = Instant::now();
    let mut session_bytes = 0u64;

    while let Some(chunk_res) = stream.next().await {
        if cancel_flag.load(Ordering::SeqCst) {
            let _ = file.flush().await;
            let _ = channel.send(DownloadEvent::Cancelled {
                download_id: download_id.to_string(),
                filename: display_name.to_string(),
            });
            return Err("__CANCELLED__".to_string());
        }

        let chunk = chunk_res.map_err(|e| format!("Stream read error: {e}"))?;
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Disk write error: {e}"))?;

        let n = chunk.len() as u64;
        downloaded += n;
        session_bytes += n;

        if last_emit.elapsed().as_millis() >= 200 {
            let elapsed = started_at.elapsed().as_secs_f64().max(0.05);
            let speed_bps = session_bytes as f64 / elapsed;
            let eta_secs = if total_bytes > downloaded && speed_bps > 100.0 {
                Some(((total_bytes - downloaded) as f64 / speed_bps) as u64)
            } else {
                None
            };
            let _ = channel.send(DownloadEvent::Progress {
                download_id: download_id.to_string(),
                filename: display_name.to_string(),
                downloaded_bytes: downloaded,
                total_bytes,
                speed_bps,
                eta_secs,
            });
            last_emit = Instant::now();
        }
    }

    file.flush().await.map_err(|e| format!("Flush failed: {e}"))?;
    drop(file);

    if dest_path.exists() {
        let _ = tokio::fs::remove_file(dest_path).await;
    }
    tokio::fs::rename(&part_path, dest_path)
        .await
        .map_err(|e| format!("Rename failed: {e}"))?;

    Ok(())
}

pub async fn download_model_with_optional_mmproj(
    manager: &DownloadManager,
    paths: &PortablePaths,
    download_id: String,
    repo_id: String,
    remote_path: String,
    category: String,
    mmproj_remote_path: Option<String>,
    channel: Channel<DownloadEvent>,
) -> Result<String, String> {
    let cancel_flag = manager.register(&download_id).await;
    let filename = remote_path
        .rsplit('/')
        .next()
        .unwrap_or(&remote_path)
        .to_string();

    let subdir = match category.as_str() {
        "image" => "image",
        "vision" => "vision",
        _ if mmproj_remote_path.is_some() => "vision",
        _ => "text",
    };

    let dest_path = paths.models_dir.join(subdir).join(&filename);
    let res = download_single_file(
        manager.client(),
        &repo_id,
        &remote_path,
        &dest_path,
        &download_id,
        &filename,
        &cancel_flag,
        &channel,
    )
    .await;

    if let Err(err) = res {
        manager.remove(&download_id).await;
        if err == "__CANCELLED__" {
            return Err("Download cancelled".to_string());
        }
        let _ = channel.send(DownloadEvent::Error {
            download_id: download_id.clone(),
            message: err.clone(),
        });
        return Err(err);
    }

    // Automatically download companion mmproj and name it to match the model stem for instant pairing
    if let Some(mm_remote) = mmproj_remote_path {
        let stem = dest_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("vision_model");
        let mm_dest = paths.models_dir.join("mmproj").join(format!("{stem}.gguf"));
        let mm_label = format!("{stem} (mmproj)");
        let mm_res = download_single_file(
            manager.client(),
            &repo_id,
            &mm_remote,
            &mm_dest,
            &download_id,
            &mm_label,
            &cancel_flag,
            &channel,
        )
        .await;
        if let Err(err) = mm_res {
            manager.remove(&download_id).await;
            if err == "__CANCELLED__" {
                return Err("mmproj download cancelled".to_string());
            }
            let _ = channel.send(DownloadEvent::Error {
                download_id: download_id.clone(),
                message: err.clone(),
            });
            return Err(err);
        }
    }

    manager.remove(&download_id).await;
    let saved_str = dest_path.to_string_lossy().to_string();
    let _ = channel.send(DownloadEvent::Finished {
        download_id,
        filename,
        saved_path: saved_str.clone(),
    });
    Ok(saved_str)
}
