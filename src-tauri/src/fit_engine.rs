use crate::hardware::{EffectiveHardware, HardwareConfig};
use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum FitTier {
    FullGpu,
    Hybrid,
    CpuOnly,
    WontFit,
}

#[derive(Debug, Clone, Serialize)]
pub struct FitAssessment {
    pub tier: FitTier,
    pub recommended_ngl: u32,
    pub total_layers: u32,
    pub estimated_vram_mb: u64,
    pub estimated_ram_mb: u64,
    pub estimated_tps: f32,
    pub reason: String,
}

pub fn assess_llm_fit(
    model_size_bytes: u64,
    mmproj_size_bytes: u64,
    total_layers: u32,
    ctx_size: u32,
    kv_cache_type: &str,
    effective: &EffectiveHardware,
    config: &HardwareConfig,
) -> FitAssessment {
    let model_mb = (model_size_bytes / (1024 * 1024)).max(1);
    let mmproj_mb = mmproj_size_bytes / (1024 * 1024);
    let layers = total_layers.max(32);

    // Estimate KV cache MB based on context length, model scale proxy, and KV quantization.
    let kv_factor = match kv_cache_type {
        "q4_0" => 0.30,
        "q8_0" => 0.55,
        _ => 1.0,
    };
    let model_scale_factor = (model_mb as f64 / 4096.0).clamp(0.4, 3.0);
    let kv_mb = ((ctx_size as f64 / 4096.0) * 320.0 * model_scale_factor * kv_factor).round() as u64;
    let runtime_reserve_mb: u64 = 420;
    let total_needed_mb = model_mb + mmproj_mb + kv_mb + runtime_reserve_mb;

    // CPU-only mode
    if effective.active_backend == "cpu" || effective.vram_total_mb < 1024 {
        let ram_needed = model_mb + mmproj_mb + kv_mb + 400;
        if ram_needed <= effective.ram_available_mb {
            let tps = (18.0 / (model_mb as f32 / 2500.0).max(0.6)).clamp(2.5, 28.0);
            return FitAssessment {
                tier: FitTier::CpuOnly,
                recommended_ngl: 0,
                total_layers: layers,
                estimated_vram_mb: 0,
                estimated_ram_mb: ram_needed,
                estimated_tps: (tps * 10.0).round() / 10.0,
                reason: format!("Fits in {} MB RAM (CPU threads: {})", effective.ram_available_mb, effective.cpu_threads),
            };
        } else {
            return FitAssessment {
                tier: FitTier::WontFit,
                recommended_ngl: 0,
                total_layers: layers,
                estimated_vram_mb: 0,
                estimated_ram_mb: ram_needed,
                estimated_tps: 0.0,
                reason: format!("Needs ~{} MB RAM, only {} MB available", ram_needed, effective.ram_available_mb),
            };
        }
    }

    // Use effective VRAM budget (free VRAM when un-overridden, or simulated total minus small display margin)
    let vram_budget = if config.override_enabled && config.custom_vram_mb.is_some() {
        effective.vram_free_mb
    } else {
        effective.vram_free_mb.max((effective.vram_total_mb * 85) / 100)
    };

    let gpu_tps_scale: f32 = if effective.active_backend == "vulkan" {
        0.85
    } else {
        1.0
    };

    // Respect manual -ngl override for estimation if active
    if config.gpu_layers_mode == "manual" {
        let manual_ngl = (config.gpu_layers_manual.max(0) as u32).min(layers);
        let gpu_ratio = manual_ngl as f64 / layers as f64;
        let est_vram = ((model_mb as f64 * gpu_ratio) as u64) + mmproj_mb + kv_mb + runtime_reserve_mb;
        let est_ram = model_mb.saturating_sub((model_mb as f64 * gpu_ratio) as u64);
        let tier = if est_vram > effective.vram_total_mb {
            FitTier::WontFit
        } else if manual_ngl == 0 {
            FitTier::CpuOnly
        } else if manual_ngl >= layers {
            FitTier::FullGpu
        } else {
            FitTier::Hybrid
        };
        let tps = match tier {
            FitTier::FullGpu => (55.0 / (model_mb as f32 / 4000.0).max(0.7)) * gpu_tps_scale,
            FitTier::Hybrid => {
                ((16.0 + 28.0 * gpu_ratio as f32) / (model_mb as f32 / 4000.0).max(0.8))
                    * gpu_tps_scale
            }
            FitTier::CpuOnly => 8.0,
            FitTier::WontFit => 0.0,
        };
        return FitAssessment {
            tier,
            recommended_ngl: manual_ngl,
            total_layers: layers,
            estimated_vram_mb: est_vram,
            estimated_ram_mb: est_ram,
            estimated_tps: (tps * 10.0).round() / 10.0,
            reason: format!("Manual override: {}/{} layers on GPU", manual_ngl, layers),
        };
    }

    if total_needed_mb <= vram_budget {
        let tps = ((64.0 / (model_mb as f32 / 3800.0).max(0.65)).clamp(12.0, 120.0))
            * gpu_tps_scale;
        return FitAssessment {
            tier: FitTier::FullGpu,
            recommended_ngl: layers,
            total_layers: layers,
            estimated_vram_mb: total_needed_mb,
            estimated_ram_mb: 350,
            estimated_tps: (tps * 10.0).round() / 10.0,
            reason: format!("All {} layers fit in {} MB VRAM budget", layers, vram_budget),
        };
    }

    // Check Hybrid GPU + RAM offload
    let overhead_on_gpu = mmproj_mb + kv_mb + runtime_reserve_mb;
    if vram_budget > overhead_on_gpu + 400 {
        let vram_for_weights = vram_budget - overhead_on_gpu;
        let mb_per_layer = (model_mb as f64) / (layers as f64);
        let gpu_layers = ((vram_for_weights as f64 / mb_per_layer).floor() as u32).clamp(1, layers - 1);
        let gpu_weights_mb = ((gpu_layers as f64) * mb_per_layer).round() as u64;
        let ram_spill_mb = model_mb.saturating_sub(gpu_weights_mb) + 300;

        if ram_spill_mb <= effective.ram_available_mb {
            let gpu_frac = gpu_layers as f32 / layers as f32;
            let tps = ((12.0 + 36.0 * gpu_frac).clamp(6.0, 45.0)) * gpu_tps_scale;
            return FitAssessment {
                tier: FitTier::Hybrid,
                recommended_ngl: gpu_layers,
                total_layers: layers,
                estimated_vram_mb: gpu_weights_mb + overhead_on_gpu,
                estimated_ram_mb: ram_spill_mb,
                estimated_tps: (tps * 10.0).round() / 10.0,
                reason: format!(
                    "Hybrid split: {}/{} layers in VRAM (~{} MB), {} MB spilled to RAM",
                    gpu_layers, layers, gpu_weights_mb + overhead_on_gpu, ram_spill_mb
                ),
            };
        }
    }

    // Fall back to CPU RAM check if GPU has no headroom for even partial layers
    let ram_needed = model_mb + mmproj_mb + kv_mb + 400;
    if ram_needed <= effective.ram_available_mb {
        let tps = (14.0 / (model_mb as f32 / 3000.0).max(0.7)).clamp(2.0, 22.0);
        return FitAssessment {
            tier: FitTier::CpuOnly,
            recommended_ngl: 0,
            total_layers: layers,
            estimated_vram_mb: 0,
            estimated_ram_mb: ram_needed,
            estimated_tps: (tps * 10.0).round() / 10.0,
            reason: format!("Too large for {} MB VRAM; runs in {} MB system RAM", vram_budget, effective.ram_available_mb),
        };
    }

    FitAssessment {
        tier: FitTier::WontFit,
        recommended_ngl: 0,
        total_layers: layers,
        estimated_vram_mb: total_needed_mb,
        estimated_ram_mb: ram_needed,
        estimated_tps: 0.0,
        reason: format!(
            "Needs ~{} MB (VRAM {} MB / RAM {} MB available)",
            total_needed_mb, vram_budget, effective.ram_available_mb
        ),
    }
}

