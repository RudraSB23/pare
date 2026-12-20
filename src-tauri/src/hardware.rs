use crate::portable::PortablePaths;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::process::Command;
use std::sync::OnceLock;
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
    pub vulkan_runtime_available: bool,
    pub cpu_runtime_available: bool,
    pub sd_runtime_available: bool,
    pub sd_cuda_runtime_available: bool,
    pub sd_vulkan_runtime_available: bool,
    pub drive_read_mbps: Option<f64>,
}

fn default_auto() -> String {
    "auto".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareConfig {
    pub override_enabled: bool,
    pub custom_vram_mb: Option<u64>,
    pub custom_ram_mb: Option<u64>,
    pub backend: String, // "auto" | "cuda" | "vulkan" | "cpu"
    #[serde(default = "default_auto")]
    pub sd_backend: String, // "auto" | "cuda" | "vulkan"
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
            sd_backend: "auto".to_string(),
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
    pub active_backend: String, // "cuda" | "vulkan" | "cpu"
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

fn infer_gpu_vendor(name: &str) -> &'static str {
    let lower = name.to_lowercase();
    if lower.contains("nvidia") || lower.contains("geforce") || lower.contains("quadro") || lower.contains("rtx") || lower.contains("gtx") {
        "NVIDIA"
    } else if lower.contains("amd") || lower.contains("radeon") || lower.contains("ati ") {
        "AMD"
    } else if lower.contains("intel") || lower.contains("iris") || lower.contains("uhd") || lower.contains("arc") {
        "Intel"
    } else if lower.contains("qualcomm") || lower.contains("adreno") {
        "Qualcomm"
    } else {
        "GPU"
    }
}

fn gpu_priority_score(gpu: &GpuInfo) -> (u8, u64) {
    let lower = gpu.name.to_lowercase();
    let tier = if gpu.vendor.eq_ignore_ascii_case("NVIDIA") {
        3
    } else if (gpu.vendor.eq_ignore_ascii_case("AMD")
        && (lower.contains("rx ")
            || lower.contains("radeon pro")
            || lower.contains(" w")
            || lower.contains("xt")))
        || (gpu.vendor.eq_ignore_ascii_case("Intel") && lower.contains("arc"))
    {
        2
    } else {
        1
    };
    (tier, gpu.vram_total_mb)
}

pub fn parse_registry_gpu_output(stdout: &str) -> Vec<GpuInfo> {
    let virtual_hints = [
        "microsoft basic",
        "parsec",
        "vmware",
        "virtualbox",
        "citrix",
        "remote desktop",
        "indirect display",
        "rdp",
    ];
    let mut gpus = Vec::new();
    for line in stdout.lines() {
        let parts: Vec<&str> = line.split('|').map(|s| s.trim()).collect();
        if parts.len() < 2 {
            continue;
        }
        let name = parts[0];
        if name.is_empty() {
            continue;
        }
        let lower = name.to_lowercase();
        if virtual_hints.iter().any(|h| lower.contains(h)) {
            continue;
        }
        let vram_mb = parts[1].parse::<u64>().unwrap_or(0);
        if vram_mb < 256 {
            continue;
        }
        let driver_version = parts.get(2).copied().unwrap_or("").to_string();
        let vendor = infer_gpu_vendor(name).to_string();
        let vram_free_mb = vram_mb.saturating_sub((vram_mb / 12).min(384));
        gpus.push(GpuInfo {
            name: name.to_string(),
            vendor,
            vram_total_mb: vram_mb,
            vram_used_mb: 0,
            vram_free_mb,
            utilization_pct: 0,
            temperature_c: None,
            driver_version,
        });
    }
    gpus
}

fn probe_non_nvidia_gpus_cached() -> Vec<GpuInfo> {
    static CACHE: OnceLock<Vec<GpuInfo>> = OnceLock::new();
    CACHE
        .get_or_init(|| {
            #[cfg(windows)]
            {
                let script = r#"Get-ItemProperty -Path "HKLM:\SYSTEM\ControlSet001\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*" -ErrorAction SilentlyContinue | ForEach-Object { $n = $_.DriverDesc; if ($n) { $q = $_."HardwareInformation.qwMemorySize"; $m = if ($q) { [uint64]$q } elseif ($_."HardwareInformation.MemorySize" -is [byte[]]) { [BitConverter]::ToUInt32($_."HardwareInformation.MemorySize", 0) } elseif ($_."HardwareInformation.MemorySize") { [uint64]$_."HardwareInformation.MemorySize" } else { 0 }; Write-Output ("$n|" + [math]::Floor($m / 1MB) + "|" + $_.DriverVersion) } }"#;
                let mut cmd = Command::new("powershell");
                cmd.args(["-NoProfile", "-Command", script]);
                cmd.creation_flags(CREATE_NO_WINDOW);
                let Ok(out) = cmd.output() else {
                    return Vec::new();
                };
                if !out.status.success() {
                    return Vec::new();
                }
                let stdout = String::from_utf8_lossy(&out.stdout);
                return parse_registry_gpu_output(&stdout);
            }
            #[cfg(not(windows))]
            {
                Vec::new()
            }
        })
        .clone()
}

pub fn probe_all_gpus() -> Vec<GpuInfo> {
    let mut gpus = probe_nvidia_gpus();
    let reg_gpus = probe_non_nvidia_gpus_cached();
    for g in reg_gpus {
        let dup = gpus
            .iter()
            .any(|existing| existing.name.eq_ignore_ascii_case(&g.name));
        if dup {
            continue;
        }
        if g.vendor.eq_ignore_ascii_case("NVIDIA")
            && gpus.iter().any(|existing| existing.vendor.eq_ignore_ascii_case("NVIDIA"))
        {
            continue;
        }
        gpus.push(g);
    }
    gpus.sort_by(|a, b| gpu_priority_score(b).cmp(&gpu_priority_score(a)));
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

    let gpus = probe_all_gpus();

    let cuda_runtime_available = paths
        .runtimes_dir
        .join("llama-cuda")
        .join("llama-server.exe")
        .is_file();
    let vulkan_runtime_available = paths
        .runtimes_dir
        .join("llama-vulkan")
        .join("llama-server.exe")
        .is_file();
    let cpu_runtime_available = paths
        .runtimes_dir
        .join("llama-cpu")
        .join("llama-server.exe")
        .is_file();
    let sd_cuda_runtime_available = paths
        .runtimes_dir
        .join("sd-cuda")
        .join("sd-server.exe")
        .is_file();
    let sd_vulkan_runtime_available = paths
        .runtimes_dir
        .join("sd-vulkan")
        .join("sd-server.exe")
        .is_file();
    let sd_runtime_available = sd_cuda_runtime_available || sd_vulkan_runtime_available;

    DetectedHardware {
        cpu_brand,
        cpu_physical_cores,
        cpu_logical_cores,
        ram_total_mb,
        ram_available_mb,
        ram_used_mb,
        gpus,
        cuda_runtime_available,
        vulkan_runtime_available,
        cpu_runtime_available,
        sd_runtime_available,
        sd_cuda_runtime_available,
        sd_vulkan_runtime_available,
        drive_read_mbps,
    }
}

pub fn resolve_effective_hardware(
    detected: &DetectedHardware,
    config: &HardwareConfig,
) -> EffectiveHardware {
    let has_nvidia = detected
        .gpus
        .iter()
        .any(|g| g.vendor.eq_ignore_ascii_case("NVIDIA"));
    let has_any_gpu = !detected.gpus.is_empty();
    let override_has_vram = config.override_enabled && config.custom_vram_mb.unwrap_or(0) > 0;

    let requested_backend = config.backend.as_str();
    let active_backend = match requested_backend {
        "cpu" => "cpu".to_string(),
        "cuda" => {
            if detected.cuda_runtime_available && (has_nvidia || override_has_vram) {
                "cuda".to_string()
            } else if detected.vulkan_runtime_available && has_any_gpu {
                "vulkan".to_string()
            } else {
                "cpu".to_string()
            }
        }
        "vulkan" => {
            if detected.vulkan_runtime_available && (has_any_gpu || override_has_vram) {
                "vulkan".to_string()
            } else {
                "cpu".to_string()
            }
        }
        _ => {
            if config.override_enabled && config.custom_vram_mb == Some(0) {
                "cpu".to_string()
            } else if has_nvidia && detected.cuda_runtime_available {
                "cuda".to_string()
            } else if has_any_gpu && detected.vulkan_runtime_available {
                "vulkan".to_string()
            } else if override_has_vram && detected.cuda_runtime_available {
                "cuda".to_string()
            } else if override_has_vram && detected.vulkan_runtime_available {
                "vulkan".to_string()
            } else {
                "cpu".to_string()
            }
        }
    };

    let primary_gpu = if active_backend == "cuda" {
        detected
            .gpus
            .iter()
            .find(|g| g.vendor.eq_ignore_ascii_case("NVIDIA"))
            .or_else(|| detected.gpus.first())
    } else {
        detected.gpus.first()
    };
    let detected_vram_total = primary_gpu.map(|g| g.vram_total_mb).unwrap_or(0);
    let detected_vram_free = primary_gpu.map(|g| g.vram_free_mb).unwrap_or(0);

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
        || config.sd_backend != "auto"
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
    let _ = fs::create_dir_all(&paths.temp_dir);
    let pass_mb: usize = 16;
    let size_bytes: usize = pass_mb * 1024 * 1024; // 16 MiB per pass x 3 passes
    let pattern = vec![0x5Au8; 1024 * 1024];

    {
        let mut f = File::create(&bench_file).map_err(|e| format!("Bench write failed: {e}"))?;
        for _ in 0..pass_mb {
            f.write_all(&pattern).map_err(|e| format!("Bench write failed: {e}"))?;
        }
        f.sync_all().map_err(|e| format!("Bench sync failed: {e}"))?;
    }

    let mut pass_speeds = Vec::with_capacity(3);
    let mut buf = vec![0u8; 1024 * 1024];
    for _ in 0..3 {
        let start = Instant::now();
        let mut f = File::open(&bench_file).map_err(|e| format!("Bench read failed: {e}"))?;
        let mut total = 0usize;
        loop {
            let n = f.read(&mut buf).map_err(|e| format!("Bench read failed: {e}"))?;
            if n == 0 {
                break;
            }
            total += n;
        }
        if total < size_bytes {
            let _ = fs::remove_file(&bench_file);
            return Err("Incomplete benchmark read".to_string());
        }
        let elapsed = start.elapsed().as_secs_f64().max(0.001);
        pass_speeds.push((size_bytes as f64 / (1024.0 * 1024.0)) / elapsed);
    }
    let _ = fs::remove_file(&bench_file);

    let avg = pass_speeds.iter().sum::<f64>() / pass_speeds.len() as f64;
    Ok((avg * 10.0).round() / 10.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mock_gpu(name: &str, vendor: &str, vram_mb: u64) -> GpuInfo {
        GpuInfo {
            name: name.to_string(),
            vendor: vendor.to_string(),
            vram_total_mb: vram_mb,
            vram_used_mb: 0,
            vram_free_mb: vram_mb.saturating_sub(300),
            utilization_pct: 0,
            temperature_c: None,
            driver_version: "1.0".to_string(),
        }
    }

    #[test]
    fn parses_windows_registry_gpus_and_filters_virtual_adapters() {
        let raw = "\
Microsoft Basic Display Adapter|0|10.0.1
Parsec Virtual Display Adapter|1024|0.1
Intel(R) UHD Graphics|2047|32.0.101.7088
AMD Radeon RX 7600|8176|31.0.24002
NVIDIA GeForce RTX 4050 Laptop GPU|6141|32.0.16.1771
";
        let gpus = parse_registry_gpu_output(raw);
        assert_eq!(gpus.len(), 3);
        assert_eq!(gpus[0].vendor, "Intel");
        assert_eq!(gpus[0].vram_total_mb, 2047);
        assert_eq!(gpus[1].vendor, "AMD");
        assert_eq!(gpus[1].vram_total_mb, 8176);
        assert_eq!(gpus[2].vendor, "NVIDIA");
    }

    #[test]
    fn resolves_three_tier_backend_priority() {
        let cfg = HardwareConfig::default();

        // NVIDIA with both CUDA + Vulkan -> prefers CUDA
        let nvidia_both = DetectedHardware {
            cpu_brand: "Test CPU".to_string(),
            cpu_physical_cores: 8,
            cpu_logical_cores: 16,
            ram_total_mb: 16384,
            ram_available_mb: 12000,
            ram_used_mb: 4384,
            gpus: vec![mock_gpu("NVIDIA GeForce RTX 4050", "NVIDIA", 6144)],
            cuda_runtime_available: true,
            vulkan_runtime_available: true,
            cpu_runtime_available: true,
            sd_runtime_available: true,
            sd_cuda_runtime_available: true,
            sd_vulkan_runtime_available: true,
            drive_read_mbps: None,
        };
        assert_eq!(resolve_effective_hardware(&nvidia_both, &cfg).active_backend, "cuda");

        // NVIDIA with Vulkan only -> uses Vulkan
        let mut nvidia_vk = nvidia_both.clone();
        nvidia_vk.cuda_runtime_available = false;
        assert_eq!(resolve_effective_hardware(&nvidia_vk, &cfg).active_backend, "vulkan");

        // AMD GPU with Vulkan + CUDA installed -> uses Vulkan
        let mut amd = nvidia_both.clone();
        amd.gpus = vec![mock_gpu("AMD Radeon RX 7600", "AMD", 8192)];
        assert_eq!(resolve_effective_hardware(&amd, &cfg).active_backend, "vulkan");

        // No GPU and no override -> CPU
        let mut no_gpu = nvidia_both;
        no_gpu.gpus.clear();
        assert_eq!(resolve_effective_hardware(&no_gpu, &cfg).active_backend, "cpu");
    }

    #[test]
    fn benchmarks_three_pass_average_and_cleans_up() {
        let temp_root = std::env::temp_dir().join(format!("pare_bench_{}", uuid::Uuid::new_v4()));
        let paths = PortablePaths::from_root(temp_root.clone());
        paths.ensure_dirs().expect("dirs");
        let mbps = benchmark_portable_drive(&paths).expect("bench");
        assert!(mbps > 0.0);
        assert!(!paths.temp_dir.join("pare_bench_tmp.bin").exists());
        let _ = fs::remove_dir_all(&temp_root);
    }
}
