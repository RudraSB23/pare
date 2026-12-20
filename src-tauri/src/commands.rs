use crate::chat::{
    stream_chat_completion, stream_incognito_chat_completion, ChatController, ChatGenParams,
    ChatStreamEvent, EphemeralTurn,
};
use crate::db::{ChatMessage, Conversation, Database, GeneratedImageRecord};
use crate::hardware::{
    benchmark_portable_drive, detect_hardware, resolve_effective_hardware, DetectedHardware,
    HardwareConfig, HardwareSnapshot,
};
use crate::hf::{
    build_dynamic_recommendations, download_model_with_optional_mmproj, list_hf_repo_files,
    search_hf_models, CatalogModel, DownloadEvent, DownloadManager, HfRepoFile, HfSearchResult,
};
use crate::image_gen::{attach_data_urls, generate_sd_image, ImageGenProgressEvent, ImageGenRequest};
use crate::models::{
    delete_local_lora_file, delete_local_model_files, import_files_streaming,
    pick_files_native_windows, scan_local_loras, scan_local_models, ImportProgressEvent,
    LocalLora, LocalModel, ModelKind,
};
use crate::portable::{get_isolation_status, wipe_ephemeral_caches, IsolationStatus, PortablePaths};
use crate::runtime::{ActiveLoraConfig, EngineKind, RuntimeManager, RuntimeStatus};
use crate::setup::{
    check_setup_status, delete_runtime_engine, run_full_setup, SetupManager, SetupOptions,
    SetupProgressEvent, SetupStatus,
};
use crate::updater::{
    check_for_updates, download_and_verify_update, spawn_portable_swap_and_restart, AppSettings,
    UpdateInfo, UpdateManager, UpdateProgressEvent,
};
use serde::Serialize;
use std::fs;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tauri::State;

pub struct AppState {
    pub paths: PortablePaths,
    pub db: Arc<Database>,
    pub runtime: RuntimeManager,
    pub downloads: DownloadManager,
    pub chat: ChatController,
    pub setup: SetupManager,
    pub updater: UpdateManager,
    pub drive_read_mbps: Arc<Mutex<Option<f64>>>,
    pub hw_cache: Arc<Mutex<Option<(Instant, DetectedHardware)>>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SafeEjectReport {
    pub engines_stopped: bool,
    pub bytes_freed: u64,
    pub zero_trace_verified: bool,
    pub portable_root: String,
}

fn current_hardware_snapshot_sync(
    paths: &PortablePaths,
    db: &Database,
    drive_read_mbps: &Mutex<Option<f64>>,
    hw_cache: &Mutex<Option<(Instant, DetectedHardware)>>,
    force_refresh: bool,
) -> HardwareSnapshot {
    let bench = *drive_read_mbps.lock().unwrap();
    let detected = {
        let cache_guard = hw_cache.lock().unwrap();
        let valid = if force_refresh {
            None
        } else {
            cache_guard
                .as_ref()
                .filter(|(ts, _)| ts.elapsed() < Duration::from_secs(2))
                .map(|(_, hw)| {
                    let mut clone = hw.clone();
                    clone.drive_read_mbps = bench;
                    clone
                })
        };

        if let Some(cached) = valid {
            cached
        } else {
            drop(cache_guard);
            let fresh = detect_hardware(paths, bench);
            *hw_cache.lock().unwrap() = Some((Instant::now(), fresh.clone()));
            fresh
        }
    };

    let config = db.load_hardware_config();
    let effective = resolve_effective_hardware(&detected, &config);
    HardwareSnapshot {
        detected,
        config,
        effective,
    }
}

async fn current_hardware_snapshot_async(
    state: &AppState,
    force_refresh: bool,
) -> Result<HardwareSnapshot, String> {
    let paths = state.paths.clone();
    let db = Arc::clone(&state.db);
    let drive_read_mbps = Arc::clone(&state.drive_read_mbps);
    let hw_cache = Arc::clone(&state.hw_cache);
    tokio::task::spawn_blocking(move || {
        current_hardware_snapshot_sync(&paths, &db, &drive_read_mbps, &hw_cache, force_refresh)
    })
    .await
    .map_err(|e| format!("Hardware task join error: {e}"))
}

#[tauri::command]
pub async fn get_isolation_status_cmd(state: State<'_, AppState>) -> Result<IsolationStatus, String> {
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || get_isolation_status(&paths, false))
        .await
        .map_err(|e| format!("Isolation check failed: {e}"))
}

