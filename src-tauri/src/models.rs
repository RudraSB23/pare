use crate::fit_engine::{assess_llm_fit, assess_sd_fit, FitAssessment};
use crate::gguf::{infer_quant_from_filename, parse_gguf_header, GgufMetadata};
use crate::hardware::{EffectiveHardware, HardwareConfig};
use crate::portable::PortablePaths;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ModelKind {
    Text,
    Vision,
    Image,
}

#[derive(Debug, Clone, Serialize)]
pub struct LocalModel {
    pub id: String,
    pub name: String,
    pub filename: String,
    pub path: String,
    pub kind: ModelKind,
    pub size_bytes: u64,
    pub mmproj_path: Option<String>,
    pub mmproj_filename: Option<String>,
    pub mmproj_size_bytes: u64,
    pub gguf: Option<GgufMetadata>,
    pub quant: String,
    pub fit: FitAssessment,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalLora {
    pub id: String,
    pub name: String,
    pub filename: String,
    pub path: String,
    pub size_bytes: u64,
    pub architecture: Option<String>,
}

fn find_matching_mmproj(
    stem: &str,
    mmproj_map: &HashMap<String, (PathBuf, u64)>,
) -> Option<(PathBuf, u64)> {
    let stem_lower = stem.to_lowercase();
    if let Some(exact) = mmproj_map.get(&stem_lower) {
        return Some(exact.clone());
    }
    // Fuzzy match: look for an mmproj whose stem starts with or shares the base model prefix
    let base_prefix = stem_lower
        .split('-')
        .take(3)
        .collect::<Vec<_>>()
        .join("-");
    if !base_prefix.is_empty() {
        for (k, v) in mmproj_map {
            if k.contains(&base_prefix) || stem_lower.contains(k.trim_end_matches("-mmproj")) {
                return Some(v.clone());
            }
        }
    }
    None
}

fn collect_mmproj_files(dir: &Path) -> HashMap<String, (PathBuf, u64)> {
    let mut map = HashMap::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_file()
                && p.extension()
                    .and_then(|s| s.to_str())
                    .map(|e| e.eq_ignore_ascii_case("gguf"))
                    .unwrap_or(false)
            {
                let stem = p
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_lowercase();
                let sz = entry.metadata().map(|m| m.len()).unwrap_or(0);
                map.insert(stem, (p, sz));
            }
        }
    }
    map
}

pub fn scan_local_models(
    paths: &PortablePaths,
    effective: &EffectiveHardware,
    config: &HardwareConfig,
) -> Vec<LocalModel> {
    let mut results = Vec::new();
    let mmproj_map = collect_mmproj_files(&paths.models_dir.join("mmproj"));

    let llm_dirs = [
        (paths.models_dir.join("vision"), ModelKind::Vision),
        (paths.models_dir.join("text"), ModelKind::Text),
        (paths.models_dir.clone(), ModelKind::Text),
    ];

    for (dir, default_kind) in llm_dirs {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("");
            if !ext.eq_ignore_ascii_case("gguf") {
                continue;
            }
            let filename = p
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_string();
            let lower = filename.to_lowercase();
            // Skip mmproj, mtp, or lora sidecar files
            if lower.contains("mmproj")
                || lower.contains("mtp")
                || lower.contains("lora")
                || lower.contains("adapter")
            {
                continue;
            }

            let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
            let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("");
            let gguf = parse_gguf_header(&p).ok();

            if let Some(ref g) = gguf {
                if g.is_mmproj {
                    continue;
                }
            }

            let mmproj = find_matching_mmproj(stem, &mmproj_map);
            let (mmproj_path, mmproj_filename, mmproj_size_bytes) = match mmproj {
                Some((mp, msz)) => (
                    Some(mp.to_string_lossy().to_string()),
                    mp.file_name().and_then(|s| s.to_str()).map(|s| s.to_string()),
                    msz,
                ),
                None => (None, None, 0),
            };

            let kind = if mmproj_path.is_some() || default_kind == ModelKind::Vision {
                ModelKind::Vision
            } else {
                ModelKind::Text
            };

            let total_layers = gguf.as_ref().and_then(|g| g.block_count).unwrap_or(32);
            let quant = gguf
                .as_ref()
                .map(|g| g.quant.clone())
                .filter(|q| q != "UNKNOWN")
                .or_else(|| infer_quant_from_filename(&filename))
                .unwrap_or_else(|| "GGUF".to_string());

            let display_name = gguf
                .as_ref()
                .and_then(|g| g.name.clone())
                .filter(|n| !n.trim().is_empty())
                .unwrap_or_else(|| stem.to_string());

            let fit = assess_llm_fit(
                size_bytes,
                mmproj_size_bytes,
                total_layers,
                config.ctx_size,
                &config.kv_cache_type,
                effective,
                config,
            );

            results.push(LocalModel {
                id: p.to_string_lossy().to_string(),
                name: display_name,
                filename,
                path: p.to_string_lossy().to_string(),
                kind,
                size_bytes,
                mmproj_path,
                mmproj_filename,
                mmproj_size_bytes,
                gguf,
                quant,
                fit,
            });
        }
    }

    // Scan Image generation models (.pare/models/image/)
    let image_dir = paths.models_dir.join("image");
    if let Ok(entries) = fs::read_dir(&image_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            let ext = p
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            if !["gguf", "safetensors", "ckpt"].contains(&ext.as_str()) {
                continue;
            }
            let filename = p
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_string();
            let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or(&filename);
            let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
            let gguf = if ext == "gguf" {
                parse_gguf_header(&p).ok()
            } else {
                None
            };
            let quant = gguf
                .as_ref()
                .map(|g| g.quant.clone())
                .or_else(|| infer_quant_from_filename(&filename))
                .unwrap_or_else(|| ext.to_uppercase());
            let fit = assess_sd_fit(size_bytes, effective);

            results.push(LocalModel {
                id: p.to_string_lossy().to_string(),
                name: stem.to_string(),
                filename,
                path: p.to_string_lossy().to_string(),
                kind: ModelKind::Image,
                size_bytes,
                mmproj_path: None,
                mmproj_filename: None,
                mmproj_size_bytes: 0,
                gguf,
                quant,
                fit,
            });
        }
    }

    results.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    results
}

