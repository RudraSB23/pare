import { create } from "zustand";
import { api } from "../lib/tauri";
import type {
  ActiveDownload,
  AppSettings,
  AppTab,
  CatalogModel,
  ChatGenParams,
  ChatMessage,
  Conversation,
  GeneratedImageRecord,
  HardwareConfig,
  HardwareSnapshot,
  IsolationStatus,
  LocalModel,
  RuntimeStatus,
  SetupStatus,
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
  tab: AppTab;
  setTab: (tab: AppTab) => void;
  modelsSubTab: "local" | "discover";
  setModelsSubTab: (sub: "local" | "discover") => void;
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
  localModels: LocalModel[];
  recommendations: CatalogModel[];
  runtime: RuntimeStatus;
  runtimeLoading: boolean;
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

  chatParams: ChatGenParams;
  setChatParams: (partial: Partial<ChatGenParams>) => void;

  ejectModalOpen: boolean;
  setEjectModalOpen: (open: boolean) => void;

  setupStatus: SetupStatus | null;
  setupWizardOpen: boolean;
  setSetupWizardOpen: (open: boolean) => void;
  refreshAfterSetup: () => Promise<void>;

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

  startDownload: (params: {
    repoId: string;
    remotePath: string;
    category: string;
    mmprojRemotePath: string | null;
  }) => Promise<void>;
  cancelDownload: (downloadId: string) => Promise<void>;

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
};

const DEFAULT_APP_SETTINGS: AppSettings = {
  auto_check_updates: true,
  auto_download_updates: false,
  include_prereleases: false,
  start_in_incognito: false,
  default_web_search: true,
  default_reasoning_effort: "low",
  clear_cache_on_exit: true,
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

export const usePareStore = create<PareState>((set, get) => ({
  tab: "chat",
  setTab: (tab) => set({ tab }),
  modelsSubTab: "local",
  setModelsSubTab: (modelsSubTab) => set({ modelsSubTab }),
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
  localModels: [],
  recommendations: [],
  runtime: DEFAULT_RUNTIME,
  runtimeLoading: false,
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
  setSetupWizardOpen: (open) => set({ setupWizardOpen: open }),

  appVersion: "1.0.0",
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
        api.getHfRecommendations(),
      ]).then(([localModels, recommendations]) =>
        set((s) => ({
          localModels,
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
      const [localModels, recommendations, setupStatus] = await Promise.all([
        api.listLocalModels(),
        api.getHfRecommendations(),
        api.getSetupStatus(),
      ]);
      set({ localModels, recommendations, setupStatus });
    } finally {
      set({ rescanningModels: false });
    }
  },

  refreshAfterSetup: async () => {
    const [setupStatus, hardware, localModels, recommendations] = await Promise.all([
      api.getSetupStatus(),
      api.getHardwareSnapshot(),
      api.listLocalModels(),
      api.getHfRecommendations(),
    ]);
    set({ setupStatus, hardware, localModels, recommendations });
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
    try {
      await api.benchmarkDriveSpeed();
      const hardware = await api.getHardwareSnapshot();
      set({ hardware });
    } catch (e) {
      set({ errorBanner: String(e) });
    }
  },

  startLlm: async (modelPath) => {
    set({ runtimeLoading: true, runtimeError: null, errorBanner: null });
    try {
      const runtime = await api.startLlmModel(modelPath);
      const logs = await api.getRuntimeLogs();
      set({ runtime, logs, runtimeLoading: false });
    } catch (e) {
      const logs = await api.getRuntimeLogs().catch(() => []);
      set({
        runtimeLoading: false,
        runtimeError: String(e),
        errorBanner: String(e),
        logs,
      });
    }
  },

  startSd: async (modelPath) => {
    set({ runtimeLoading: true, runtimeError: null, errorBanner: null });
    try {
      const runtime = await api.startSdModel(modelPath);
      const logs = await api.getRuntimeLogs();
      set({ runtime, logs, runtimeLoading: false });
    } catch (e) {
      const logs = await api.getRuntimeLogs().catch(() => []);
      set({
        runtimeLoading: false,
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
      set({ runtime, logs, runtimeLoading: false, isGenerating: false });
    } catch (e) {
      set({ runtimeLoading: false, errorBanner: String(e) });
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
    set({ isGeneratingImage: true, errorBanner: null });
    try {
      const rec = await api.generateImage({ ...req, incognito: isIncognito });
      if (isIncognito) {
        set((s) => ({
          incognitoImages: s.incognito ? [rec, ...s.incognitoImages] : [],
          isGeneratingImage: false,
        }));
      } else {
        set((s) => ({
          generatedImages: [rec, ...s.generatedImages],
          isGeneratingImage: false,
        }));
      }
    } catch (e) {
      set({ isGeneratingImage: false, errorBanner: String(e) });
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