#[tauri::command]
pub async fn get_hardware_snapshot_cmd(state: State<'_, AppState>) -> Result<HardwareSnapshot, String> {
    current_hardware_snapshot_async(&state, false).await
}

#[tauri::command]
pub async fn benchmark_drive_speed_cmd(state: State<'_, AppState>) -> Result<f64, String> {
    let paths = state.paths.clone();
    let drive_read_mbps = Arc::clone(&state.drive_read_mbps);
    tokio::task::spawn_blocking(move || {
        let mbps = benchmark_portable_drive(&paths)?;
        *drive_read_mbps.lock().unwrap() = Some(mbps);
        Ok(mbps)
    })
    .await
    .map_err(|e| format!("Benchmark task error: {e}"))?
}

#[tauri::command]
pub fn get_hardware_config_cmd(state: State<'_, AppState>) -> HardwareConfig {
    state.db.load_hardware_config()
}

#[tauri::command]
pub async fn save_hardware_config_cmd(
    state: State<'_, AppState>,
    config: HardwareConfig,
) -> Result<HardwareSnapshot, String> {
    let paths = state.paths.clone();
    let db = Arc::clone(&state.db);
    let drive_read_mbps = Arc::clone(&state.drive_read_mbps);
    let hw_cache = Arc::clone(&state.hw_cache);
    tokio::task::spawn_blocking(move || {
        db.save_hardware_config(&config)?;
        let mut app_settings = db.load_app_settings();
        if app_settings.clear_cache_on_exit != config.clear_cache_on_exit {
            app_settings.clear_cache_on_exit = config.clear_cache_on_exit;
            let _ = db.save_app_settings(&app_settings);
        }
        Ok(current_hardware_snapshot_sync(
            &paths,
            &db,
            &drive_read_mbps,
            &hw_cache,
            false,
        ))
    })
    .await
    .map_err(|e| format!("Save config join error: {e}"))?
}

#[tauri::command]
pub async fn list_local_models_cmd(state: State<'_, AppState>) -> Result<Vec<LocalModel>, String> {
    let snap = current_hardware_snapshot_async(&state, true).await?;
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || scan_local_models(&paths, &snap.effective, &snap.config))
        .await
        .map_err(|e| format!("Model scan join error: {e}"))
}

#[tauri::command]
pub async fn delete_local_model_cmd(
    state: State<'_, AppState>,
    model_path: String,
    delete_mmproj: bool,
    mmproj_path: Option<String>,
) -> Result<(), String> {
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || {
        delete_local_model_files(&paths, &model_path, delete_mmproj, mmproj_path.as_deref())
    })
    .await
    .map_err(|e| format!("Delete task error: {e}"))?
}

#[tauri::command]
pub async fn list_local_loras_cmd(state: State<'_, AppState>) -> Result<Vec<LocalLora>, String> {
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || scan_local_loras(&paths))
        .await
        .map_err(|e| format!("LoRA scan join error: {e}"))
}

#[tauri::command]
pub async fn delete_local_lora_cmd(
    state: State<'_, AppState>,
    lora_path: String,
) -> Result<(), String> {
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || delete_local_lora_file(&paths, &lora_path))
        .await
        .map_err(|e| format!("Delete LoRA task error: {e}"))?
}

