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
    pub gated: bool,
    pub library_name: Option<String>,
    pub runtime_supported: bool,
    pub compatibility_note: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HfRepoFile {
    pub path: String,
    pub filename: String,
    pub size_bytes: u64,
    pub quant: String,
    pub is_mmproj: bool,
    pub is_lora: bool,
    pub paired_mmproj: Option<String>,
    pub paired_mmproj_size: u64,
    pub runtime_supported: bool,
    pub compatibility_note: Option<String>,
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
    #[serde(default)]
    gated: serde_json::Value,
    #[serde(default)]
    library_name: Option<String>,
}

fn is_gated_value(val: &serde_json::Value) -> bool {
    match val {
        serde_json::Value::Bool(b) => *b,
        serde_json::Value::String(s) => !s.trim().is_empty() && !s.eq_ignore_ascii_case("false"),
        _ => false,
    }
}

pub fn assess_hf_repo_compatibility(
    repo_id: &str,
    pipeline_tag: Option<&str>,
    tags: &[String],
    library_name: Option<&str>,
    gated: bool,
    filter_kind: &str,
) -> (bool, Option<String>) {
    if gated {
        return (
            false,
            Some("Gated model: requires Hugging Face access token".to_string()),
        );
    }

    let id_lower = repo_id.to_lowercase();
    let pipe = pipeline_tag.unwrap_or("").to_lowercase();
    let lib = library_name.unwrap_or("").to_lowercase();
    let has_tag = |needle: &str| tags.iter().any(|t| t.eq_ignore_ascii_case(needle));

    if filter_kind == "lora" {
        if matches!(
            pipe.as_str(),
            "text-generation"
                | "text-to-video"
                | "image-to-video"
                | "automatic-speech-recognition"
                | "text-to-speech"
                | "text-to-audio"
                | "feature-extraction"
                | "sentence-similarity"
                | "reranking"
        ) {
            return (
                false,
                Some("Not a text-to-image LoRA (sd-server supports image LoRAs only)".to_string()),
            );
        }
        let has_image_or_lora_signal = has_tag("safetensors")
            || has_tag("lora")
            || has_tag("diffusers")
            || has_tag("gguf")
            || id_lower.contains("lora");
        let unsupported_only = ["mlx", "onnx", "openvino", "coreml"];
        if !has_image_or_lora_signal
            && unsupported_only
                .iter()
                .any(|r| has_tag(r) || lib.contains(*r) || id_lower.contains(&format!("-{r}")))
        {
            return (
                false,
                Some("Unsupported format for sd-server image LoRAs".to_string()),
            );
        }
        return (
            true,
            Some("Image LoRA add-on: saves to .pare/models/loras/".to_string()),
        );
    }

    if filter_kind == "image" {
        if has_tag("lora") || has_tag("controlnet") || id_lower.contains("lora") {
            return (
                false,
                Some("Image LoRA add-on: switch filter to Image LoRAs to download as an add-on".to_string()),
            );
        }
        if matches!(
            pipe.as_str(),
            "text-to-video"
                | "image-to-video"
                | "text-to-audio"
                | "text-to-speech"
                | "automatic-speech-recognition"
                | "feature-extraction"
        ) {
            return (
                false,
                Some(format!("Pipeline '{pipe}' is not supported by sd-server")),
            );
        }
        if has_tag("diffusers") && !has_tag("gguf") && !has_tag("safetensors") {
            return (
                true,
                Some("Diffusers repo: inspect files for a single .safetensors or .gguf checkpoint".to_string()),
            );
        }
        return (true, None);
    }

    // LLM / llama.cpp runtime compatibility checks
    let has_gguf = has_tag("gguf") || id_lower.contains("gguf");
    let unsupported_quant_or_runtime = ["mlx", "onnx", "openvino", "coreml", "tensorrt", "exl2", "awq", "gptq"];
    if !has_gguf {
        if let Some(rt) = unsupported_quant_or_runtime
            .iter()
            .find(|r| has_tag(r) || lib.contains(*r) || id_lower.contains(&format!("-{r}")))
        {
            return (
                false,
                Some(format!(
                    "{} format is not supported by llama.cpp (requires GGUF)",
                    rt.to_uppercase()
                )),
            );
        }
        return (
            false,
            Some("No GGUF weights found (not supported by llama.cpp)".to_string()),
        );
    }

    if matches!(
        pipe.as_str(),
        "text-to-image" | "image-to-image" | "text-to-video" | "image-to-video" | "text-to-3d"
    ) {
        return (
            false,
            Some("Diffusion/video GGUF: switch filter to Image models (or use Image Studio)".to_string()),
        );
    }

    if matches!(
        pipe.as_str(),
        "feature-extraction" | "sentence-similarity" | "reranking"
    ) {
        return (
            false,
            Some("Embedding/reranker model (not intended for interactive chat)".to_string()),
        );
    }

    if matches!(
        pipe.as_str(),
        "automatic-speech-recognition" | "text-to-speech" | "text-to-audio" | "audio-classification"
    ) {
        return (
            false,
            Some("Audio/speech model (not supported by llama.cpp chat)".to_string()),
        );
    }

    if matches!(
        pipe.as_str(),
        "object-detection"
            | "image-classification"
            | "image-segmentation"
            | "depth-estimation"
            | "fill-mask"
            | "token-classification"
            | "zero-shot-classification"
    ) {
        return (
            false,
            Some(format!("Task '{pipe}' is not supported by llama.cpp chat")),
        );
    }

    let unsupported_arch_hints = ["whisper", "kokoro", "musicgen", "parler", "bark", "yolov", "sam-"];
    if unsupported_arch_hints.iter().any(|h| id_lower.contains(h)) {
        return (
            false,
            Some("Speech/vision-only architecture not supported in llama.cpp chat".to_string()),
        );
    }

    if has_tag("lora") || has_tag("peft") || has_tag("adapter") || id_lower.contains("-lora") {
        return (
            true,
            Some("LoRA adapter: requires a matching base GGUF model".to_string()),
        );
    }

    (true, None)
}

