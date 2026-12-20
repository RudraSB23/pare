use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone)]
pub struct PortablePaths {
    pub root: PathBuf,
    pub pare_dir: PathBuf,
    pub webview_dir: PathBuf,
    pub temp_dir: PathBuf,
    pub cuda_cache_dir: PathBuf,
    pub vulkan_cache_dir: PathBuf,
    pub hf_cache_dir: PathBuf,
    pub db_path: PathBuf,
    pub models_dir: PathBuf,
    pub runtimes_dir: PathBuf,
    pub outputs_dir: PathBuf,
}

#[derive(Debug, Clone, Serialize)]
pub struct IsolationStatus {
    pub portable_root: String,
    pub drive_label: String,
    pub is_removable_hint: bool,
    pub redirected_env_vars: HashMap<String, String>,
    pub ephemeral_cache_bytes: u64,
    pub webview_cache_bytes: u64,
    pub db_bytes: u64,
    pub zero_trace_verified: bool,
}

pub fn resolve_portable_root() -> PathBuf {
    let exe_path = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("."));
    let exe_dir = exe_path
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| PathBuf::from("."));

    // Production / USB stick mode: .pare/ (or legacy runtimes/ or models/) sits right beside the executable.
    if exe_dir.join(".pare").is_dir()
        || exe_dir.join("runtimes").is_dir()
        || exe_dir.join("models").is_dir()
    {
        return exe_dir;
    }

    // Development mode (`cargo tauri dev` runs from src-tauri/target/debug): walk up ancestors.
    let in_cargo_target = exe_dir.ancestors().any(|a| {
        a.file_name()
            .and_then(|n| n.to_str())
            .is_some_and(|n| n.eq_ignore_ascii_case("target"))
            && a.parent()
                .and_then(|p| p.file_name())
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.eq_ignore_ascii_case("src-tauri"))
    });
    if cfg!(debug_assertions) || in_cargo_target {
        for ancestor in exe_dir.ancestors() {
            if ancestor.join("src-tauri").is_dir() {
                return ancestor.to_path_buf();
            }
        }

        if let Ok(cwd) = std::env::current_dir() {
            for ancestor in cwd.ancestors() {
                if ancestor.join("src-tauri").is_dir() {
                    return ancestor.to_path_buf();
                }
            }
        }
    }

    exe_dir
}

impl PortablePaths {
    pub fn from_root(root: PathBuf) -> Self {
        let pare_dir = root.join(".pare");
        Self {
            webview_dir: pare_dir.join("webview2"),
            temp_dir: pare_dir.join("temp"),
            cuda_cache_dir: pare_dir.join("cuda_cache"),
            vulkan_cache_dir: pare_dir.join("vulkan_cache"),
            hf_cache_dir: pare_dir.join("hf_cache"),
            db_path: pare_dir.join("pare.db"),
            models_dir: pare_dir.join("models"),
            runtimes_dir: pare_dir.join("runtimes"),
            outputs_dir: pare_dir.join("outputs"),
            pare_dir,
            root,
        }
    }

    pub fn ensure_dirs(&self) -> std::io::Result<()> {
        for dir in [
            &self.pare_dir,
            &self.webview_dir,
            &self.temp_dir,
            &self.cuda_cache_dir,
            &self.vulkan_cache_dir,
            &self.hf_cache_dir,
            &self.runtimes_dir,
            &self.models_dir,
            &self.models_dir.join("text"),
            &self.models_dir.join("vision"),
            &self.models_dir.join("mmproj"),
            &self.models_dir.join("image"),
            &self.models_dir.join("loras"),
            &self.outputs_dir,
        ] {
            fs::create_dir_all(dir)?;
        }
        Ok(())
    }
}

fn move_dir_contents(src: &Path, dst: &Path) {
    let _ = fs::create_dir_all(dst);
    let Ok(entries) = fs::read_dir(src) else {
        return;
    };
    for entry in entries.flatten() {
        let entry_path = entry.path();
        let target = dst.join(entry.file_name());
        if entry_path.is_dir() {
            if !target.exists() {
                if fs::rename(&entry_path, &target).is_ok() {
                    continue;
                }
            }
            move_dir_contents(&entry_path, &target);
            let _ = fs::remove_dir(&entry_path);
        } else if !target.exists() {
            let _ = fs::rename(&entry_path, &target);
        }
    }
}

/// Automatically moves legacy top-level `models/`, `runtimes/`, and `outputs/`
/// directories into `.pare/` on existing portable drives without overwriting
/// existing `.pare/` files.
pub fn migrate_legacy_root_dirs(paths: &PortablePaths) {
    for (legacy_dir, new_dir) in [
        (paths.root.join("models"), paths.models_dir.clone()),
        (paths.root.join("runtimes"), paths.runtimes_dir.clone()),
        (paths.root.join("outputs"), paths.outputs_dir.clone()),
    ] {
        if legacy_dir.is_dir() {
            move_dir_contents(&legacy_dir, &new_dir);
            let _ = fs::remove_dir(&legacy_dir);
        }
    }
}