#[tauri::command]
pub fn open_loras_folder_cmd(state: State<'_, AppState>) -> Result<(), String> {
    let dir = state.paths.models_dir.join("loras");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating loras folder: {e}"))?;
    #[cfg(windows)]
    {
        std::process::Command::new("explorer")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("Failed opening loras folder: {e}"))?;
    }
    #[cfg(not(windows))]
    {
        let _ = dir;
    }
    Ok(())
}

#[tauri::command]
pub async fn pick_and_import_files_cmd(
    state: State<'_, AppState>,
    target_kind: String,
    on_event: Channel<ImportProgressEvent>,
) -> Result<Vec<String>, String> {
    let kind_for_pick = target_kind.clone();
    let picked = tokio::task::spawn_blocking(move || pick_files_native_windows(&kind_for_pick))
        .await
        .map_err(|e| format!("File picker task error: {e}"))??;
    if picked.is_empty() {
        let _ = on_event.send(ImportProgressEvent::Cancelled);
        return Ok(Vec::new());
    }
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || {
        import_files_streaming(&paths, &picked, &target_kind, &on_event)
    })
    .await
    .map_err(|e| format!("Import task error: {e}"))?
}

#[tauri::command]
pub async fn get_hf_recommendations_cmd(
    state: State<'_, AppState>,
) -> Result<Vec<CatalogModel>, String> {
    let snap = current_hardware_snapshot_async(&state, false).await?;
    tokio::task::spawn_blocking(move || {
        build_dynamic_recommendations(&snap.effective, &snap.config)
    })
    .await
    .map_err(|e| format!("Recommendations join error: {e}"))
}

#[tauri::command]
pub async fn search_hf_models_cmd(
    state: State<'_, AppState>,
    query: String,
    filter_kind: String,
) -> Result<Vec<HfSearchResult>, String> {
    search_hf_models(state.downloads.client(), &query, &filter_kind).await
}

#[tauri::command]
pub async fn list_hf_repo_files_cmd(
    state: State<'_, AppState>,
    repo_id: String,
    is_image_repo: bool,
) -> Result<Vec<HfRepoFile>, String> {
    let snap = current_hardware_snapshot_async(&state, false).await?;
    list_hf_repo_files(
        state.downloads.client(),
        &repo_id,
        is_image_repo,
        &snap.effective,
        &snap.config,
    )
    .await
}

#[tauri::command]
pub async fn start_hf_download_cmd(
    state: State<'_, AppState>,
    download_id: String,
    repo_id: String,
    remote_path: String,
    category: String,
    mmproj_remote_path: Option<String>,
    on_event: Channel<DownloadEvent>,
) -> Result<String, String> {
    download_model_with_optional_mmproj(
        &state.downloads,
        &state.paths,
        download_id,
        repo_id,
        remote_path,
        category,
        mmproj_remote_path,
        on_event,
    )
    .await
}

#[tauri::command]
pub async fn cancel_hf_download_cmd(
    state: State<'_, AppState>,
    download_id: String,
) -> Result<bool, String> {
    Ok(state.downloads.cancel(&download_id).await)
}

#[tauri::command]
pub async fn get_runtime_status_cmd(state: State<'_, AppState>) -> Result<RuntimeStatus, String> {
    Ok(state.runtime.status().await)
}

#[tauri::command]
pub async fn start_llm_model_cmd(
    state: State<'_, AppState>,
    model_path: String,
    loras: Option<Vec<ActiveLoraConfig>>,
) -> Result<RuntimeStatus, String> {
    let snap = current_hardware_snapshot_async(&state, true).await?;
    let paths = state.paths.clone();
    let eff = snap.effective.clone();
    let cfg = snap.config.clone();
    let models = tokio::task::spawn_blocking(move || scan_local_models(&paths, &eff, &cfg))
        .await
        .map_err(|e| format!("Model scan join error: {e}"))?;
    let model = models
        .into_iter()
        .find(|m| m.path == model_path && m.kind != ModelKind::Image)
        .ok_or_else(|| "Selected LLM model not found on pendrive".to_string())?;
    let active_loras = loras.unwrap_or_default();
    state
        .runtime
        .start_llm(&state.paths, &model, &snap.effective, &snap.config, &active_loras)
        .await
}

