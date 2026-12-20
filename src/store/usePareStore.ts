import { create } from "zustand";
import { api } from "../lib/tauri";
import type {
  ActiveDownload,
  ActiveLoraConfig,
  AppSettings,
  AppTab,
  CatalogModel,
  ChatGenParams,
  ChatMessage,
  Conversation,
  GeneratedImageRecord,
  HardwareConfig,
  HardwareSnapshot,
  ImageGenProgress,
  IsolationStatus,
  LightboxImageItem,
  LocalLora,
  LocalModel,
  RuntimeStatus,
  SetupStatus,
  ThemePreference,
  UpdateDownloadState,
  UpdateInfo,
  WebSearchResult,
} from "../types/pare";

export interface BootstrapStatus {
  isolation: boolean;
  hardware: boolean;
  models: boolean;
  sessions: boolean;
}

interface PareState {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  toggleTheme: () => void;
  lightbox: { images: LightboxImageItem[]; index: number } | null;
  openLightbox: (images: LightboxImageItem[], index?: number) => void;
  closeLightbox: () => void;
  tab: AppTab;
  setTab: (tab: AppTab) => void;
  modelsSubTab: "local" | "loras" | "discover";
  setModelsSubTab: (sub: "local" | "loras" | "discover") => void;
  openModelsLoras: () => void;
  openModelsDiscover: () => void;

  bootstrapping: boolean;
  bootstrapStatus: BootstrapStatus;
  rescanningModels: boolean;

  incognito: boolean;
  incognitoMessages: ChatMessage[];
  incognitoImages: GeneratedImageRecord[];
  toggleIncognito: () => Promise<void>;
  burnIncognitoSession: () => Promise<void>;

  isolation: IsolationStatus | null;
  hardware: HardwareSnapshot | null;
  driveBenchmarking: boolean;
  localModels: LocalModel[];
  localLoras: LocalLora[];
  selectedLoras: ActiveLoraConfig[];
  recommendations: CatalogModel[];
  runtime: RuntimeStatus;
  runtimeLoading: boolean;
  loadingStartedAt: number | null;
  loadingEstimatedSecs: number | null;
  loadingModelName: string | null;
  loadingReadMbps: number | null;
  runtimeError: string | null;
  logs: string[];
  logsClearedAt: number;
  clearLogs: () => void;

  downloads: Record<string, ActiveDownload>;

  conversations: Conversation[];
  activeConversationId: string | null;
  messages: ChatMessage[];
  isGenerating: boolean;
  streamingText: string;
  streamingReasoning: string;
  liveTps: number | null;
  liveToolStatus: string | null;
  liveSources: WebSearchResult[];
  lastMessageSources: Record<string, WebSearchResult[]>;

  generatedImages: GeneratedImageRecord[];
  isGeneratingImage: boolean;
  imageGenProgress: ImageGenProgress | null;
  importingFiles: {
    filename: string;
    fileIndex: number;
    totalFiles: number;
    copiedBytes: number;
    totalBytes: number;
  } | null;

  chatParams: ChatGenParams;
  setChatParams: (partial: Partial<ChatGenParams>) => void;

  ejectModalOpen: boolean;
  setEjectModalOpen: (open: boolean) => void;

  setupStatus: SetupStatus | null;
  setupWizardOpen: boolean;
  refreshingEngines: boolean;
  setSetupWizardOpen: (open: boolean) => void;
  refreshAfterSetup: () => Promise<void>;
  refreshEnginesAndHardware: () => Promise<void>;
  deleteEngine: (engineId: string) => Promise<void>;
  importLocalFiles: (targetKind: "model" | "lora") => Promise<void>;

  appVersion: string;
  appSettings: AppSettings;
  saveAppSettings: (partial: Partial<AppSettings>) => Promise<void>;
  updateInfo: UpdateInfo | null;
  checkingUpdates: boolean;
  updateError: string | null;
  lastUpdateCheckedAt: string | null;
  updateDownload: UpdateDownloadState;
  updateModalOpen: boolean;
  setUpdateModalOpen: (open: boolean) => void;
  checkForUpdates: (silent?: boolean) => Promise<void>;
  downloadUpdate: () => Promise<void>;
  cancelUpdateDownload: () => Promise<void>;
  applyUpdateAndRestart: () => Promise<void>;
  skipCurrentUpdate: () => Promise<void>;

  errorBanner: string | null;
  setErrorBanner: (msg: string | null) => void;

  bootstrap: () => Promise<void>;
  refreshTelemetry: () => Promise<void>;
  refreshModelsAndCatalog: () => Promise<void>;
  saveHardwareConfig: (cfg: HardwareConfig) => Promise<void>;
  benchmarkDrive: () => Promise<void>;

  startLlm: (modelPath: string) => Promise<void>;
  startSd: (modelPath: string) => Promise<void>;
  stopEngine: () => Promise<void>;
  deleteModel: (model: LocalModel) => Promise<void>;
  toggleLora: (lora: LocalLora) => void;
  setLoraScale: (path: string, scale: number) => void;
  deleteLora: (lora: LocalLora) => Promise<void>;