pub fn init_isolation() -> PortablePaths {
    let root = resolve_portable_root();
    let paths = PortablePaths::from_root(root);
    let _ = paths.ensure_dirs();

    // Never touch top-level models/runtimes/outputs inside a source checkout.
    if !paths.root.join("src-tauri").is_dir() {
        migrate_legacy_root_dirs(&paths);
    }

    // Redirect WebView2, temp files, CUDA JIT cache, and HF cache onto the portable root
    // BEFORE WebView2 or any child runtime is initialized.
    std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &paths.webview_dir);
    std::env::set_var("TEMP", &paths.temp_dir);
    std::env::set_var("TMP", &paths.temp_dir);
    std::env::set_var("CUDA_CACHE_PATH", &paths.cuda_cache_dir);
    std::env::set_var("HF_HOME", &paths.hf_cache_dir);

    paths
}

pub fn dir_size_bytes(path: &Path) -> u64 {
    if !path.exists() {
        return 0;
    }
    let mut total = 0u64;
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                total = total.saturating_add(dir_size_bytes(&p));
            } else if let Ok(meta) = entry.metadata() {
                total = total.saturating_add(meta.len());
            }
        }
    }
    total
}

fn clear_dir_contents_best_effort(dir: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    let mut freed = 0u64;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            freed = freed.saturating_add(clear_dir_contents_best_effort(&p));
            let _ = fs::remove_dir(&p);
        } else {
            let len = entry.metadata().map(|m| m.len()).unwrap_or(0);
            if fs::remove_file(&p).is_ok() {
                freed = freed.saturating_add(len);
            }
        }
    }
    freed
}

pub fn wipe_ephemeral_caches(paths: &PortablePaths) -> Result<u64, String> {
    let mut freed = 0u64;
    for dir in [
        &paths.temp_dir,
        &paths.cuda_cache_dir,
        &paths.vulkan_cache_dir,
        &paths.hf_cache_dir,
    ] {
        let _ = fs::create_dir_all(dir);
        freed = freed.saturating_add(clear_dir_contents_best_effort(dir));
    }
    Ok(freed)
}

fn path_starts_with_ci(child: &str, root: &Path) -> bool {
    let c = child.replace('/', "\\").to_lowercase();
    let r = root
        .to_string_lossy()
        .replace('/', "\\")
        .to_lowercase();
    c.starts_with(&r)
}

pub fn get_isolation_status(paths: &PortablePaths, include_webview_size: bool) -> IsolationStatus {
    get_isolation_status_with_env(paths, include_webview_size, |k| {
        std::env::var(k).unwrap_or_default()
    })
}

