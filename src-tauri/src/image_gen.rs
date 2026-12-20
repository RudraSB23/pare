use crate::db::{Database, GeneratedImageRecord};
use crate::portable::PortablePaths;
use crate::runtime::ActiveLoraConfig;
use base64::Engine as _;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use uuid::Uuid;

#[derive(Debug, Clone, Deserialize)]
pub struct ImageGenRequest {
    pub prompt: String,
    pub negative_prompt: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub cfg_scale: f64,
    pub seed: i64,
    #[serde(default)]
    pub incognito: bool,
    #[serde(default)]
    pub loras: Vec<ActiveLoraConfig>,
}

pub fn compose_sd_prompt_with_loras(
    prompt: &str,
    loras: &[ActiveLoraConfig],
    loras_dir: &Path,
) -> String {
    if loras.is_empty() {
        return prompt.to_string();
    }
    let canon_loras_dir = fs::canonicalize(loras_dir).unwrap_or_else(|_| loras_dir.to_path_buf());
    let mut result = prompt.to_string();
    let lower_prompt = prompt.to_lowercase();

    for lora in loras {
        let p = PathBuf::from(lora.path.trim());
        let Ok(canon) = fs::canonicalize(&p) else {
            continue;
        };
        if !canon.is_file() || !canon.starts_with(&canon_loras_dir) {
            continue;
        }
        let Some(stem) = canon.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        if stem.is_empty() {
            continue;
        }
        let needle = format!("<lora:{}:", stem.to_lowercase());
        if lower_prompt.contains(&needle) {
            continue;
        }
        let clamped = lora.scale.clamp(0.05, 2.0);
        result.push_str(&format!(" <lora:{stem}:{clamped:.2}>"));
    }

    result
}

#[derive(Debug, Clone, Serialize)]
pub struct ImageGenResult {
    pub record: GeneratedImageRecord,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "event", content = "data")]
pub enum ImageGenProgressEvent {
    Progress {
        step: u32,
        total_steps: u32,
        elapsed_secs: u64,
        eta_secs: Option<u64>,
        secs_per_step: Option<f64>,
        phase: String,
    },
}

pub async fn generate_sd_image(
    paths: &PortablePaths,
    db: &Database,
    port: u16,
    model_name: &str,
    req: ImageGenRequest,
) -> Result<GeneratedImageRecord, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|e| e.to_string())?;

    let start = Instant::now();
    let size_str = format!("{}x{}", req.width, req.height);
    let effective_prompt =
        compose_sd_prompt_with_loras(&req.prompt, &req.loras, &paths.models_dir.join("loras"));

    // sd-server supports OpenAI /v1/images/generations as well as /v1/txt2img
    let url = format!("http://127.0.0.1:{port}/v1/images/generations");
    let mut body = json!({
        "prompt": effective_prompt,
        "size": size_str,
        "n": 1,
        "response_format": "b64_json",
        "steps": req.steps,
        "sample_steps": req.steps,
        "cfg_scale": req.cfg_scale,
    });

    if !req.negative_prompt.trim().is_empty() {
        body["negative_prompt"] = json!(req.negative_prompt);
    }
    if req.seed >= 0 {
        body["seed"] = json!(req.seed);
    }

    let resp = client
        .post(&url)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Failed calling sd-server: {e}"))?;

    let b64_img = if resp.status().is_success() {
        let val: Value = resp
            .json()
            .await
            .map_err(|e| format!("Invalid JSON from sd-server: {e}"))?;
        val.get("data")
            .and_then(|d| d.as_array())
            .and_then(|arr| arr.first())
            .and_then(|item| item.get("b64_json"))
            .and_then(|s| s.as_str())
            .map(|s| s.to_string())
            .ok_or_else(|| format!("Unexpected sd-server payload: {val}"))?
    } else {
        // Fallback to /v1/txt2img endpoint
        let txt2img_url = format!("http://127.0.0.1:{port}/v1/txt2img");
        let fallback_body = json!({
            "prompt": effective_prompt,
            "negative_prompt": req.negative_prompt,
            "width": req.width,
            "height": req.height,
            "steps": req.steps,
            "cfg_scale": req.cfg_scale,
            "seed": req.seed,
        });
        let fb_resp = client
            .post(&txt2img_url)
            .json(&fallback_body)
            .send()
            .await
            .map_err(|e| format!("sd-server txt2img failed: {e}"))?;
        if !fb_resp.status().is_success() {
            let status = fb_resp.status();
            let err_txt = fb_resp.text().await.unwrap_or_default();
            return Err(format!("sd-server error ({status}): {err_txt}"));
        }
        let val: Value = fb_resp.json().await.map_err(|e| e.to_string())?;
        val.get("images")
            .and_then(|d| d.as_array())
            .and_then(|arr| arr.first())
            .and_then(|s| s.as_str())
            .map(|s| s.to_string())
            .ok_or_else(|| format!("Unexpected txt2img response: {val}"))?
    };

    let clean_b64 = b64_img
        .split(',')
        .last()
        .unwrap_or(&b64_img)
        .trim();
    let png_bytes = base64::engine::general_purpose::STANDARD
        .decode(clean_b64)
        .map_err(|e| format!("Failed decoding generated PNG base64: {e}"))?;

    let id = Uuid::new_v4().to_string();
    let elapsed_ms = start.elapsed().as_millis() as u64;
    let data_url = format!("data:image/png;base64,{clean_b64}");

    let file_path = if req.incognito {
        "RAM (Incognito)".to_string()
    } else {
        let ts = Utc::now().format("%Y%m%d_%H%M%S").to_string();
        let filename = format!("pare_{ts}_{}.png", &id[..8]);
        let out_path = paths.outputs_dir.join(&filename);
        fs::write(&out_path, &png_bytes)
            .map_err(|e| format!("Failed writing output image: {e}"))?;
        out_path.to_string_lossy().to_string()
    };

    let rec = GeneratedImageRecord {
        id,
        prompt: req.prompt,
        negative_prompt: req.negative_prompt,
        model_name: model_name.to_string(),
        width: req.width,
        height: req.height,
        steps: req.steps,
        cfg_scale: req.cfg_scale,
        seed: req.seed,
        file_path,
        data_url: Some(data_url),
        elapsed_ms,
        created_at: Utc::now().to_rfc3339(),
    };

    if !req.incognito {
        db.insert_generated_image(&rec)?;
    }
    Ok(rec)
}