  startDownload: (params: {
    repoId: string;
    remotePath: string;
    category: string;
    mmprojRemotePath: string | null;
  }) => Promise<void>;
  cancelDownload: (downloadId: string) => Promise<void>;
  dismissDownload: (downloadId: string) => void;

  selectConversation: (id: string) => Promise<void>;
  newConversation: () => Promise<void>;
  removeConversation: (id: string) => Promise<void>;
  sendMessage: (text: string, images: string[]) => Promise<void>;
  retryLastMessage: () => Promise<void>;
  stopChat: () => Promise<void>;

  generateSdImage: (req: {
    prompt: string;
    negative_prompt: string;
    width: number;
    height: number;
    steps: number;
    cfg_scale: number;
    seed: number;
  }) => Promise<void>;
  removeGeneratedImage: (id: string) => Promise<void>;
}

const DEFAULT_RUNTIME: RuntimeStatus = {
  running: false,
  ready: false,
  phase: "idle",
  engine: "none",
  backend_used: "none",
  port: null,
  model_name: null,
  model_path: null,
  is_vision: false,
  ngl_used: null,
  ctx_size: null,
  api_base_url: null,
  active_loras: [],
};

const DEFAULT_APP_SETTINGS: AppSettings = {
  auto_check_updates: true,
  auto_download_updates: false,
  include_prereleases: false,
  start_in_incognito: false,
  default_web_search: true,
  default_reasoning_effort: "low",
  clear_cache_on_exit: true,
  auto_benchmark_drive: true,
  skipped_version: null,
};

const DEFAULT_UPDATE_DOWNLOAD: UpdateDownloadState = {
  status: "idle",
  downloadedBytes: 0,
  totalBytes: 0,
  speedBps: 0,
  etaSecs: null,
  sha256Verified: false,
  stagedPath: null,
  error: null,
};

let telemetryInFlight = false;

function estimateLoadSecs(
  sizeBytes: number,
  hardware: HardwareSnapshot | null,
  isolation: IsolationStatus | null
): { estSecs: number; readMbps: number | null } {
  const sizeMb = Math.max(0, sizeBytes) / (1024 * 1024);
  const measured = hardware?.detected.drive_read_mbps ?? null;
  const fallbackMbps = isolation?.is_removable_hint ? 110 : 420;
  const effectiveMbps = Math.max(15, measured ?? fallbackMbps);
  const estSecs = Math.max(3, Math.round((sizeMb / effectiveMbps) * 1.15 + 2.5));
  return { estSecs, readMbps: measured };
}

export function resolveAppliedTheme(pref: ThemePreference): "light" | "dark" {
  if (pref === "dark") return "dark";
  if (pref === "system") {
    try {
      if (
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches
      ) {
        return "dark";
      }
    } catch {
      // ignore matchMedia errors
    }
    return "light";
  }
  return "light";
}

function readInitialTheme(): ThemePreference {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem("pare-theme");
      if (raw === "dark" || raw === "system" || raw === "light") {
        return raw;
      }
    }
  } catch {
    // ignore storage errors
  }
  return "light";
}

function applyThemeToDom(theme: ThemePreference) {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem("pare-theme", theme);
    }
    if (typeof document !== "undefined") {
      document.documentElement.dataset.theme = resolveAppliedTheme(theme);
    }
  } catch {
    // ignore storage errors
  }
}