pub fn assess_hf_file_compatibility(
    path: &str,
    filename: &str,
    is_image_repo: bool,
) -> (bool, bool, Option<String>) {
    let lower = filename.to_lowercase();
    let path_lower = path.to_lowercase();

    // Detect multi-part split GGUF shards like model-00001-of-00004.gguf
    if let Some(idx) = lower.rfind("-of-") {
        let after = lower[idx + 4..].trim_end_matches(".gguf").trim_end_matches(".safetensors");
        if !after.is_empty() && after.chars().all(|c| c.is_ascii_digit()) {
            return (
                false,
                false,
                Some("Multi-part split GGUF shard (single-file download unsupported)".to_string()),
            );
        }
    }

    if lower.contains("imatrix")
        || lower.contains("vocab")
        || lower.contains("tokenizer")
        || lower.contains("mtp")
        || lower.starts_with(".")
    {
        return (
            false,
            false,
            Some("Auxiliary sidecar file, not a runnable model".to_string()),
        );
    }

    if lower.contains("lora") || lower.contains("adapter") || path_lower.contains("/lora") {
        let note = if is_image_repo {
            "Image LoRA add-on (saves to .pare/models/loras/)"
        } else {
            "LoRA adapter (saves to .pare/models/loras/)"
        };
        return (true, true, Some(note.to_string()));
    }

    (false, true, None)
}

async fn fetch_hf_search_batch(
    client: &reqwest::Client,
    trimmed_query: &str,
    filter_kind: &str,
    apply_runtime_filter: bool,
    limit: &str,
) -> Result<Vec<HfApiModelRaw>, String> {
    let mut url = reqwest::Url::parse("https://huggingface.co/api/models")
        .map_err(|e| e.to_string())?;
    {
        let mut pairs = url.query_pairs_mut();
        if !trimmed_query.is_empty() {
            pairs.append_pair("search", trimmed_query);
        }
        if apply_runtime_filter {
            if filter_kind == "image" || filter_kind == "lora" {
                pairs.append_pair("pipeline_tag", "text-to-image");
            } else {
                pairs.append_pair("filter", "gguf");
            }
        }
        pairs.append_pair("sort", "downloads");
        pairs.append_pair("direction", "-1");
        pairs.append_pair("limit", limit);
    }

    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Hugging Face API request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Hugging Face API returned {}", resp.status()));
    }
    resp.json::<Vec<HfApiModelRaw>>()
        .await
        .map_err(|e| format!("Failed parsing Hugging Face response: {e}"))
}

