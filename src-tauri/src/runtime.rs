use crate::fit_engine::assess_llm_fit;
use crate::hardware::{EffectiveHardware, HardwareConfig};
use crate::job_object::JobGuard;
use crate::models::LocalModel;
use crate::portable::PortablePaths;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::io::{BufRead, BufReader};
use std::net::TcpListener;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::{Duration, Instant};
use tokio::sync::Mutex;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum EngineKind {
    None,
    Llama,
    StableDiffusion,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum EnginePhase {
    Idle,
    Loading,
    Ready,
}

fn default_lora_scale() -> f32 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActiveLoraConfig {
    pub path: String,
    #[serde(default = "default_lora_scale")]
    pub scale: f32,
}

#[derive(Debug, Clone, Serialize)]
pub struct RuntimeStatus {
    pub running: bool,
    pub ready: bool,
    pub phase: EnginePhase,
    pub engine: EngineKind,
    pub backend_used: String,
    pub port: Option<u16>,
    pub model_name: Option<String>,
    pub model_path: Option<String>,
    pub is_vision: bool,
    pub ngl_used: Option<u32>,
    pub ctx_size: Option<u32>,
    pub api_base_url: Option<String>,
    pub active_loras: Vec<String>,
}

impl Default for RuntimeStatus {
    fn default() -> Self {
        Self {
            running: false,
            ready: false,
            phase: EnginePhase::Idle,
            engine: EngineKind::None,
            backend_used: "none".to_string(),
            port: None,
            model_name: None,
            model_path: None,
            is_vision: false,
            ngl_used: None,
            ctx_size: None,
            api_base_url: None,
            active_loras: Vec::new(),
        }
    }
}

pub fn build_lora_cli_args(loras: &[ActiveLoraConfig]) -> Vec<String> {
    let valid: Vec<&ActiveLoraConfig> = loras
        .iter()
        .filter(|l| !l.path.trim().is_empty())
        .collect();
    if valid.is_empty() {
        return Vec::new();
    }
    let all_unit_scale = valid.iter().all(|l| (l.scale - 1.0).abs() < 0.01);
    if all_unit_scale {
        let joined = valid
            .iter()
            .map(|l| l.path.as_str())
            .collect::<Vec<_>>()
            .join(",");
        vec!["--lora".to_string(), joined]
    } else {
        let joined = valid
            .iter()
            .map(|l| format!("{}:{:.2}", l.path, l.scale.clamp(0.05, 2.0)))
            .collect::<Vec<_>>()
            .join(",");
        vec!["--lora-scaled".to_string(), joined]
    }
}

struct ActiveProcess {
    child: Child,
    status: RuntimeStatus,
}

pub struct RuntimeManager {
    active: Mutex<Option<ActiveProcess>>,
    logs: Arc<StdMutex<VecDeque<String>>>,
    _job_guard: Option<JobGuard>,
}

impl RuntimeManager {
    pub fn new() -> Self {
        Self {
            active: Mutex::new(None),
            logs: Arc::new(StdMutex::new(VecDeque::with_capacity(600))),
            _job_guard: JobGuard::new(),
        }
    }

    fn push_log(logs: &Arc<StdMutex<VecDeque<String>>>, line: String) {
        if let Ok(mut guard) = logs.lock() {
            if guard.len() >= 500 {
                guard.pop_front();
            }
            guard.push_back(line);
        }
    }

    pub fn get_logs(&self) -> Vec<String> {
        self.logs
            .lock()
            .map(|g| g.iter().cloned().collect())
            .unwrap_or_default()
    }

    pub async fn status(&self) -> RuntimeStatus {
        let mut guard = self.active.lock().await;
        if let Some(ref mut proc) = *guard {
            match proc.child.try_wait() {
                Ok(Some(code)) => {
                    Self::push_log(
                        &self.logs,
                        format!("[PARE] Engine exited unexpectedly with status {code}"),
                    );
                    *guard = None;
                    return RuntimeStatus::default();
                }
                Ok(None) => return proc.status.clone(),
                Err(_) => {
                    *guard = None;
                    return RuntimeStatus::default();
                }
            }
        }
        RuntimeStatus::default()
    }

    pub async fn stop_all(&self) {
        let mut guard = self.active.lock().await;
        if let Some(mut proc) = guard.take() {
            Self::push_log(&self.logs, "[PARE] Stopping active inference engine...".to_string());
            let _ = proc.child.kill();
            let _ = proc.child.wait();
            Self::push_log(&self.logs, "[PARE] Engine stopped cleanly.".to_string());
        }
    }

    fn allocate_port() -> Result<u16, String> {
        let listener = TcpListener::bind("127.0.0.1:0")
            .map_err(|e| format!("Failed binding loopback port: {e}"))?;
        let port = listener
            .local_addr()
            .map_err(|e| format!("Failed reading port: {e}"))?
            .port();
        Ok(port)
    }

    fn attach_log_pipes(&self, child: &mut Child, tag: &'static str) {
        if let Some(stdout) = child.stdout.take() {
            let logs = self.logs.clone();
            std::thread::spawn(move || {
                let reader = BufReader::new(stdout);
                for line in reader.lines().map_while(Result::ok) {
                    Self::push_log(&logs, format!("[{tag}] {line}"));
                }
            });
        }
        if let Some(stderr) = child.stderr.take() {
            let logs = self.logs.clone();
            std::thread::spawn(move || {
                let reader = BufReader::new(stderr);
                for line in reader.lines().map_while(Result::ok) {
                    Self::push_log(&logs, format!("[{tag}] {line}"));
                }
            });
        }
    }

    pub async fn start_llm(
        &self,
        paths: &PortablePaths,
        model: &LocalModel,
        effective: &EffectiveHardware,
        config: &HardwareConfig,
        loras: &[ActiveLoraConfig],
    ) -> Result<RuntimeStatus, String> {
        self.stop_all().await;

        let use_cuda = effective.active_backend == "cuda"
            && paths
                .runtimes_dir
                .join("llama-cuda")
                .join("llama-server.exe")
                .is_file();
        let engine_dir = if use_cuda {
            paths.runtimes_dir.join("llama-cuda")
        } else {
            paths.runtimes_dir.join("llama-cpu")
        };
        let exe_path = engine_dir.join("llama-server.exe");
        if !exe_path.is_file() {
            return Err(format!("llama-server.exe not found at {}", exe_path.display()));
        }

        let port = Self::allocate_port()?;
        let layers = model.gguf.as_ref().and_then(|g| g.block_count).unwrap_or(32);
        let fit = assess_llm_fit(
            model.size_bytes,
            model.mmproj_size_bytes,
            layers,
            config.ctx_size,
            &config.kv_cache_type,
            effective,
            config,
        );

        let ngl = if !use_cuda {
            0
        } else if config.gpu_layers_mode == "manual" {
            config.gpu_layers_manual.max(0) as u32
        } else {
            fit.recommended_ngl
        };

        let mut cmd = Command::new(&exe_path);
        cmd.current_dir(&engine_dir);
        cmd.env("TEMP", &paths.temp_dir);
        cmd.env("TMP", &paths.temp_dir);
        cmd.env("CUDA_CACHE_PATH", &paths.cuda_cache_dir);

        cmd.args([
            "-m",
            &model.path,
            "--host",
            "127.0.0.1",
            "--port",
            &port.to_string(),
            "-ngl",
            &ngl.to_string(),
            "-c",
            &config.ctx_size.to_string(),
            "-t",
            &effective.cpu_threads.to_string(),
            "-fa",
            &config.flash_attn,
            "-ctk",
            &config.kv_cache_type,
            "-ctv",
            &config.kv_cache_type,
        ]);

        if let Some(ref mmproj) = model.mmproj_path {
            cmd.args(["--mmproj", mmproj]);
        }
        if config.no_mmap {
            cmd.arg("--no-mmap");
        }

        let canon_models = std::fs::canonicalize(&paths.models_dir)
            .unwrap_or_else(|_| paths.models_dir.clone());
        let verified_loras: Vec<ActiveLoraConfig> = loras
            .iter()
            .filter_map(|l| {
                let p = PathBuf::from(&l.path);
                let canon = std::fs::canonicalize(&p).ok()?;
                if canon.is_file() && canon.starts_with(&canon_models) {
                    Some(ActiveLoraConfig {
                        path: canon.to_string_lossy().to_string(),
                        scale: l.scale,
                    })
                } else {
                    None
                }
            })
            .collect();
        let lora_names: Vec<String> = verified_loras
            .iter()
            .filter_map(|l| {
                PathBuf::from(&l.path)
                    .file_name()
                    .and_then(|s| s.to_str())
                    .map(|s| s.to_string())
            })
            .collect();
        let lora_args = build_lora_cli_args(&verified_loras);
        if !lora_args.is_empty() {
            cmd.args(&lora_args);
        }

        cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);

        Self::push_log(
            &self.logs,
            format!(
                "[PARE] Launching llama-server ({}) on 127.0.0.1:{} | model={} | ngl={} | ctx={}{}",
                if use_cuda { "CUDA" } else { "CPU" },
                port,
                model.filename,
                ngl,
                config.ctx_size,
                if lora_names.is_empty() {
                    String::new()
                } else {
                    format!(" | loras={}", lora_names.join(","))
                }
            ),
        );

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed spawning llama-server: {e}"))?;
        if let Some(ref guard) = self._job_guard {
            guard.assign_child(&child);
        }
        self.attach_log_pipes(&mut child, "llama-server");

        let mut status = RuntimeStatus {
            running: true,
            ready: false,
            phase: EnginePhase::Loading,
            engine: EngineKind::Llama,
            backend_used: if use_cuda { "CUDA".to_string() } else { "CPU".to_string() },
            port: Some(port),
            model_name: Some(model.name.clone()),
            model_path: Some(model.path.clone()),
            is_vision: model.mmproj_path.is_some(),
            ngl_used: Some(ngl),
            ctx_size: Some(config.ctx_size),
            api_base_url: Some(format!("http://127.0.0.1:{port}/v1")),
            active_loras: lora_names,
        };

        {
            let mut active = self.active.lock().await;
            *active = Some(ActiveProcess {
                child,
                status: status.clone(),
            });
        }

        // Wait until /health returns 200 OK (model loaded into VRAM/RAM) or child dies
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(2))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        let health_url = format!("http://127.0.0.1:{port}/health");
        let deadline = Instant::now() + Duration::from_secs(300);

        loop {
            if Instant::now() > deadline {
                self.stop_all().await;
                return Err("Timed out waiting for llama-server to load model".to_string());
            }
            {
                let mut guard = self.active.lock().await;
                if let Some(ref mut proc) = *guard {
                    if let Ok(Some(code)) = proc.child.try_wait() {
                        *guard = None;
                        let tail = self
                            .get_logs()
                            .into_iter()
                            .rev()
                            .take(6)
                            .collect::<Vec<_>>()
                            .into_iter()
                            .rev()
                            .collect::<Vec<_>>()
                            .join("\n");
                        return Err(format!(
                            "llama-server exited early (code {code}). Recent logs:\n{tail}"
                        ));
                    }
                } else {
                    return Err("llama-server stopped unexpectedly".to_string());
                }
            }

            if let Ok(resp) = client.get(&health_url).send().await {
                if resp.status().is_success() {
                    status.ready = true;
                    status.phase = EnginePhase::Ready;
                    let mut guard = self.active.lock().await;
                    if let Some(ref mut proc) = *guard {
                        proc.status.ready = true;
                        proc.status.phase = EnginePhase::Ready;
                    }
                    Self::push_log(&self.logs, format!("[PARE] llama-server ready on :{port}"));
                    return Ok(status);
                }
            }
            tokio::time::sleep(Duration::from_millis(300)).await;
        }
    }

    pub async fn start_sd(
        &self,
        paths: &PortablePaths,
        model: &LocalModel,
        effective: &EffectiveHardware,
        config: &HardwareConfig,
    ) -> Result<RuntimeStatus, String> {
        self.stop_all().await;

        let engine_dir = paths.runtimes_dir.join("sd-cuda");
        let exe_path = engine_dir.join("sd-server.exe");
        if !exe_path.is_file() {
            return Err(format!("sd-server.exe not found at {}", exe_path.display()));
        }

        let port = Self::allocate_port()?;
        let max_vram_gib = if effective.vram_total_mb > 1024 {
            ((effective.vram_total_mb as f64 / 1024.0) - 0.6).max(1.5)
        } else {
            2.0
        };

        let lora_dir = paths.models_dir.join("loras");
        let _ = std::fs::create_dir_all(&lora_dir);

        let mut cmd = Command::new(&exe_path);
        cmd.current_dir(&engine_dir);
        cmd.env("TEMP", &paths.temp_dir);
        cmd.env("TMP", &paths.temp_dir);
        cmd.env("CUDA_CACHE_PATH", &paths.cuda_cache_dir);

        cmd.args([
            "--listen-ip",
            "127.0.0.1",
            "--listen-port",
            &port.to_string(),
            "-m",
            &model.path,
            "--lora-model-dir",
            &lora_dir.to_string_lossy(),
            "-t",
            &effective.cpu_threads.to_string(),
            "--max-vram",
            &format!("{max_vram_gib:.1}"),
        ]);

        if config.sd_offload_to_cpu {
            cmd.arg("--offload-to-cpu");
        }
        if config.sd_flash_attn {
            cmd.arg("--fa");
        }
        if config.no_mmap {
            // Note: sd-server enables mmap via --mmap; omitting it avoids mmap on slow USB
        } else {
            cmd.arg("--mmap");
        }

        cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);

        Self::push_log(
            &self.logs,
            format!(
                "[PARE] Launching sd-server (CUDA) on 127.0.0.1:{} | model={} | max_vram={:.1} GiB",
                port, model.filename, max_vram_gib
            ),
        );

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed spawning sd-server: {e}"))?;
        if let Some(ref guard) = self._job_guard {
            guard.assign_child(&child);
        }
        self.attach_log_pipes(&mut child, "sd-server");

        let mut status = RuntimeStatus {
            running: true,
            ready: false,
            phase: EnginePhase::Loading,
            engine: EngineKind::StableDiffusion,
            backend_used: "CUDA".to_string(),
            port: Some(port),
            model_name: Some(model.name.clone()),
            model_path: Some(model.path.clone()),
            is_vision: false,
            ngl_used: None,
            ctx_size: None,
            api_base_url: Some(format!("http://127.0.0.1:{port}/v1")),
            active_loras: Vec::new(),
        };

        {
            let mut active = self.active.lock().await;
            *active = Some(ActiveProcess {
                child,
                status: status.clone(),
            });
        }

        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(2))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        let probe_url = format!("http://127.0.0.1:{port}/v1/models");
        let deadline = Instant::now() + Duration::from_secs(180);

        loop {
            if Instant::now() > deadline {
                self.stop_all().await;
                return Err("Timed out waiting for sd-server to listen".to_string());
            }
            {
                let mut guard = self.active.lock().await;
                if let Some(ref mut proc) = *guard {
                    if let Ok(Some(code)) = proc.child.try_wait() {
                        *guard = None;
                        let tail = self
                            .get_logs()
                            .into_iter()
                            .rev()
                            .take(6)
                            .collect::<Vec<_>>()
                            .into_iter()
                            .rev()
                            .collect::<Vec<_>>()
                            .join("\n");
                        return Err(format!(
                            "sd-server exited early (code {code}). Recent logs:\n{tail}"
                        ));
                    }
                } else {
                    return Err("sd-server stopped unexpectedly".to_string());
                }
            }

            if let Ok(resp) = client.get(&probe_url).send().await {
                if resp.status().is_success() || resp.status().as_u16() == 404 {
                    status.ready = true;
                    status.phase = EnginePhase::Ready;
                    let mut guard = self.active.lock().await;
                    if let Some(ref mut proc) = *guard {
                        proc.status.ready = true;
                        proc.status.phase = EnginePhase::Ready;
                    }
                    Self::push_log(&self.logs, format!("[PARE] sd-server ready on :{port}"));
                    return Ok(status);
                }
            }
            tokio::time::sleep(Duration::from_millis(300)).await;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_lora_and_lora_scaled_cli_flags() {
        let unit = vec![ActiveLoraConfig {
            path: "a.gguf".to_string(),
            scale: 1.0,
        }];
        assert_eq!(build_lora_cli_args(&unit), vec!["--lora", "a.gguf"]);

        let scaled = vec![
            ActiveLoraConfig {
                path: "a.gguf".to_string(),
                scale: 0.75,
            },
            ActiveLoraConfig {
                path: "b.gguf".to_string(),
                scale: 1.0,
            },
        ];
        assert_eq!(
            build_lora_cli_args(&scaled),
            vec!["--lora-scaled", "a.gguf:0.75,b.gguf:1.00"]
        );
    }
}