pub fn resolve_output_image_path(paths: &PortablePaths, stored_path: &str) -> PathBuf {
    let p = PathBuf::from(stored_path);
    if p.is_file() {
        return p;
    }
    if let Some(name) = p.file_name() {
        let migrated = paths.outputs_dir.join(name);
        if migrated.is_file() {
            return migrated;
        }
    }
    p
}

pub fn attach_data_urls(
    paths: &PortablePaths,
    records: Vec<GeneratedImageRecord>,
) -> Vec<GeneratedImageRecord> {
    records
        .into_iter()
        .map(|mut rec| {
            let p = resolve_output_image_path(paths, &rec.file_path);
            if p.is_file() {
                rec.file_path = p.to_string_lossy().to_string();
                if let Ok(bytes) = fs::read(&p) {
                    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
                    rec.data_url = Some(format!("data:image/png;base64,{encoded}"));
                }
            }
            rec
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn composes_sd_prompt_with_valid_loras_only() {
        let base = std::env::temp_dir().join(format!("pare_sd_lora_{}", Uuid::new_v4()));
        let loras_dir = base.join("loras");
        fs::create_dir_all(&loras_dir).unwrap();

        let valid = loras_dir.join("pixel_art_sdxl.safetensors");
        let outside = base.join("outside.safetensors");
        fs::write(&valid, b"stub").unwrap();
        fs::write(&outside, b"stub").unwrap();

        let loras = vec![
            ActiveLoraConfig {
                path: valid.to_string_lossy().to_string(),
                scale: 0.8,
            },
            ActiveLoraConfig {
                path: outside.to_string_lossy().to_string(),
                scale: 0.9,
            },
        ];

        let out = compose_sd_prompt_with_loras("cozy cabin", &loras, &loras_dir);
        assert_eq!(out, "cozy cabin <lora:pixel_art_sdxl:0.80>");

        let already = compose_sd_prompt_with_loras(
            "cozy cabin <LORA:pixel_art_sdxl:0.5>",
            &loras,
            &loras_dir,
        );
        assert_eq!(already, "cozy cabin <LORA:pixel_art_sdxl:0.5>");

        let _ = fs::remove_dir_all(&base);
    }
}