pub async fn search_hf_models(
    client: &reqwest::Client,
    query: &str,
    filter_kind: &str,
) -> Result<Vec<HfSearchResult>, String> {
    let trimmed = query.trim();
    let effective_query = if filter_kind == "lora" {
        if trimmed.is_empty() {
            "lora".to_string()
        } else if trimmed.to_lowercase().contains("lora") {
            trimmed.to_string()
        } else {
            format!("{trimmed} lora")
        }
    } else {
        trimmed.to_string()
    };
    let mut raw = fetch_hf_search_batch(client, &effective_query, filter_kind, true, "24").await?;

    // If a user searches explicitly for a repo name/family that has few GGUF matches,
    // also fetch general matches so unsupported repos appear clearly badged instead of silently missing.
    if filter_kind == "llm" && !trimmed.is_empty() && raw.len() < 8 {
        if let Ok(extra) = fetch_hf_search_batch(client, trimmed, filter_kind, false, "16").await {
            for item in extra {
                if raw.len() >= 24 {
                    break;
                }
                if !raw.iter().any(|existing| existing.id == item.id) {
                    raw.push(item);
                }
            }
        }
    }

    let mut mapped: Vec<HfSearchResult> = raw
        .into_iter()
        .map(|m| {
            let gated = is_gated_value(&m.gated);
            let (runtime_supported, compatibility_note) = assess_hf_repo_compatibility(
                &m.id,
                m.pipeline_tag.as_deref(),
                &m.tags,
                m.library_name.as_deref(),
                gated,
                filter_kind,
            );
            HfSearchResult {
                repo_id: m.id,
                downloads: m.downloads,
                likes: m.likes,
                pipeline_tag: m.pipeline_tag,
                tags: m.tags,
                last_modified: m.last_modified,
                gated,
                library_name: m.library_name,
                runtime_supported,
                compatibility_note,
            }
        })
        .collect();

    mapped.sort_by(|a, b| {
        b.runtime_supported
            .cmp(&a.runtime_supported)
            .then_with(|| b.downloads.cmp(&a.downloads))
    });
    Ok(mapped)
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

            let (is_lora, runtime_supported, compatibility_note) =
                assess_hf_file_compatibility(&entry.path, &filename, is_image_repo);

            HfRepoFile {
                path: entry.path,
                filename,
                size_bytes: entry.size,
                quant,
                is_mmproj: false,
                is_lora,
                paired_mmproj,
                paired_mmproj_size,
                runtime_supported,
                compatibility_note,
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
        "lora" => "loras",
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_hf_repo_runtime_compatibility() {
        let (ok, _) = assess_hf_repo_compatibility(
            "bartowski/Qwen2.5-3B-Instruct-GGUF",
            Some("text-generation"),
            &["gguf".to_string()],
            None,
            false,
            "llm",
        );
        assert!(ok);

        let (ok_gated, note_gated) = assess_hf_repo_compatibility(
            "meta-llama/Llama-3.1-8B-Instruct",
            Some("text-generation"),
            &["gguf".to_string()],
            None,
            true,
            "llm",
        );
        assert!(!ok_gated);
        assert!(note_gated.unwrap().contains("Gated"));

        let (ok_mlx, note_mlx) = assess_hf_repo_compatibility(
            "mlx-community/Qwen2.5-7B-4bit",
            Some("text-generation"),
            &["mlx".to_string()],
            Some("mlx"),
            false,
            "llm",
        );
        assert!(!ok_mlx);
        assert!(note_mlx.unwrap().contains("MLX"));

        let (ok_embed, note_embed) = assess_hf_repo_compatibility(
            "CompendiumLabs/bge-large-en-v1.5-gguf",
            Some("feature-extraction"),
            &["gguf".to_string()],
            None,
            false,
            "llm",
        );
        assert!(!ok_embed);
        assert!(note_embed.unwrap().contains("Embedding"));

        let (ok_lora, note_lora) = assess_hf_repo_compatibility(
            "user/qwen-coder-lora-gguf",
            Some("text-generation"),
            &["gguf".to_string(), "lora".to_string()],
            None,
            false,
            "llm",
        );
        assert!(ok_lora);
        assert!(note_lora.unwrap().contains("LoRA"));

        let (ok_lora_tab, note_lora_tab) = assess_hf_repo_compatibility(
            "user/sdxl-anime-lora",
            Some("text-to-image"),
            &["lora".to_string(), "safetensors".to_string()],
            None,
            false,
            "lora",
        );
        assert!(ok_lora_tab);
        assert!(note_lora_tab.unwrap().contains(".pare/models/loras/"));

        let (ok_lora_text_rejected, _) = assess_hf_repo_compatibility(
            "user/qwen-style-lora-gguf",
            Some("text-generation"),
            &["gguf".to_string(), "lora".to_string()],
            None,
            false,
            "lora",
        );
        assert!(!ok_lora_text_rejected);

        let (ok_lora_in_image_filter, note_img_lora) = assess_hf_repo_compatibility(
            "user/sdxl-anime-lora",
            Some("text-to-image"),
            &["lora".to_string()],
            None,
            false,
            "image",
        );
        assert!(!ok_lora_in_image_filter);
        assert!(note_img_lora.unwrap().contains("Image LoRAs"));
    }

    #[test]
    fn checks_hf_file_compatibility_for_shards_and_loras() {
        let (is_lora, supported, note) = assess_hf_file_compatibility(
            "model-00001-of-00004.gguf",
            "model-00001-of-00004.gguf",
            false,
        );
        assert!(!is_lora);
        assert!(!supported);
        assert!(note.unwrap().contains("split"));

        let (is_lora2, supported2, note2) = assess_hf_file_compatibility(
            "pixel_art_sdxl_lora.safetensors",
            "pixel_art_sdxl_lora.safetensors",
            true,
        );
        assert!(is_lora2);
        assert!(supported2);
        assert!(note2.unwrap().contains("Image LoRA"));

        let (is_lora3, supported3, note3) = assess_hf_file_compatibility(
            "Qwen2.5-3B-Instruct-Q4_K_M.gguf",
            "Qwen2.5-3B-Instruct-Q4_K_M.gguf",
            false,
        );
        assert!(!is_lora3);
        assert!(supported3);
        assert!(note3.is_none());
    }
}