pub fn assess_sd_fit(model_size_bytes: u64, effective: &EffectiveHardware) -> FitAssessment {
    let model_mb = (model_size_bytes / (1024 * 1024)).max(1);
    let needed_vram = model_mb + 1200; // latent activations + VAE decode buffer

    if effective.active_backend == "cpu" || effective.vram_total_mb < 2048 {
        return FitAssessment {
            tier: FitTier::WontFit,
            recommended_ngl: 0,
            total_layers: 1,
            estimated_vram_mb: 0,
            estimated_ram_mb: needed_vram,
            estimated_tps: 0.0,
            reason: "Stable Diffusion GPU runtime requires a GPU (>= 2 GB VRAM)".to_string(),
        };
    }

    if needed_vram <= effective.vram_free_mb.max((effective.vram_total_mb * 85) / 100) {
        return FitAssessment {
            tier: FitTier::FullGpu,
            recommended_ngl: 1,
            total_layers: 1,
            estimated_vram_mb: needed_vram,
            estimated_ram_mb: 600,
            estimated_tps: 1.0,
            reason: format!("Full VRAM execution (~{} MB)", needed_vram),
        };
    }

    FitAssessment {
        tier: FitTier::Hybrid,
        recommended_ngl: 1,
        total_layers: 1,
        estimated_vram_mb: effective.vram_total_mb.saturating_sub(500),
        estimated_ram_mb: model_mb,
        estimated_tps: 0.5,
        reason: "Uses --offload-to-cpu + --max-vram graph splitting to fit GPU budget".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mock_effective(vram_total: u64, vram_free: u64, ram_avail: u64, backend: &str) -> EffectiveHardware {
        EffectiveHardware {
            vram_total_mb: vram_total,
            vram_free_mb: vram_free,
            ram_total_mb: ram_avail + 4096,
            ram_available_mb: ram_avail,
            cpu_threads: 8,
            active_backend: backend.to_string(),
            is_overridden: false,
            gpu_name: Some("RTX 4050".to_string()),
        }
    }

    #[test]
    fn rtx_4050_6gb_with_gemma4_vision_predicts_hybrid() {
        let eff = mock_effective(6141, 5600, 12000, "cuda");
        let cfg = HardwareConfig::default();
        // 5.33 GB model + 990 MB mmproj
        let fit = assess_llm_fit(5_335_285_728, 990_288_832, 42, 4096, "q8_0", &eff, &cfg);
        assert_eq!(fit.tier, FitTier::Hybrid);
        assert!(fit.recommended_ngl > 0 && fit.recommended_ngl < 42);
    }

    #[test]
    fn rtx_4070_12gb_fits_full_gpu() {
        let eff = mock_effective(12288, 11400, 16000, "cuda");
        let cfg = HardwareConfig::default();
        let fit = assess_llm_fit(5_335_285_728, 990_288_832, 42, 4096, "q8_0", &eff, &cfg);
        assert_eq!(fit.tier, FitTier::FullGpu);
        assert_eq!(fit.recommended_ngl, 42);
    }

    #[test]
    fn cpu_override_runs_cpu_only() {
        let eff = mock_effective(0, 0, 14000, "cpu");
        let cfg = HardwareConfig {
            backend: "cpu".to_string(),
            ..Default::default()
        };
        let fit = assess_llm_fit(2_500_000_000, 0, 32, 4096, "q8_0", &eff, &cfg);
        assert_eq!(fit.tier, FitTier::CpuOnly);
        assert_eq!(fit.recommended_ngl, 0);
    }

    #[test]
    fn tiny_ram_override_reports_wont_fit() {
        let eff = mock_effective(0, 0, 1500, "cpu");
        let cfg = HardwareConfig::default();
        let fit = assess_llm_fit(5_335_285_728, 0, 42, 4096, "q8_0", &eff, &cfg);
        assert_eq!(fit.tier, FitTier::WontFit);
    }

    #[test]
    fn amd_8gb_vulkan_fits_and_scales_tps() {
        let eff_vk = EffectiveHardware {
            gpu_name: Some("AMD Radeon RX 7600".to_string()),
            ..mock_effective(8192, 7500, 16000, "vulkan")
        };
        let eff_cu = mock_effective(8192, 7500, 16000, "cuda");
        let cfg = HardwareConfig::default();
        let fit_vk = assess_llm_fit(3_000_000_000, 0, 32, 4096, "q8_0", &eff_vk, &cfg);
        let fit_cu = assess_llm_fit(3_000_000_000, 0, 32, 4096, "q8_0", &eff_cu, &cfg);
        assert_eq!(fit_vk.tier, FitTier::FullGpu);
        assert!(fit_vk.estimated_tps < fit_cu.estimated_tps);
    }
}