#[tauri::command]
pub async fn start_sd_model_cmd(
    state: State<'_, AppState>,
    model_path: String,
) -> Result<RuntimeStatus, String> {
    let snap = current_hardware_snapshot_async(&state, true).await?;
    let paths = state.paths.clone();
    let eff = snap.effective.clone();
    let cfg = snap.config.clone();
    let models = tokio::task::spawn_blocking(move || scan_local_models(&paths, &eff, &cfg))
        .await
        .map_err(|e| format!("Model scan join error: {e}"))?;
    let model = models
        .into_iter()
        .find(|m| m.path == model_path && m.kind == ModelKind::Image)
        .ok_or_else(|| "Selected image model not found in .pare/models/image/".to_string())?;
    state
        .runtime
        .start_sd(&state.paths, &model, &snap.effective, &snap.config)
        .await
}

#[tauri::command]
pub async fn stop_runtime_cmd(state: State<'_, AppState>) -> Result<(), String> {
    state.chat.stop().await;
    state.runtime.stop_all().await;
    Ok(())
}

#[tauri::command]
pub fn get_runtime_logs_cmd(state: State<'_, AppState>) -> Vec<String> {
    state.runtime.get_logs()
}

#[tauri::command]
pub fn list_conversations_cmd(state: State<'_, AppState>) -> Result<Vec<Conversation>, String> {
    state.db.list_conversations()
}

#[tauri::command]
pub fn create_conversation_cmd(
    state: State<'_, AppState>,
    title: Option<String>,
    model_id: Option<String>,
    system_prompt: Option<String>,
) -> Result<Conversation, String> {
    state.db.create_conversation(title, model_id, system_prompt)
}

#[tauri::command]
pub fn delete_conversation_cmd(
    state: State<'_, AppState>,
    conversation_id: String,
) -> Result<(), String> {
    state.db.delete_conversation(&conversation_id)
}

#[tauri::command]
pub fn get_messages_cmd(
    state: State<'_, AppState>,
    conversation_id: String,
) -> Result<Vec<ChatMessage>, String> {
    state.db.get_messages(&conversation_id)
}

#[tauri::command]
pub async fn send_chat_message_cmd(
    state: State<'_, AppState>,
    conversation_id: String,
    user_text: String,
    images: Vec<String>,
    params: ChatGenParams,
    on_event: Channel<ChatStreamEvent>,
) -> Result<ChatMessage, String> {
    let status = state.runtime.status().await;
    if !status.running || status.engine != EngineKind::Llama {
        return Err("No LLM runtime is currently loaded. Select and start a model first.".to_string());
    }
    if !status.ready {
        return Err(
            "Model is still loading weights from the drive. Please wait until status shows READY."
                .to_string(),
        );
    }
    let port = status.port.ok_or_else(|| "Missing active server port".to_string())?;
    stream_chat_completion(
        &state.chat,
        &state.db,
        port,
        &conversation_id,
        &user_text,
        images,
        params,
        on_event,
    )
    .await
}

#[tauri::command]
pub async fn send_incognito_chat_message_cmd(
    state: State<'_, AppState>,
    history: Vec<EphemeralTurn>,
    params: ChatGenParams,
    on_event: Channel<ChatStreamEvent>,
) -> Result<ChatMessage, String> {
    let status = state.runtime.status().await;
    if !status.running || status.engine != EngineKind::Llama {
        return Err("No LLM runtime is currently loaded. Select and start a model first.".to_string());
    }
    if !status.ready {
        return Err(
            "Model is still loading weights from the drive. Please wait until status shows READY."
                .to_string(),
        );
    }
    let port = status.port.ok_or_else(|| "Missing active server port".to_string())?;
    stream_incognito_chat_completion(&state.chat, port, history, params, on_event).await
}

#[tauri::command]
pub async fn stop_generation_cmd(state: State<'_, AppState>) -> Result<(), String> {
    state.chat.stop().await;
    Ok(())
}

