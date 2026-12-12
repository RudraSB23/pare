use crate::portable::PortablePaths;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::process::Command;
use std::time::Instant;
use sysinfo::{CpuRefreshKind, MemoryRefreshKind, RefreshKind, System};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GpuInfo {
    pub name: String,
    pub vendor: String,
    pub vram_total_mb: u64,
    pub vram_used_mb: u64,
    pub vram_free_mb: u64,
    pub utilization_pct: u32,
    pub temperature_c: Option<u32>,
    pub driver_version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedHardware {
    pub cpu_brand: String,
    pub cpu_physical_cores: usize,
    pub cpu_logical_cores: usize,
    pub ram_total_mb: u64,
    pub ram_available_mb: u64,
    pub ram_used_mb: u64,
    pub gpus: Vec<GpuInfo>,
    pub cuda_runtime_available: bool,
    pub cpu_runtime_available: bool,
    pub sd_runtime_available: bool,
    pub drive_read_mbps: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareConfig {
    pub override_enabled: bool,
    pub custom_vram_mb: Option<u64>,
    pub custom_ram_mb: Option<u64>,
    pub backend: String, // "auto" | "cuda" | "cpu"
    pub gpu_layers_mode: String, // "auto" | "manual"
    pub gpu_layers_manual: i32,
    pub cpu_threads: i32, // 0 = auto
    pub ctx_size: u32,
    pub flash_attn: String, // "auto" | "on" | "off"
    pub kv_cache_type: String, // "f16" | "q8_0" | "q4_0"
    pub no_mmap: bool,
    pub sd_offload_to_cpu: bool,
    pub sd_flash_attn: bool,
    pub clear_cache_on_exit: bool,
}

impl Default for HardwareConfig {
    fn default() -> Self {
        Self {
            override_enabled: false,
            custom_vram_mb: None,
            custom_ram_mb: None,
            backend: "auto".to_string(),
            gpu_layers_mode: "auto".to_string(),
            gpu_layers_manual: 999,
            cpu_threads: 0,
            ctx_size: 4096,
            flash_attn: "auto".to_string(),
            kv_cache_type: "q8_0".to_string(),
            no_mmap: false,
            sd_offload_to_cpu: true,
            sd_flash_attn: true,
            clear_cache_on_exit: true,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct EffectiveHardware {
    pub vram_total_mb: u64,
    pub vram_free_mb: u64,
    pub ram_total_mb: u64,
    pub ram_available_mb: u64,
    pub cpu_threads: usize,
    pub active_backend: String, // "cuda" | "cpu"
    pub is_overridden: bool,
    pub gpu_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HardwareSnapshot {
    pub detected: DetectedHardware,
    pub config: HardwareConfig,
    pub effective: EffectiveHardware,
}

pub fn probe_nvidia_gpus() -> Vec<GpuInfo> {
    let mut cmd = Command::new("nvidia-smi");
    cmd.args([
        "--query-gpu=name,memory.total,memory.used,memory.free,utilization.gpu,temperature.gpu,driver_version",
        "--format=csv,noheader,nounits",
    ]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let Ok(out) = cmd.output() else {
        return Vec::new();
    };
    if !out.status.success() {
        return Vec::new();
    }

    let stdout = String::from_utf8_lossy(&out.stdout);
    let mut gpus = Vec::new();
    for line in stdout.lines() {
        let parts: Vec<&str> = line.split(',').map(|s| s.trim()).collect();
        if parts.len() < 7 {
            continue;
        }
        let total = parts[1].parse::<u64>().unwrap_or(0);
        let used = parts[2].parse::<u64>().unwrap_or(0);
        let free = parts[3].parse::<u64>().unwrap_or(total.saturating_sub(used));
        let util = parts[4].parse::<u32>().unwrap_or(0);
        let temp = parts[5].parse::<u32>().ok();
        gpus.push(GpuInfo {
            name: parts[0].to_string(),
            vendor: "NVIDIA".to_string(),
            vram_total_mb: total,
            vram_used_mb: used,
            vram_free_mb: free,
            utilization_pct: util,
            temperature_c: temp,
            driver_version: parts[6].to_string(),
        });
    }
    gpus
}

pub fn detect_hardware(paths: &PortablePaths, drive_read_mbps: Option<f64>) -> DetectedHardware {
    let sys = System::new_with_specifics(
        RefreshKind::nothing()
            .with_memory(MemoryRefreshKind::everything())
            .with_cpu(CpuRefreshKind::nothing().with_frequency()),
    );

    let cpu_brand = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Unknown CPU".to_string());

    let cpu_physical_cores = sys.physical_core_count().unwrap_or(4);
    let cpu_logical_cores = sys.cpus().len().max(1);
    let ram_total_mb = sys.total_memory() / (1024 * 1024);
    let ram_available_mb = sys.available_memory() / (1024 * 1024);
    let ram_used_mb = sys.used_memory() / (1024 * 1024);

    let gpus = probe_nvidia_gpus();

    let cuda_runtime_available = paths
        .runtimes_dir
        .join("llama-cuda")
        .join("llama-server.exe")
        .is_file();
    let cpu_runtime_available = paths
        .runtimes_dir
        .join("llama-cpu")
        .join("llama-server.exe")
        .is_file();
    let sd_runtime_available = paths
        .runtimes_dir
        .join("sd-cuda")
        .join("sd-server.exe")
        .is_file();

    DetectedHardware {
        cpu_brand,
        cpu_physical_cores,
        cpu_logical_cores,
        ram_total_mb,
        ram_available_mb,
        ram_used_mb,
        gpus,
        cuda_runtime_available,
        cpu_runtime_available,
        sd_runtime_available,
        drive_read_mbps,
    }
}

pub fn resolve_effective_hardware(
    detected: &DetectedHardware,
    config: &HardwareConfig,
) -> EffectiveHardware {
    let primary_gpu = detected.gpus.first();
    let detected_vram_total = primary_gpu.map(|g| g.vram_total_mb).unwrap_or(0);
    let detected_vram_free = primary_gpu.map(|g| g.vram_free_mb).unwrap_or(0);

    let requested_backend = config.backend.as_str();
    let active_backend = match requested_backend {
        "cpu" => "cpu".to_string(),
        "cuda" if detected.cuda_runtime_available && !detected.gpus.is_empty() => "cuda".to_string(),
        "cuda" if config.override_enabled && config.custom_vram_mb.unwrap_or(0) > 0 && detected.cuda_runtime_available => {
            "cuda".to_string()
        }
        "cuda" => "cpu".to_string(),
        _ => {
            if !detected.gpus.is_empty()
                && detected.cuda_runtime_available
                && !(config.override_enabled && config.custom_vram_mb == Some(0))
            {
                "cuda".to_string()
            } else {
                "cpu".to_string()
            }
        }
    };

    let (vram_total_mb, vram_free_mb) = if active_backend == "cpu" {
        (0, 0)
    } else if config.override_enabled {
        if let Some(custom) = config.custom_vram_mb {
            // Preserve ~350MB display overhead ratio when simulating custom VRAM
            let simulated_free = custom.saturating_sub((custom / 20).min(450));
            (custom, simulated_free)
        } else {
            (detected_vram_total, detected_vram_free)
        }
    } else {
        (detected_vram_total, detected_vram_free)
    };

    let (ram_total_mb, ram_available_mb) = if config.override_enabled {
        if let Some(custom_ram) = config.custom_ram_mb {
            (custom_ram, (custom_ram * 80) / 100)
        } else {
            (detected.ram_total_mb, detected.ram_available_mb)
        }
    } else {
        (detected.ram_total_mb, detected.ram_available_mb)
    };

    let cpu_threads = if config.cpu_threads > 0 {
        config.cpu_threads as usize
    } else {
        detected.cpu_physical_cores.max(2)
    };

    let is_overridden = config.override_enabled
        || config.backend != "auto"
        || config.gpu_layers_mode == "manual";

    EffectiveHardware {
        vram_total_mb,
        vram_free_mb,
        ram_total_mb,
        ram_available_mb,
        cpu_threads,
        active_backend,
        is_overridden,
        gpu_name: primary_gpu.map(|g| g.name.clone()),
    }
}

pub fn benchmark_portable_drive(paths: &PortablePaths) -> Result<f64, String> {
    let bench_file = paths.temp_dir.join("pare_bench_tmp.bin");
    let size_bytes: usize = 32 * 1024 * 1024; // 32 MiB sequential read test
    let pattern = vec![0x5Au8; 1024 * 1024];

    {
        let mut f = File::create(&bench_file).map_err(|e| format!("Bench write failed: {e}"))?;
        for _ in 0..32 {
            f.write_all(&pattern).map_err(|e| format!("Bench write failed: {e}"))?;
        }
        f.sync_all().map_err(|e| format!("Bench sync failed: {e}"))?;
    }

    let start = Instant::now();
    {
        let mut f = File::open(&bench_file).map_err(|e| format!("Bench read failed: {e}"))?;
        let mut buf = vec![0u8; 1024 * 1024];
        let mut total = 0usize;
        loop {
            let n = f.read(&mut buf).map_err(|e| format!("Bench read failed: {e}"))?;
            if n == 0 {
                break;
            }
            total += n;
        }
        if total < size_bytes {
            return Err("Incomplete benchmark read".to_string());
        }
    }
    let elapsed = start.elapsed().as_secs_f64().max(0.001);
    let _ = fs::remove_file(&bench_file);

    let mbps = (size_bytes as f64 / (1024.0 * 1024.0)) / elapsed;
    Ok((mbps * 10.0).round() / 10.0)
}