fn get_isolation_status_with_env<F>(
    paths: &PortablePaths,
    include_webview_size: bool,
    env_lookup: F,
) -> IsolationStatus
where
    F: Fn(&str) -> String,
{
    let keys = [
        "WEBVIEW2_USER_DATA_FOLDER",
        "TEMP",
        "TMP",
        "CUDA_CACHE_PATH",
        "HF_HOME",
    ];
    let mut env_map = HashMap::new();
    let mut all_inside = true;
    for k in keys {
        let val = env_lookup(k);
        if val.is_empty() || !path_starts_with_ci(&val, &paths.root) {
            all_inside = false;
        }
        env_map.insert(k.to_string(), val);
    }

    let root_str = paths.root.to_string_lossy().to_string();
    let drive_label = root_str
        .split(['\\', '/'])
        .next()
        .unwrap_or("PORTABLE")
        .to_string();

    // Heuristic: on Windows, non-C: drives are commonly removable or secondary storage.
    let is_removable_hint = !drive_label.eq_ignore_ascii_case("C:");

    let ephemeral_cache_bytes = dir_size_bytes(&paths.temp_dir)
        + dir_size_bytes(&paths.cuda_cache_dir)
        + dir_size_bytes(&paths.vulkan_cache_dir)
        + dir_size_bytes(&paths.hf_cache_dir);
    let webview_cache_bytes = if include_webview_size {
        dir_size_bytes(&paths.webview_dir)
    } else {
        0
    };
    let db_bytes = fs::metadata(&paths.db_path).map(|m| m.len()).unwrap_or(0);

    IsolationStatus {
        portable_root: root_str,
        drive_label,
        is_removable_hint,
        redirected_env_vars: env_map,
        ephemeral_cache_bytes,
        webview_cache_bytes,
        db_bytes,
        zero_trace_verified: all_inside,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn isolation_redirects_all_env_vars_under_root() {
        let temp_root = std::env::temp_dir().join(format!("pare_test_{}", uuid::Uuid::new_v4()));
        let paths = PortablePaths::from_root(temp_root.clone());
        paths.ensure_dirs().expect("dirs created");

        let status = get_isolation_status_with_env(&paths, false, |k| match k {
            "WEBVIEW2_USER_DATA_FOLDER" => paths.webview_dir.to_string_lossy().to_string(),
            "TEMP" | "TMP" => paths.temp_dir.to_string_lossy().to_string(),
            "CUDA_CACHE_PATH" => paths.cuda_cache_dir.to_string_lossy().to_string(),
            "HF_HOME" => paths.hf_cache_dir.to_string_lossy().to_string(),
            _ => String::new(),
        });
        assert!(status.zero_trace_verified);
        assert!(status.redirected_env_vars["TEMP"].contains(".pare"));
        let _ = fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn all_portable_paths_live_inside_pare_dir() {
        let temp_root = std::env::temp_dir().join(format!("pare_layout_{}", uuid::Uuid::new_v4()));
        let paths = PortablePaths::from_root(temp_root.clone());
        paths.ensure_dirs().expect("dirs created");

        for p in [
            &paths.models_dir,
            &paths.runtimes_dir,
            &paths.outputs_dir,
            &paths.webview_dir,
            &paths.temp_dir,
            &paths.cuda_cache_dir,
            &paths.vulkan_cache_dir,
            &paths.hf_cache_dir,
            &paths.db_path,
        ] {
            assert!(
                p.starts_with(&paths.pare_dir),
                "{} should live inside {}",
                p.display(),
                paths.pare_dir.display()
            );
        }

        // Verify ephemeral cache wipe leaves models, runtimes, and outputs intact.
        let model_file = paths.models_dir.join("text").join("keep.gguf");
        let runtime_file = paths.runtimes_dir.join("llama-cpu").join("llama-server.exe");
        let output_file = paths.outputs_dir.join("keep.png");
        let temp_file = paths.temp_dir.join("scratch.tmp");
        fs::create_dir_all(runtime_file.parent().unwrap()).unwrap();
        fs::write(&model_file, b"m").unwrap();
        fs::write(&runtime_file, b"r").unwrap();
        fs::write(&output_file, b"o").unwrap();
        fs::write(&temp_file, b"t").unwrap();

        let freed = wipe_ephemeral_caches(&paths).expect("wipe caches");
        assert!(freed >= 1);
        assert!(!temp_file.exists());
        assert!(model_file.exists());
        assert!(runtime_file.exists());
        assert!(output_file.exists());

        let _ = fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn migrates_legacy_root_dirs_into_pare() {
        let temp_root = std::env::temp_dir().join(format!("pare_migrate_{}", uuid::Uuid::new_v4()));
        let legacy_model = temp_root.join("models").join("vision").join("demo.gguf");
        let legacy_runtime = temp_root.join("runtimes").join("llama-cpu").join("llama-server.exe");
        let legacy_output = temp_root.join("outputs").join("pic.png");
        fs::create_dir_all(legacy_model.parent().unwrap()).unwrap();
        fs::create_dir_all(legacy_runtime.parent().unwrap()).unwrap();
        fs::create_dir_all(legacy_output.parent().unwrap()).unwrap();
        fs::write(&legacy_model, b"gguf").unwrap();
        fs::write(&legacy_runtime, b"exe").unwrap();
        fs::write(&legacy_output, b"png").unwrap();

        let paths = PortablePaths::from_root(temp_root.clone());
        paths.ensure_dirs().expect("dirs created");
        migrate_legacy_root_dirs(&paths);

        assert!(paths.models_dir.join("vision").join("demo.gguf").is_file());
        assert!(paths
            .runtimes_dir
            .join("llama-cpu")
            .join("llama-server.exe")
            .is_file());
        assert!(paths.outputs_dir.join("pic.png").is_file());
        assert!(!temp_root.join("models").exists());
        assert!(!temp_root.join("runtimes").exists());
        assert!(!temp_root.join("outputs").exists());

        let _ = fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn clears_nested_cache_files_while_keeping_root_dirs() {
        let temp_root = std::env::temp_dir().join(format!("pare_wipe_{}", uuid::Uuid::new_v4()));
        let paths = PortablePaths::from_root(temp_root.clone());
        paths.ensure_dirs().expect("dirs");

        let nested_dir = paths.temp_dir.join("sub");
        fs::create_dir_all(&nested_dir).unwrap();
        let nested_file = nested_dir.join("scratch.bin");
        let vk_file = paths.vulkan_cache_dir.join("shader.bin");
        fs::write(&nested_file, b"12345").unwrap();
        fs::write(&vk_file, b"abcdef").unwrap();

        let freed = wipe_ephemeral_caches(&paths).expect("wipe ok");
        assert_eq!(freed, 11);
        assert!(!nested_file.exists());
        assert!(!nested_dir.exists());
        assert!(!vk_file.exists());
        assert!(paths.temp_dir.is_dir());
        assert!(paths.vulkan_cache_dir.is_dir());

        let _ = fs::remove_dir_all(&temp_root);
    }
}