#[tauri::command]
pub async fn generate_image_cmd(
    state: State<'_, AppState>,
    request: ImageGenRequest,
    on_event: Channel<ImageGenProgressEvent>,
) -> Result<GeneratedImageRecord, String> {
    let status = state.runtime.status().await;
    if !status.running || status.engine != EngineKind::StableDiffusion {
        return Err("No Stable Diffusion runtime is active. Load an image model first.".to_string());
    }
    if !status.ready {
        return Err(
            "Stable Diffusion is still initializing. Please wait until status shows READY."
                .to_string(),
        );
    }
    let port = status.port.ok_or_else(|| "Missing sd-server port".to_string())?;
    let model_name = status
        .model_name
        .unwrap_or_else(|| "Stable Diffusion".to_string());

    let total_steps = request.steps.max(1);
    state.runtime.reset_sd_progress(total_steps);
    let _ = on_event.send(ImageGenProgressEvent::Progress {
        step: 0,
        total_steps,
        elapsed_secs: 0,
        eta_secs: None,
        secs_per_step: None,
        phase: "preparing".to_string(),
    });

    let progress_handle = state.runtime.sd_progress_handle();
    let poll_channel = on_event.clone();
    let started = Instant::now();
    let poller = tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_millis(250));
        loop {
            interval.tick().await;
            let snap = progress_handle
                .lock()
                .map(|g| g.clone())
                .unwrap_or_default();
            let elapsed_secs = started.elapsed().as_secs();
            let step = snap.step;
            let total = if snap.total_steps > 0 {
                snap.total_steps
            } else {
                total_steps
            };
            let eta_secs = if step > 0 && step < total {
                let remaining = (total - step) as f64;
                if let Some(sps) = snap.secs_per_step {
                    Some((remaining * sps).round().max(1.0) as u64)
                } else if elapsed_secs > 0 {
                    let avg = started.elapsed().as_secs_f64() / step as f64;
                    Some((remaining * avg).round().max(1.0) as u64)
                } else {
                    None
                }
            } else {
                None
            };
            let _ = poll_channel.send(ImageGenProgressEvent::Progress {
                step,
                total_steps: total,
                elapsed_secs,
                eta_secs,
                secs_per_step: snap.secs_per_step,
                phase: snap.phase,
            });
        }
    });

    let result = generate_sd_image(&state.paths, &state.db, port, &model_name, request).await;
    poller.abort();
    result
}

#[tauri::command]
pub async fn list_generated_images_cmd(
    state: State<'_, AppState>,
) -> Result<Vec<GeneratedImageRecord>, String> {
    let db = Arc::clone(&state.db);
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || {
        let records = db.list_generated_images()?;
        Ok(attach_data_urls(&paths, records))
    })
    .await
    .map_err(|e| format!("Image gallery join error: {e}"))?
}