export const usePareStore = create<PareState>((set, get) => ({
  theme: readInitialTheme(),
  setTheme: (theme) => {
    applyThemeToDom(theme);
    set({ theme });
  },
  toggleTheme: () => {
    const cur = get().theme;
    const next: ThemePreference =
      cur === "light" ? "dark" : cur === "dark" ? "system" : "light";
    applyThemeToDom(next);
    set({ theme: next });
  },
  lightbox: null,
  openLightbox: (images, index = 0) => {
    if (!images.length) return;
    const clamped = Math.max(0, Math.min(images.length - 1, index));
    set({ lightbox: { images, index: clamped } });
  },
  closeLightbox: () => set({ lightbox: null }),
  tab: "chat",
  setTab: (tab) => set({ tab }),
  modelsSubTab: "local",
  setModelsSubTab: (modelsSubTab) => set({ modelsSubTab }),
  openModelsLoras: () => set({ tab: "models", modelsSubTab: "loras" }),
  openModelsDiscover: () => set({ tab: "models", modelsSubTab: "discover" }),

  bootstrapping: true,
  bootstrapStatus: {
    isolation: false,
    hardware: false,
    models: false,
    sessions: false,
  },
  rescanningModels: false,

  incognito: false,
  incognitoMessages: [],
  incognitoImages: [],

  isolation: null,
  hardware: null,
  driveBenchmarking: false,
  localModels: [],
  localLoras: [],
  selectedLoras: [],
  recommendations: [],
  runtime: DEFAULT_RUNTIME,
  runtimeLoading: false,
  loadingStartedAt: null,
  loadingEstimatedSecs: null,
  loadingModelName: null,
  loadingReadMbps: null,
  runtimeError: null,
  logs: [],
  logsClearedAt: 0,
  clearLogs: () => set((s) => ({ logsClearedAt: s.logs.length })),

  downloads: {},

  conversations: [],
  activeConversationId: null,
  messages: [],
  isGenerating: false,
  streamingText: "",
  streamingReasoning: "",
  liveTps: null,
  liveToolStatus: null,
  liveSources: [],
  lastMessageSources: {},

  generatedImages: [],
  isGeneratingImage: false,
  imageGenProgress: null,
  importingFiles: null,

  chatParams: {
    temperature: 0.7,
    top_p: 0.9,
    max_tokens: 2048,
    system_prompt:
      "You are PARE, a helpful private AI running directly from this USB drive.",
    web_search: true,
    reasoning_effort: "low",
  },
  setChatParams: (partial) =>
    set((s) => ({ chatParams: { ...s.chatParams, ...partial } })),

  ejectModalOpen: false,
  setEjectModalOpen: (open) => set({ ejectModalOpen: open }),

  setupStatus: null,
  setupWizardOpen: false,
  refreshingEngines: false,
  setSetupWizardOpen: (open) => set({ setupWizardOpen: open }),

  appVersion: "1.1.0",
  appSettings: DEFAULT_APP_SETTINGS,
  updateInfo: null,
  checkingUpdates: false,
  updateError: null,
  lastUpdateCheckedAt: null,
  updateDownload: DEFAULT_UPDATE_DOWNLOAD,
  updateModalOpen: false,
  setUpdateModalOpen: (open) => set({ updateModalOpen: open }),

  errorBanner: null,
  setErrorBanner: (msg) => set({ errorBanner: msg }),

  bootstrap: async () => {
    set({
      bootstrapping: true,
      bootstrapStatus: {
        isolation: false,
        hardware: false,
        models: false,
        sessions: false,
      },
    });
    try {
      const pVersion = api
        .getAppVersion()
        .then((appVersion) => set({ appVersion }))
        .catch(() => {});

      const pSettings = api
        .getAppSettings()
        .then((appSettings) =>
          set((s) => ({
            appSettings,
            incognito: appSettings.start_in_incognito ? true : s.incognito,
            chatParams: {
              ...s.chatParams,
              web_search: appSettings.default_web_search,
              reasoning_effort: appSettings.default_reasoning_effort ?? "low",
            },
          }))
        )
        .catch(() => {});

      const pIsolation = api.getIsolationStatus().then((isolation) =>
        set((s) => ({
          isolation,
          bootstrapStatus: { ...s.bootstrapStatus, isolation: true },
        }))
      );

      const pHardware = api.getHardwareSnapshot().then((hardware) =>
        set((s) => ({
          hardware,
          bootstrapStatus: { ...s.bootstrapStatus, hardware: true },
        }))
      );

      const pRuntime = api.getRuntimeStatus().then((runtime) => set({ runtime }));

      const pSetup = api.getSetupStatus().then((setupStatus) =>
        set((s) => ({
          setupStatus,
          setupWizardOpen: setupStatus.needs_setup ? true : s.setupWizardOpen,
        }))
      );

      const pModels = Promise.all([
        api.listLocalModels(),
        api.listLocalLoras().catch(() => [] as LocalLora[]),
        api.getHfRecommendations(),
      ]).then(([localModels, localLoras, recommendations]) =>
        set((s) => ({
          localModels,
          localLoras,
          recommendations,
          bootstrapStatus: { ...s.bootstrapStatus, models: true },
        }))
      );

      const pSessions = Promise.all([
        api.listConversations(),
        api.listGeneratedImages(),
      ]).then(async ([conversations, generatedImages]) => {
        const activeId = conversations[0]?.id ?? null;
        const msgs = activeId ? await api.getMessages(activeId) : [];
        set((s) => ({
          conversations,
          activeConversationId: activeId,
          messages: msgs,
          generatedImages,
          bootstrapStatus: { ...s.bootstrapStatus, sessions: true },
        }));
      });

      await Promise.all([
        pVersion,
        pSettings,
        pIsolation,
        pHardware,
        pRuntime,
        pSetup,
        pModels,
        pSessions,
      ]);

      const { appSettings } = get();
      if (appSettings.auto_check_updates) {
        void get().checkForUpdates(true);
      }
      // Delay auto-benchmark briefly so startup UI settles before measuring 3-pass read speed.
      setTimeout(() => {
        const s = get();
        if (
          s.appSettings.auto_benchmark_drive &&
          s.hardware?.detected.drive_read_mbps === null &&
          !s.runtimeLoading &&
          !s.isGenerating &&
          !s.isGeneratingImage &&
          !s.driveBenchmarking
        ) {
          void s.benchmarkDrive();
        }
      }, 4500);
    } catch (e) {
      set({ errorBanner: String(e) });
    } finally {
      set({ bootstrapping: false });
    }
  },

  refreshTelemetry: async () => {
    if (telemetryInFlight || get().bootstrapping) return;
    telemetryInFlight = true;
    try {
      const [hardware, runtime, isolation, logs] = await Promise.all([
        api.getHardwareSnapshot(),
        api.getRuntimeStatus(),
        api.getIsolationStatus(),
        api.getRuntimeLogs(),
      ]);
      set((s) => ({
        hardware,
        runtime,
        isolation,
        logs,
        logsClearedAt: logs.length < s.logsClearedAt ? 0 : s.logsClearedAt,
      }));
    } catch {
      // Ignore transient poll errors
    } finally {
      telemetryInFlight = false;
    }
  },

  refreshModelsAndCatalog: async () => {
    set({ rescanningModels: true });
    try {
      const [localModels, localLoras, recommendations, setupStatus, hardware] =
        await Promise.all([
          api.listLocalModels(),
          api.listLocalLoras().catch(() => [] as LocalLora[]),
          api.getHfRecommendations(),
          api.getSetupStatus(),
          api.getHardwareSnapshot(),
        ]);
      set((s) => ({
        localModels,
        localLoras,
        selectedLoras: s.selectedLoras.filter((sel) =>
          localLoras.some((l) => l.path === sel.path)
        ),
        recommendations,
        setupStatus,
        hardware,
      }));
    } finally {
      set({ rescanningModels: false });
    }
  },

  refreshEnginesAndHardware: async () => {
    set({ refreshingEngines: true });
    try {
      const [setupStatus, hardware, runtime] = await Promise.all([
        api.getSetupStatus(),
        api.getHardwareSnapshot(),
        api.getRuntimeStatus(),
      ]);
      set({ setupStatus, hardware, runtime });
    } catch {
      // ignore transient refresh errors
    } finally {
      set({ refreshingEngines: false });
    }
  },

  deleteEngine: async (engineId) => {
    set({ refreshingEngines: true, errorBanner: null });
    try {
      const setupStatus = await api.deleteRuntimeEngine(engineId);
      const [hardware, runtime, localModels] = await Promise.all([
        api.getHardwareSnapshot(),
        api.getRuntimeStatus(),
        api.listLocalModels(),
      ]);
      set({ setupStatus, hardware, runtime, localModels });
    } catch (e) {
      set({ errorBanner: String(e) });
    } finally {
      set({ refreshingEngines: false });
    }
  },

  importLocalFiles: async (targetKind) => {
    set({ errorBanner: null });
    try {
      const imported = await api.pickAndImportFiles(targetKind, (ev) => {
        if (ev.event === "Progress") {
          set({
            importingFiles: {
              filename: ev.data.filename,
              fileIndex: ev.data.file_index,
              totalFiles: ev.data.total_files,
              copiedBytes: ev.data.copied_bytes,
              totalBytes: ev.data.total_bytes,
            },
          });
        } else if (ev.event === "Completed" || ev.event === "Cancelled") {
          set({ importingFiles: null });
        }
      });
      set({ importingFiles: null });
      if (imported.length > 0) {
        await get().refreshModelsAndCatalog();
      }
    } catch (e) {
      set({ importingFiles: null, errorBanner: String(e) });
    }
  },

  refreshAfterSetup: async () => {
    const [setupStatus, hardware, localModels, localLoras, recommendations] =
      await Promise.all([
        api.getSetupStatus(),
        api.getHardwareSnapshot(),
        api.listLocalModels(),
        api.listLocalLoras().catch(() => [] as LocalLora[]),
        api.getHfRecommendations(),
      ]);
    set({ setupStatus, hardware, localModels, localLoras, recommendations });
  },

  saveHardwareConfig: async (cfg) => {
    try {
      const hardware = await api.saveHardwareConfig(cfg);
      set({ hardware });
      await get().refreshModelsAndCatalog();
    } catch (e) {
      set({ errorBanner: String(e) });
    }
  },

  benchmarkDrive: async () => {
    if (get().driveBenchmarking) return;
    set({ driveBenchmarking: true });
    try {
      await api.benchmarkDriveSpeed();
      const hardware = await api.getHardwareSnapshot();
      set({ hardware });
    } catch (e) {
      set({ errorBanner: String(e) });
    } finally {
      set({ driveBenchmarking: false });
    }
  },

  startLlm: async (modelPath) => {
    const model = get().localModels.find((m) => m.path === modelPath);
    const totalBytes = (model?.size_bytes ?? 0) + (model?.mmproj_size_bytes ?? 0);
    const { estSecs, readMbps } = estimateLoadSecs(
      totalBytes,
      get().hardware,
      get().isolation
    );
    set({
      runtimeLoading: true,
      loadingStartedAt: Date.now(),
      loadingEstimatedSecs: estSecs,
      loadingModelName: model?.name ?? null,
      loadingReadMbps: readMbps,
      runtimeError: null,
      errorBanner: null,
    });
    try {
      const runtime = await api.startLlmModel(modelPath, []);
      const logs = await api.getRuntimeLogs();
      set({
        runtime,
        logs,
        runtimeLoading: false,
        loadingStartedAt: null,
        loadingEstimatedSecs: null,
        loadingModelName: null,
      });
    } catch (e) {
      const logs = await api.getRuntimeLogs().catch(() => []);
      set({
        runtimeLoading: false,
        loadingStartedAt: null,
        loadingEstimatedSecs: null,
        loadingModelName: null,
        runtimeError: String(e),
        errorBanner: String(e),
        logs,
      });
    }
  },

  startSd: async (modelPath) => {
    const model = get().localModels.find((m) => m.path === modelPath);
    const { estSecs, readMbps } = estimateLoadSecs(
      model?.size_bytes ?? 0,
      get().hardware,
      get().isolation
    );
    set({
      runtimeLoading: true,
      loadingStartedAt: Date.now(),
      loadingEstimatedSecs: estSecs,
      loadingModelName: model?.name ?? null,
      loadingReadMbps: readMbps,
      runtimeError: null,
      errorBanner: null,
    });
    try {
      const runtime = await api.startSdModel(modelPath);
      const logs = await api.getRuntimeLogs();
      set({
        runtime,
        logs,
        runtimeLoading: false,
        loadingStartedAt: null,
        loadingEstimatedSecs: null,
        loadingModelName: null,
      });
    } catch (e) {
      const logs = await api.getRuntimeLogs().catch(() => []);
      set({
        runtimeLoading: false,
        loadingStartedAt: null,
        loadingEstimatedSecs: null,
        loadingModelName: null,
        runtimeError: String(e),
        errorBanner: String(e),
        logs,
      });
    }
  },

  stopEngine: async () => {
    set({ runtimeLoading: true });
    try {
      await api.stopRuntime();
      const runtime = await api.getRuntimeStatus();
      const logs = await api.getRuntimeLogs();
      set({
        runtime,
        logs,
        runtimeLoading: false,
        loadingStartedAt: null,
        loadingEstimatedSecs: null,
        loadingModelName: null,
        isGenerating: false,
      });
    } catch (e) {
      set({
        runtimeLoading: false,
        loadingStartedAt: null,
        loadingEstimatedSecs: null,
        loadingModelName: null,
        errorBanner: String(e),
      });
    }
  },

  deleteModel: async (model) => {
    try {
      if (get().runtime.model_path === model.path) {
        await api.stopRuntime();
      }
      await api.deleteLocalModel(model.path, true, model.mmproj_path);
      await get().refreshModelsAndCatalog();
      const runtime = await api.getRuntimeStatus();
      set({ runtime });
    } catch (e) {
      set({ errorBanner: String(e) });
    }
  },

  toggleLora: (lora) => {
    set((s) => {
      const exists = s.selectedLoras.some((l) => l.path === lora.path);
      return {
        selectedLoras: exists
          ? s.selectedLoras.filter((l) => l.path !== lora.path)
          : [...s.selectedLoras, { path: lora.path, scale: 0.8 }],
      };
    });
  },

  setLoraScale: (path, scale) => {
    set((s) => ({
      selectedLoras: s.selectedLoras.map((l) =>
        l.path === path ? { ...l, scale } : l
      ),
    }));
  },

  deleteLora: async (lora) => {
    try {
      await api.deleteLocalLora(lora.path);
      set((s) => ({
        selectedLoras: s.selectedLoras.filter((l) => l.path !== lora.path),
      }));
      await get().refreshModelsAndCatalog();
    } catch (e) {
      set({ errorBanner: String(e) });
    }
  },

  startDownload: async ({ repoId, remotePath, category, mmprojRemotePath }) => {
    const downloadId = `${repoId}::${remotePath}`;
    const filename = remotePath.split("/").pop() || remotePath;
    set((s) => ({
      downloads: {
        ...s.downloads,
        [downloadId]: {
          download_id: downloadId,
          repo_id: repoId,
          filename,
          downloaded_bytes: 0,
          total_bytes: 0,
          speed_bps: 0,
          eta_secs: null,
          status: "downloading",
        },
      },
    }));

    try {
      await api.startHfDownload(
        { downloadId, repoId, remotePath, category, mmprojRemotePath },
        (ev) => {
          set((s) => {
            const cur = s.downloads[downloadId];
            if (!cur) return s;
            if (ev.event === "Started") {
              return {
                downloads: {
                  ...s.downloads,
                  [downloadId]: {
                    ...cur,
                    filename: ev.data.filename,
                    total_bytes: ev.data.total_bytes,
                    status: "downloading",
                  },
                },
              };
            }
            if (ev.event === "Progress") {
              return {
                downloads: {
                  ...s.downloads,
                  [downloadId]: {
                    ...cur,
                    filename: ev.data.filename,
                    downloaded_bytes: ev.data.downloaded_bytes,
                    total_bytes: ev.data.total_bytes,
                    speed_bps: ev.data.speed_bps,
                    eta_secs: ev.data.eta_secs,
                  },
                },
              };
            }
            if (ev.event === "Finished") {
              return {
                downloads: {
                  ...s.downloads,
                  [downloadId]: {
                    ...cur,
                    downloaded_bytes: cur.total_bytes,
                    status: "finished",
                  },
                },
              };
            }
            if (ev.event === "Cancelled") {
              return {
                downloads: {
                  ...s.downloads,
                  [downloadId]: { ...cur, status: "cancelled" },
                },
              };
            }
            if (ev.event === "Error") {
              return {
                downloads: {
                  ...s.downloads,
                  [downloadId]: {
                    ...cur,
                    status: "error",
                    error: ev.data.message,
                  },
                },
              };
            }
            return s;
          });
        }
      );
      await get().refreshModelsAndCatalog();
      get().dismissDownload(downloadId);
    } catch (e) {
      set((s) => {
        const cur = s.downloads[downloadId];
        if (!cur) return s;
        if (cur.status === "cancelled") return s;
        return {
          downloads: {
            ...s.downloads,
            [downloadId]: { ...cur, status: "error", error: String(e) },
          },
        };
      });
    }
  },

  cancelDownload: async (downloadId) => {
    await api.cancelHfDownload(downloadId);
  },

  dismissDownload: (downloadId) => {
    set((s) => {
      if (!(downloadId in s.downloads)) return s;
      const next = { ...s.downloads };
      delete next[downloadId];
      return { downloads: next };
    });
  },

  selectConversation: async (id) => {
    const messages = await api.getMessages(id);
    const conv = get().conversations.find((c) => c.id === id);
    set((s) => ({
      activeConversationId: id,
      messages,
      chatParams: conv?.system_prompt
        ? { ...s.chatParams, system_prompt: conv.system_prompt }
        : s.chatParams,
    }));
  },

  newConversation: async () => {
    const conv = await api.createConversation(
      undefined,
      get().runtime.model_path ?? undefined,
      get().chatParams.system_prompt
    );
    set((s) => ({
      conversations: [conv, ...s.conversations],
      activeConversationId: conv.id,
      messages: [],
    }));
  },

  removeConversation: async (id) => {
    await api.deleteConversation(id);
    const conversations = await api.listConversations();
    const nextId =
      get().activeConversationId === id
        ? conversations[0]?.id ?? null
        : get().activeConversationId;
    const messages = nextId ? await api.getMessages(nextId) : [];
    set({ conversations, activeConversationId: nextId, messages });
  },

  toggleIncognito: async () => {
    const was = get().incognito;
    if (was) {
      if (get().isGenerating) {
        await api.stopGeneration().catch(() => {});
      }
      set({
        incognito: false,
        incognitoMessages: [],
        incognitoImages: [],
        isGenerating: false,
        streamingText: "",
        streamingReasoning: "",
        liveToolStatus: null,
        liveSources: [],
      });
    } else {
      set({
        incognito: true,
        errorBanner: null,
      });
    }
  },

  burnIncognitoSession: async () => {
    if (get().isGenerating) {
      await api.stopGeneration().catch(() => {});
    }
    set({
      incognitoMessages: [],
      incognitoImages: [],
      isGenerating: false,
      streamingText: "",
      streamingReasoning: "",
      liveTps: null,
      liveToolStatus: null,
      liveSources: [],
    });
  },

  sendMessage: async (text, images) => {
    const isIncognito = get().incognito;
    if (isIncognito) {
      const userTurn: ChatMessage = {
        id: `inc-u-${Date.now()}`,
        conversation_id: "incognito",
        role: "user",
        content: text,
        reasoning: null,
        images,
        tokens_per_sec: null,
        completion_tokens: null,
        created_at: new Date().toISOString(),
      };

      const nextHistory = [...get().incognitoMessages, userTurn];
      set({
        incognitoMessages: nextHistory,
        isGenerating: true,
        streamingText: "",
        streamingReasoning: "",
        liveTps: null,
        liveToolStatus: null,
        liveSources: [],
        errorBanner: null,
      });

      try {
        const assistantMsg = await api.sendIncognitoChatMessage(
          {
            history: nextHistory.map((m) => ({
              role: m.role,
              content: m.content,
              images: m.images,
            })),
            params: get().chatParams,
          },
          (ev) => {
            if (ev.event === "Token") {
              set((s) => ({
                streamingText: s.streamingText + ev.data.text,
                liveToolStatus: null,
              }));
            } else if (ev.event === "Reasoning") {
              set((s) => ({
                streamingReasoning: s.streamingReasoning + ev.data.text,
              }));
            } else if (ev.event === "ToolStatus") {
              const label = ev.data.query
                ? `${ev.data.label} (${ev.data.query})`
                : ev.data.label;
              set({
                liveToolStatus: label,
                streamingText: "",
              });
            } else if (ev.event === "Sources") {
              set({ liveSources: ev.data.sources });
            } else if (ev.event === "Stats") {
              set({ liveTps: ev.data.tokens_per_sec });
            } else if (ev.event === "Done") {
              const sourcesSnapshot = get().liveSources;
              set((s) => ({
                isGenerating: false,
                streamingText: "",
                streamingReasoning: "",
                liveToolStatus: null,
                liveTps: ev.data.message.tokens_per_sec,
                lastMessageSources:
                  sourcesSnapshot.length > 0
                    ? {
                        ...s.lastMessageSources,
                        [ev.data.message.id]: sourcesSnapshot,
                      }
                    : s.lastMessageSources,
              }));
            } else if (ev.event === "Error") {
              set({
                isGenerating: false,
                liveToolStatus: null,
                errorBanner: ev.data.message,
              });
            }
          }
        );

        set((s) => ({
          incognitoMessages: s.incognito
            ? [...s.incognitoMessages, assistantMsg]
            : [],
          isGenerating: false,
        }));
      } catch (e) {
        set({ isGenerating: false, liveToolStatus: null, errorBanner: String(e) });
      }
      return;
    }

    let convId = get().activeConversationId;
    if (!convId) {
      const conv = await api.createConversation(
        undefined,
        get().runtime.model_path ?? undefined,
        get().chatParams.system_prompt
      );
      set((s) => ({
        conversations: [conv, ...s.conversations],
        activeConversationId: conv.id,
      }));
      convId = conv.id;
    }

    const optimisticUser: ChatMessage = {
      id: `tmp-${Date.now()}`,
      conversation_id: convId,
      role: "user",
      content: text,
      reasoning: null,
      images,
      tokens_per_sec: null,
      completion_tokens: null,
      created_at: new Date().toISOString(),
    };

    set((s) => ({
      messages: [...s.messages, optimisticUser],
      isGenerating: true,
      streamingText: "",
      streamingReasoning: "",
      liveTps: null,
      liveToolStatus: null,
      liveSources: [],
      errorBanner: null,
    }));

    try {
      await api.sendChatMessage(
        {
          conversationId: convId,
          userText: text,
          images,
          params: get().chatParams,
        },
        (ev) => {
          if (ev.event === "Token") {
            set((s) => ({
              streamingText: s.streamingText + ev.data.text,
              liveToolStatus: null,
            }));
          } else if (ev.event === "Reasoning") {
            set((s) => ({
              streamingReasoning: s.streamingReasoning + ev.data.text,
            }));
          } else if (ev.event === "ToolStatus") {
            const label = ev.data.query
              ? `${ev.data.label} (${ev.data.query})`
              : ev.data.label;
            set({
              liveToolStatus: label,
              streamingText: "",
            });
          } else if (ev.event === "Sources") {
            set({ liveSources: ev.data.sources });
          } else if (ev.event === "Stats") {
            set({ liveTps: ev.data.tokens_per_sec });
          } else if (ev.event === "Done") {
            const sourcesSnapshot = get().liveSources;
            set((s) => ({
              isGenerating: false,
              streamingText: "",
              streamingReasoning: "",
              liveToolStatus: null,
              liveTps: ev.data.message.tokens_per_sec,
              lastMessageSources:
                sourcesSnapshot.length > 0
                  ? {
                      ...s.lastMessageSources,
                      [ev.data.message.id]: sourcesSnapshot,
                    }
                  : s.lastMessageSources,
            }));
          } else if (ev.event === "Error") {
            set({
              isGenerating: false,
              liveToolStatus: null,
              errorBanner: ev.data.message,
            });
          }
        }
      );
      const [messages, conversations] = await Promise.all([
        api.getMessages(convId),
        api.listConversations(),
      ]);
      set({ messages, conversations, isGenerating: false });
    } catch (e) {
      set({ isGenerating: false, liveToolStatus: null, errorBanner: String(e) });
    }
  },

  retryLastMessage: async () => {
    if (get().isGenerating) return;
    const list = get().incognito ? get().incognitoMessages : get().messages;
    const lastUser = [...list].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    await get().sendMessage(lastUser.content, lastUser.images);
  },

  stopChat: async () => {
    await api.stopGeneration();
  },

  generateSdImage: async (req) => {
    const isIncognito = get().incognito;
    const activeLoras = get().selectedLoras;
    set({
      isGeneratingImage: true,
      errorBanner: null,
      imageGenProgress: {
        step: 0,
        totalSteps: req.steps,
        elapsedSecs: 0,
        etaSecs: null,
        secsPerStep: null,
        phase: "preparing",
      },
    });
    try {
      const rec = await api.generateImage(
        {
          ...req,
          incognito: isIncognito,
          loras: activeLoras,
        },
        (ev) => {
          if (ev.event === "Progress") {
            set({
              imageGenProgress: {
                step: ev.data.step,
                totalSteps: ev.data.total_steps,
                elapsedSecs: ev.data.elapsed_secs,
                etaSecs: ev.data.eta_secs,
                secsPerStep: ev.data.secs_per_step,
                phase: ev.data.phase,
              },
            });
          }
        }
      );
      if (isIncognito) {
        set((s) => ({
          incognitoImages: s.incognito ? [rec, ...s.incognitoImages] : [],
          isGeneratingImage: false,
          imageGenProgress: null,
        }));
      } else {
        set((s) => ({
          generatedImages: [rec, ...s.generatedImages],
          isGeneratingImage: false,
          imageGenProgress: null,
        }));
      }
    } catch (e) {
      set({
        isGeneratingImage: false,
        imageGenProgress: null,
        errorBanner: String(e),
      });
    }
  },

  removeGeneratedImage: async (id) => {
    if (get().incognito) {
      set((s) => ({
        incognitoImages: s.incognitoImages.filter((g) => g.id !== id),
      }));
      return;
    }
    await api.deleteGeneratedImage(id);
    set((s) => ({
      generatedImages: s.generatedImages.filter((g) => g.id !== id),
    }));
  },

  saveAppSettings: async (partial) => {
    const next: AppSettings = { ...get().appSettings, ...partial };
    set({ appSettings: next });
    try {
      const saved = await api.saveAppSettings(next);
      set({ appSettings: saved });
      if (partial.clear_cache_on_exit !== undefined) {
        api.getHardwareSnapshot().then((hardware) => set({ hardware })).catch(() => {});
      }
      if (partial.include_prereleases !== undefined) {
        void get().checkForUpdates(true);
      }
    } catch (e) {
      set({ errorBanner: String(e) });
    }
  },

  checkForUpdates: async (silent = false) => {
    if (get().checkingUpdates) return;
    set({ checkingUpdates: true, updateError: null });
    try {
      const info = await api.checkForUpdates(get().appSettings.include_prereleases);
      const now = new Date().toISOString();
      set((s) => ({
        updateInfo: info,
        checkingUpdates: false,
        lastUpdateCheckedAt: now,
        updateDownload: info.staged_path
          ? {
              status: "ready",
              downloadedBytes: info.asset_size,
              totalBytes: info.asset_size,
              speedBps: 0,
              etaSecs: 0,
              sha256Verified: true,
              stagedPath: info.staged_path,
              error: null,
            }
          : s.updateDownload.status === "ready"
          ? DEFAULT_UPDATE_DOWNLOAD
          : s.updateDownload,
      }));

      const { appSettings, setupWizardOpen, updateDownload } = get();
      const notSkipped = appSettings.skipped_version !== info.latest_version;
      if (info.update_available && notSkipped) {
        if (info.staged_path) {
          if (silent && !setupWizardOpen) {
            set({ updateModalOpen: true });
          }
        } else if (
          silent &&
          appSettings.auto_download_updates &&
          updateDownload.status !== "downloading"
        ) {
          void get().downloadUpdate();
        } else if (silent && !setupWizardOpen) {
          set({ updateModalOpen: true });
        }
      }
    } catch (e) {
      set({
        checkingUpdates: false,
        updateError: silent ? null : String(e),
      });
    }
  },

  downloadUpdate: async () => {
    const info = get().updateInfo;
    if (!info || get().updateDownload.status === "downloading") return;
    set({
      updateDownload: {
        status: "downloading",
        downloadedBytes: 0,
        totalBytes: info.asset_size,
        speedBps: 0,
        etaSecs: null,
        sha256Verified: false,
        stagedPath: null,
        error: null,
      },
      updateError: null,
    });

    try {
      const stagedPath = await api.downloadUpdate(info, (ev) => {
        if (ev.event === "Downloading") {
          set((s) => ({
            updateDownload: {
              ...s.updateDownload,
              status: "downloading",
              downloadedBytes: ev.data.downloaded_bytes,
              totalBytes: ev.data.total_bytes,
              speedBps: ev.data.speed_bps,
              etaSecs: ev.data.eta_secs,
            },
          }));
        } else if (ev.event === "Verifying") {
          set((s) => ({
            updateDownload: { ...s.updateDownload, status: "verifying" },
          }));
        } else if (ev.event === "ReadyToInstall") {
          set((s) => ({
            updateDownload: {
              ...s.updateDownload,
              status: "ready",
              sha256Verified: ev.data.sha256_verified,
              stagedPath: ev.data.staged_path,
              error: null,
            },
            updateInfo: s.updateInfo
              ? { ...s.updateInfo, staged_path: ev.data.staged_path }
              : null,
          }));
        } else if (ev.event === "Cancelled") {
          set({ updateDownload: DEFAULT_UPDATE_DOWNLOAD });
        } else if (ev.event === "Error") {
          set({
            updateDownload: {
              ...DEFAULT_UPDATE_DOWNLOAD,
              status: "error",
              error: ev.data.message,
            },
          });
        }
      });

      set((s) => ({
        updateDownload: {
          ...s.updateDownload,
          status: "ready",
          stagedPath,
        },
        updateModalOpen: !s.setupWizardOpen ? true : s.updateModalOpen,
      }));
    } catch (e) {
      const msg = String(e);
      if (msg.includes("cancelled")) {
        set({ updateDownload: DEFAULT_UPDATE_DOWNLOAD });
      } else {
        set({
          updateDownload: {
            ...DEFAULT_UPDATE_DOWNLOAD,
            status: "error",
            error: msg,
          },
        });
      }
    }
  },

  cancelUpdateDownload: async () => {
    await api.cancelUpdateDownload();
  },

  applyUpdateAndRestart: async () => {
    try {
      await api.applyUpdateAndRestart();
    } catch (e) {
      set({
        updateDownload: {
          ...get().updateDownload,
          status: "error",
          error: String(e),
        },
      });
    }
  },

  skipCurrentUpdate: async () => {
    const ver = get().updateInfo?.latest_version;
    if (!ver) return;
    await get().saveAppSettings({ skipped_version: ver });
    set({ updateModalOpen: false });
  },
}));