pub fn delete_local_model_files(
    paths: &PortablePaths,
    model_path: &str,
    delete_mmproj: bool,
    mmproj_path: Option<&str>,
) -> Result<(), String> {
    let target = PathBuf::from(model_path);
    let canon_models = fs::canonicalize(&paths.models_dir).unwrap_or(paths.models_dir.clone());
    let canon_target = fs::canonicalize(&target)
        .map_err(|e| format!("Model file not found: {e}"))?;
    if !canon_target.starts_with(&canon_models) {
        return Err("Refusing to delete file outside models directory".to_string());
    }
    fs::remove_file(&canon_target).map_err(|e| format!("Failed to delete model: {e}"))?;

    if delete_mmproj {
        if let Some(mm) = mmproj_path {
            let mm_buf = PathBuf::from(mm);
            if let Ok(canon_mm) = fs::canonicalize(&mm_buf) {
                if canon_mm.starts_with(&canon_models) {
                    let _ = fs::remove_file(&canon_mm);
                }
            }
        }
    }
    Ok(())
}

fn infer_image_lora_base(stem: &str) -> Option<String> {
    let lower = stem.to_lowercase();
    if lower.contains("flux") {
        Some("Flux".to_string())
    } else if lower.contains("sd3") {
        Some("SD3".to_string())
    } else if lower.contains("illustrious") {
        Some("Illustrious / SDXL".to_string())
    } else if lower.contains("pony") {
        Some("Pony / SDXL".to_string())
    } else if lower.contains("sdxl") || lower.contains("_xl") || lower.contains("-xl") {
        Some("SDXL".to_string())
    } else if lower.contains("sd15") || lower.contains("sd1.5") || lower.contains("sd_1_5") {
        Some("SD 1.5".to_string())
    } else {
        None
    }
}

pub fn scan_local_loras(paths: &PortablePaths) -> Vec<LocalLora> {
    let mut results = Vec::new();
    let lora_dir = paths.models_dir.join("loras");
    let Ok(entries) = fs::read_dir(&lora_dir) else {
        return results;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("");
        let is_gguf = ext.eq_ignore_ascii_case("gguf");
        let is_image_lora = ext.eq_ignore_ascii_case("safetensors")
            || ext.eq_ignore_ascii_case("ckpt")
            || ext.eq_ignore_ascii_case("pt");
        if !is_image_lora && !is_gguf {
            continue;
        }
        let filename = p
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_string();
        let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or(&filename);
        let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
        let (name, architecture) = if is_gguf {
            let gguf = parse_gguf_header(&p).ok();
            let name = gguf
                .as_ref()
                .and_then(|g| g.name.clone())
                .filter(|n| !n.trim().is_empty())
                .unwrap_or_else(|| stem.to_string());
            let arch = gguf.map(|g| g.architecture);
            (name, arch)
        } else {
            let clean = stem.replace('_', " ").replace('-', " ");
            let name = if clean.trim().is_empty() {
                stem.to_string()
            } else {
                clean
            };
            (name, infer_image_lora_base(stem))
        };
        results.push(LocalLora {
            id: p.to_string_lossy().to_string(),
            name,
            filename,
            path: p.to_string_lossy().to_string(),
            size_bytes,
            architecture,
        });
    }
    results.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    results
}