#[tauri::command]
pub fn delete_generated_image_cmd(
    state: State<'_, AppState>,
    image_id: String,
) -> Result<(), String> {
    if let Some(path) = state.db.delete_generated_image(&image_id)? {
        let p = crate::image_gen::resolve_output_image_path(&state.paths, &path);
        if p.exists() {
            let _ = fs::remove_file(p);
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn safe_eject_prepare_cmd(
    state: State<'_, AppState>,
    wipe_caches: bool,
) -> Result<SafeEjectReport, String> {
    state.chat.stop().await;
    state.runtime.stop_all().await;
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || {
        let bytes_freed = if wipe_caches {
            wipe_ephemeral_caches(&paths)?
        } else {
            0
        };
        let isolation = get_isolation_status(&paths, false);
        Ok(SafeEjectReport {
            engines_stopped: true,
            bytes_freed,
            zero_trace_verified: isolation.zero_trace_verified,
            portable_root: isolation.portable_root,
        })
    })
    .await
    .map_err(|e| format!("Safe eject join error: {e}"))?
}

#[tauri::command]
pub fn quit_app_cmd(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
pub async fn get_setup_status_cmd(state: State<'_, AppState>) -> Result<SetupStatus, String> {
    let snap = current_hardware_snapshot_async(&state, true).await?;
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || check_setup_status(&paths, &snap.detected))
        .await
        .map_err(|e| format!("Setup check join error: {e}"))
}

#[tauri::command]
pub async fn delete_runtime_engine_cmd(
    state: State<'_, AppState>,
    engine_id: String,
) -> Result<SetupStatus, String> {
    state.runtime.stop_all().await;
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || delete_runtime_engine(&paths, &engine_id))
        .await
        .map_err(|e| format!("Delete engine join error: {e}"))??;
    *state.hw_cache.lock().unwrap() = None;
    let snap = current_hardware_snapshot_async(&state, true).await?;
    let paths2 = state.paths.clone();
    tokio::task::spawn_blocking(move || check_setup_status(&paths2, &snap.detected))
        .await
        .map_err(|e| format!("Setup check join error: {e}"))
}

#[tauri::command]
pub async fn run_full_setup_cmd(
    state: State<'_, AppState>,
    options: SetupOptions,
    on_event: Channel<SetupProgressEvent>,
) -> Result<SetupStatus, String> {
    match run_full_setup(&state.setup, &state.paths, options, on_event.clone()).await {
        Ok(status) => {
            *state.hw_cache.lock().unwrap() = None;
            Ok(status)
        }
        Err(err) => {
            if err == "__CANCELLED__" {
                let _ = on_event.send(SetupProgressEvent::Cancelled);
                Err("Setup cancelled".to_string())
            } else {
                let _ = on_event.send(SetupProgressEvent::Error {
                    message: err.clone(),
                });
                Err(err)
            }
        }
    }
}

#[tauri::command]
pub async fn cancel_setup_cmd(state: State<'_, AppState>) -> Result<(), String> {
    state.setup.cancel();
    Ok(())
}

#[tauri::command]
pub fn get_app_version_cmd() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
pub fn get_app_settings_cmd(state: State<'_, AppState>) -> AppSettings {
    state.db.load_app_settings()
}

#[tauri::command]
pub async fn save_app_settings_cmd(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        db.save_app_settings(&settings)?;
        let mut hw = db.load_hardware_config();
        if hw.clear_cache_on_exit != settings.clear_cache_on_exit {
            hw.clear_cache_on_exit = settings.clear_cache_on_exit;
            let _ = db.save_hardware_config(&hw);
        }
        Ok(settings)
    })
    .await
    .map_err(|e| format!("Save app settings join error: {e}"))?
}

#[tauri::command]
pub async fn check_for_updates_cmd(
    state: State<'_, AppState>,
    include_prereleases: Option<bool>,
) -> Result<UpdateInfo, String> {
    let pre = include_prereleases.unwrap_or_else(|| state.db.load_app_settings().include_prereleases);
    check_for_updates(&state.updater, &state.paths, pre).await
}

#[tauri::command]
pub async fn download_update_cmd(
    state: State<'_, AppState>,
    info: UpdateInfo,
    on_event: Channel<UpdateProgressEvent>,
) -> Result<String, String> {
    match download_and_verify_update(&state.updater, &state.paths, &info, &on_event).await {
        Ok(path) => Ok(path),
        Err(err) => {
            if err != "Update download cancelled." {
                let _ = on_event.send(UpdateProgressEvent::Error {
                    message: err.clone(),
                });
            }
            Err(err)
        }
    }
}

#[tauri::command]
pub async fn cancel_update_download_cmd(state: State<'_, AppState>) -> Result<(), String> {
    state.updater.cancel();
    Ok(())
}

#[tauri::command]
pub async fn apply_update_and_restart_cmd(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state.chat.stop().await;
    state.runtime.stop_all().await;
    spawn_portable_swap_and_restart(&state.paths)?;
    app.exit(0);
    Ok(())
}
