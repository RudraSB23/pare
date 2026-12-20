import { Channel, invoke } from "@tauri-apps/api/core";
import type {
  ActiveLoraConfig,
  AppSettings,
  CatalogModel,
  ChatGenParams,
  ChatMessage,
  ChatStreamEvent,
  Conversation,
  DownloadEvent,
  EphemeralTurn,
  GeneratedImageRecord,
  HardwareConfig,
  HardwareSnapshot,
  HfRepoFile,
  HfSearchResult,
  ImageGenProgressEvent,
  ImageGenRequest,
  ImportProgressEvent,
  IsolationStatus,
  LocalLora,
  LocalModel,
  RuntimeStatus,
  SafeEjectReport,
  SetupOptions,
  SetupProgressEvent,
  SetupStatus,
  UpdateInfo,
  UpdateProgressEvent,
} from "../types/pare";

export const api = {
  getIsolationStatus: () => invoke<IsolationStatus>("get_isolation_status_cmd"),
  getHardwareSnapshot: () => invoke<HardwareSnapshot>("get_hardware_snapshot_cmd"),
  benchmarkDriveSpeed: () => invoke<number>("benchmark_drive_speed_cmd"),
  getHardwareConfig: () => invoke<HardwareConfig>("get_hardware_config_cmd"),
  saveHardwareConfig: (config: HardwareConfig) =>
    invoke<HardwareSnapshot>("save_hardware_config_cmd", { config }),

  listLocalModels: () => invoke<LocalModel[]>("list_local_models_cmd"),
  deleteLocalModel: (modelPath: string, deleteMmproj: boolean, mmprojPath: string | null) =>
    invoke<void>("delete_local_model_cmd", { modelPath, deleteMmproj, mmprojPath }),
  listLocalLoras: () => invoke<LocalLora[]>("list_local_loras_cmd"),
  deleteLocalLora: (loraPath: string) =>
    invoke<void>("delete_local_lora_cmd", { loraPath }),
  openLorasFolder: () => invoke<void>("open_loras_folder_cmd"),
  pickAndImportFiles: (
    targetKind: "model" | "lora",
    onEvent: (ev: ImportProgressEvent) => void
  ) => {
    const channel = new Channel<ImportProgressEvent>();
    channel.onmessage = onEvent;
    return invoke<string[]>("pick_and_import_files_cmd", {
      targetKind,
      onEvent: channel,
    });
  },

  getHfRecommendations: () => invoke<CatalogModel[]>("get_hf_recommendations_cmd"),
  searchHfModels: (query: string, filterKind: string) =>
    invoke<HfSearchResult[]>("search_hf_models_cmd", { query, filterKind }),
  listHfRepoFiles: (repoId: string, isImageRepo: boolean) =>
    invoke<HfRepoFile[]>("list_hf_repo_files_cmd", { repoId, isImageRepo }),
  startHfDownload: (
    params: {
      downloadId: string;
      repoId: string;
      remotePath: string;
      category: string;
      mmprojRemotePath: string | null;
    },
    onEvent: (ev: DownloadEvent) => void
  ) => {
    const channel = new Channel<DownloadEvent>();
    channel.onmessage = onEvent;
    return invoke<string>("start_hf_download_cmd", {
      ...params,
      onEvent: channel,
    });
  },
  cancelHfDownload: (downloadId: string) =>
    invoke<boolean>("cancel_hf_download_cmd", { downloadId }),

  getRuntimeStatus: () => invoke<RuntimeStatus>("get_runtime_status_cmd"),
  startLlmModel: (modelPath: string, loras?: ActiveLoraConfig[]) =>
    invoke<RuntimeStatus>("start_llm_model_cmd", {
      modelPath,
      loras: loras && loras.length > 0 ? loras : null,
    }),
  startSdModel: (modelPath: string) =>
    invoke<RuntimeStatus>("start_sd_model_cmd", { modelPath }),
  stopRuntime: () => invoke<void>("stop_runtime_cmd"),
  getRuntimeLogs: () => invoke<string[]>("get_runtime_logs_cmd"),

  listConversations: () => invoke<Conversation[]>("list_conversations_cmd"),
  createConversation: (title?: string, modelId?: string, systemPrompt?: string) =>
    invoke<Conversation>("create_conversation_cmd", {
      title: title ?? null,
      modelId: modelId ?? null,
      systemPrompt: systemPrompt ?? null,
    }),
  deleteConversation: (conversationId: string) =>
    invoke<void>("delete_conversation_cmd", { conversationId }),
  getMessages: (conversationId: string) =>
    invoke<ChatMessage[]>("get_messages_cmd", { conversationId }),
  sendChatMessage: (
    params: {
      conversationId: string;
      userText: string;
      images: string[];
      params: ChatGenParams;
    },
    onEvent: (ev: ChatStreamEvent) => void
  ) => {
    const channel = new Channel<ChatStreamEvent>();
    channel.onmessage = onEvent;
    return invoke<ChatMessage>("send_chat_message_cmd", {
      ...params,
      onEvent: channel,
    });
  },
  sendIncognitoChatMessage: (
    params: {
      history: EphemeralTurn[];
      params: ChatGenParams;
    },
    onEvent: (ev: ChatStreamEvent) => void
  ) => {
    const channel = new Channel<ChatStreamEvent>();
    channel.onmessage = onEvent;
    return invoke<ChatMessage>("send_incognito_chat_message_cmd", {
      ...params,
      onEvent: channel,
    });
  },
  stopGeneration: () => invoke<void>("stop_generation_cmd"),

  generateImage: (
    request: ImageGenRequest,
    onEvent: (ev: ImageGenProgressEvent) => void
  ) => {
    const channel = new Channel<ImageGenProgressEvent>();
    channel.onmessage = onEvent;
    return invoke<GeneratedImageRecord>("generate_image_cmd", {
      request,
      onEvent: channel,
    });
  },
  listGeneratedImages: () => invoke<GeneratedImageRecord[]>("list_generated_images_cmd"),
  deleteGeneratedImage: (imageId: string) =>
    invoke<void>("delete_generated_image_cmd", { imageId }),

  safeEjectPrepare: (wipeCaches: boolean) =>
    invoke<SafeEjectReport>("safe_eject_prepare_cmd", { wipeCaches }),
  quitApp: () => invoke<void>("quit_app_cmd"),
  getSetupStatus: () => invoke<SetupStatus>("get_setup_status_cmd"),
  runFullSetup: (
    options: SetupOptions,
    onEvent: (ev: SetupProgressEvent) => void
  ) => {
    const channel = new Channel<SetupProgressEvent>();
    channel.onmessage = onEvent;
    return invoke<SetupStatus>("run_full_setup_cmd", {
      options,
      onEvent: channel,
    });
  },
  cancelSetup: () => invoke<void>("cancel_setup_cmd"),
  deleteRuntimeEngine: (engineId: string) =>
    invoke<SetupStatus>("delete_runtime_engine_cmd", { engineId }),

  getAppVersion: () => invoke<string>("get_app_version_cmd"),
  getAppSettings: () => invoke<AppSettings>("get_app_settings_cmd"),
  saveAppSettings: (settings: AppSettings) =>
    invoke<AppSettings>("save_app_settings_cmd", { settings }),
  checkForUpdates: (includePrereleases?: boolean) =>
    invoke<UpdateInfo>("check_for_updates_cmd", {
      includePrereleases: includePrereleases ?? null,
    }),
  downloadUpdate: (
    info: UpdateInfo,
    onEvent: (ev: UpdateProgressEvent) => void
  ) => {
    const channel = new Channel<UpdateProgressEvent>();
    channel.onmessage = onEvent;
    return invoke<string>("download_update_cmd", {
      info,
      onEvent: channel,
    });
  },
  cancelUpdateDownload: () => invoke<void>("cancel_update_download_cmd"),
  applyUpdateAndRestart: () => invoke<void>("apply_update_and_restart_cmd"),
};