pub fn delete_local_lora_file(paths: &PortablePaths, lora_path: &str) -> Result<(), String> {
    let target = PathBuf::from(lora_path);
    let canon_models = fs::canonicalize(&paths.models_dir).unwrap_or(paths.models_dir.clone());
    let canon_target = fs::canonicalize(&target)
        .map_err(|e| format!("LoRA file not found: {e}"))?;
    if !canon_target.starts_with(&canon_models) {
        return Err("Refusing to delete LoRA outside models directory".to_string());
    }
    fs::remove_file(&canon_target).map_err(|e| format!("Failed to delete LoRA: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hardware::{detect_hardware, resolve_effective_hardware};

    #[test]
    fn scans_workspace_models_and_detects_hardware() {
        let root = PathBuf::from("D:/PROJECTS/pare");
        let paths = PortablePaths::from_root(root);
        if !paths
            .runtimes_dir
            .join("llama-cuda")
            .join("llama-server.exe")
            .is_file()
        {
            return;
        }
        let det = detect_hardware(&paths, None);
        assert!(det.cuda_runtime_available);
        assert!(det.cpu_runtime_available);
        assert!(det.sd_runtime_available);

        let cfg = HardwareConfig::default();
        let eff = resolve_effective_hardware(&det, &cfg);
        let models = scan_local_models(&paths, &eff, &cfg);
        if paths
            .models_dir
            .join("vision/gemma-4-E4B-uncensored-HauhauCS.gguf")
            .exists()
        {
            let gemma = models.iter().find(|m| m.filename.contains("gemma-4")).expect("gemma-4 found");
            assert_eq!(gemma.kind, ModelKind::Vision);
            assert!(gemma.mmproj_path.is_some());
        }
    }

    #[test]
    fn detects_runtimes_and_models_inside_pare_dir() {
        let temp_root = std::env::temp_dir().join(format!("pare_models_{}", uuid::Uuid::new_v4()));
        let paths = PortablePaths::from_root(temp_root.clone());
        paths.ensure_dirs().expect("dirs");

        for (dir, bin) in [
            ("llama-cpu", "llama-server.exe"),
            ("llama-cuda", "llama-server.exe"),
            ("sd-cuda", "sd-server.exe"),
        ] {
            let d = paths.runtimes_dir.join(dir);
            fs::create_dir_all(&d).unwrap();
            fs::write(d.join(bin), b"stub").unwrap();
        }

        let sd_model = paths.models_dir.join("image").join("sd_xl_turbo_1.0_fp16.safetensors");
        fs::write(&sd_model, b"weights").unwrap();

        let det = detect_hardware(&paths, None);
        assert!(det.cpu_runtime_available);
        assert!(det.cuda_runtime_available);
        assert!(det.sd_runtime_available);

        let cfg = HardwareConfig::default();
        let eff = resolve_effective_hardware(&det, &cfg);
        let models = scan_local_models(&paths, &eff, &cfg);
        let img = models
            .iter()
            .find(|m| m.filename == "sd_xl_turbo_1.0_fp16.safetensors")
            .expect("image model found inside .pare/models/image");
        assert_eq!(img.kind, ModelKind::Image);
        assert!(PathBuf::from(&img.path).starts_with(&paths.pare_dir));

        let _ = fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn scans_local_loras_inside_pare_dir() {
        let temp_root = std::env::temp_dir().join(format!("pare_loras_{}", uuid::Uuid::new_v4()));
        let paths = PortablePaths::from_root(temp_root.clone());
        paths.ensure_dirs().expect("dirs");

        let lora_file = paths.models_dir.join("loras").join("pixel_art_sdxl_lora.safetensors");
        fs::write(&lora_file, b"stub").unwrap();

        let loras = scan_local_loras(&paths);
        assert_eq!(loras.len(), 1);
        assert_eq!(loras[0].filename, "pixel_art_sdxl_lora.safetensors");
        assert_eq!(loras[0].architecture, Some("SDXL".to_string()));
        assert!(PathBuf::from(&loras[0].path).starts_with(&paths.pare_dir));

        delete_local_lora_file(&paths, &loras[0].path).expect("delete lora");
        assert!(!lora_file.exists());

        let _ = fs::remove_dir_all(&temp_root);
    }
}
