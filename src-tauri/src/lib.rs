pub mod chat;
pub mod commands;
pub mod db;
pub mod fit_engine;
pub mod gguf;
pub mod hardware;
pub mod hf;
pub mod image_gen;
pub mod job_object;
pub mod models;
pub mod portable;
pub mod runtime;
pub mod setup;
pub mod updater;
pub mod web_search;

use chat::ChatController;
use commands::*;
use db::Database;
use hf::DownloadManager;
use portable::{init_isolation, wipe_ephemeral_caches};
use runtime::RuntimeManager;
use setup::SetupManager;
use updater::{cleanup_old_update_artifacts, UpdateManager};
use std::sync::{Arc, Mutex};
use tauri::{Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

pub fn run() {
    let paths = init_isolation();
    cleanup_old_update_artifacts(&paths);
    let webview_dir = paths.webview_dir.clone();
    let db = Arc::new(Database::open(&paths.db_path).expect("Failed opening portable SQLite DB"));

    let app_state = AppState {
        paths,
        db,
        runtime: RuntimeManager::new(),
        downloads: DownloadManager::new(),
        chat: ChatController::new(),
        setup: SetupManager::new(),
        updater: UpdateManager::new(),
        drive_read_mbps: Arc::new(Mutex::new(None)),
        hw_cache: Arc::new(Mutex::new(None)),
    };

    let app = tauri::Builder::default()
        .manage(app_state)
        .setup(move |app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("PARE: Pendrive AI Runtime Engine")
                .inner_size(1360.0, 860.0)
                .min_inner_size(1024.0, 680.0)
                .data_directory(webview_dir)
                .build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_isolation_status_cmd,
            get_hardware_snapshot_cmd,
            benchmark_drive_speed_cmd,
            get_hardware_config_cmd,
            save_hardware_config_cmd,
            list_local_models_cmd,
            delete_local_model_cmd,
            list_local_loras_cmd,
            delete_local_lora_cmd,
            open_loras_folder_cmd,
            pick_and_import_files_cmd,
            get_hf_recommendations_cmd,
            search_hf_models_cmd,
            list_hf_repo_files_cmd,
            start_hf_download_cmd,
            cancel_hf_download_cmd,
            get_runtime_status_cmd,
            start_llm_model_cmd,
            start_sd_model_cmd,
            stop_runtime_cmd,
            get_runtime_logs_cmd,
            list_conversations_cmd,
            create_conversation_cmd,
            delete_conversation_cmd,
            get_messages_cmd,
            send_chat_message_cmd,
            send_incognito_chat_message_cmd,
            stop_generation_cmd,
            generate_image_cmd,
            list_generated_images_cmd,
            delete_generated_image_cmd,
            safe_eject_prepare_cmd,
            quit_app_cmd,
            get_setup_status_cmd,
            run_full_setup_cmd,
            cancel_setup_cmd,
            delete_runtime_engine_cmd,
            get_app_version_cmd,
            get_app_settings_cmd,
            save_app_settings_cmd,
            check_for_updates_cmd,
            download_update_cmd,
            cancel_update_download_cmd,
            apply_update_and_restart_cmd,
        ])
        .build(tauri::generate_context!())
        .expect("Error while building PARE application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            let state = app_handle.state::<AppState>();
            tauri::async_runtime::block_on(async {
                state.chat.stop().await;
                state.runtime.stop_all().await;
            });
            let cfg = state.db.load_hardware_config();
            let app_cfg = state.db.load_app_settings();
            if cfg.clear_cache_on_exit || app_cfg.clear_cache_on_exit {
                let _ = wipe_ephemeral_caches(&state.paths);
            }
        }
    });
}
