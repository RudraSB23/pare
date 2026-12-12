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

    // Production / USB stick mode: runtimes/ or models/ sits right beside the executable.
    if exe_dir.join("runtimes").is_dir() || exe_dir.join("models").is_dir() {
        return exe_dir;
    }

    // Development mode (`cargo tauri dev` runs from src-tauri/target/debug): walk up ancestors.
    for ancestor in exe_dir.ancestors() {
        if ancestor.join("runtimes").is_dir()
            || (ancestor.join("src-tauri").is_dir() && ancestor.join("models").is_dir())
        {
            return ancestor.to_path_buf();
        }
    }

    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors() {
            if ancestor.join("runtimes").is_dir() || ancestor.join("models").is_dir() {
                return ancestor.to_path_buf();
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
            hf_cache_dir: pare_dir.join("hf_cache"),
            db_path: pare_dir.join("pare.db"),
            models_dir: root.join("models"),
            runtimes_dir: root.join("runtimes"),
            outputs_dir: root.join("outputs"),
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
            &self.hf_cache_dir,
            &self.models_dir,
            &self.models_dir.join("text"),
            &self.models_dir.join("vision"),
            &self.models_dir.join("mmproj"),
            &self.models_dir.join("image"),
            &self.outputs_dir,
        ] {
            fs::create_dir_all(dir)?;
        }
        Ok(())
    }
}

pub fn init_isolation() -> PortablePaths {
    let root = resolve_portable_root();
    let paths = PortablePaths::from_root(root);
    let _ = paths.ensure_dirs();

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

pub fn wipe_ephemeral_caches(paths: &PortablePaths) -> Result<u64, String> {
    let mut freed = 0u64;
    for dir in [&paths.temp_dir, &paths.cuda_cache_dir, &paths.hf_cache_dir] {
        freed = freed.saturating_add(dir_size_bytes(dir));
        if dir.exists() {
            fs::remove_dir_all(dir).map_err(|e| format!("Failed to clear {}: {e}", dir.display()))?;
        }
        fs::create_dir_all(dir).map_err(|e| format!("Failed to recreate {}: {e}", dir.display()))?;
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
        let val = std::env::var(k).unwrap_or_default();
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
        std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &paths.webview_dir);
        std::env::set_var("TEMP", &paths.temp_dir);
        std::env::set_var("TMP", &paths.temp_dir);
        std::env::set_var("CUDA_CACHE_PATH", &paths.cuda_cache_dir);
        std::env::set_var("HF_HOME", &paths.hf_cache_dir);

        let status = get_isolation_status(&paths, false);
        assert!(status.zero_trace_verified);
        assert!(status.redirected_env_vars["TEMP"].contains(".pare"));
        let _ = fs::remove_dir_all(&temp_root);
    }
}
