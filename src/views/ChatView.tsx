import {
  ArrowCounterClockwise,
  CheckCircle,
  CircleNotch,
  Detective,
  FileText,
  Flame,
  Globe,
  PaperPlaneRight,
  Paperclip,
  Play,
  Plus,
  SlidersHorizontal,
  Stop,
  Trash,
  X,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { FitBadge } from "../components/FitBadge";
import { MessageBubble } from "../components/MessageBubble";
import { Select } from "../components/Select";
import { formatBytes, formatMb } from "../lib/format";
import { useLoadingEta } from "../lib/useLoadingEta";
import { usePareStore } from "../store/usePareStore";
import type { AttachedFile, HardwareConfig } from "../types/pare";

const TEXT_EXTENSIONS = new Set([
  "txt", "md", "markdown", "json", "csv", "tsv", "py", "js", "jsx", "ts", "tsx",
  "rs", "html", "htm", "css", "scss", "xml", "yaml", "yml", "toml", "ini", "cfg",
  "log", "sql", "sh", "bash", "bat", "ps1", "c", "h", "cpp", "hpp", "java", "go",
  "rb", "php", "env", "gitignore",
]);

const MAX_TEXT_FILE_BYTES = 512 * 1024;

function isTextLikeFile(file: File): boolean {
  if (file.type.startsWith("text/")) return true;
  if (file.type === "application/json" || file.type === "application/xml") return true;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return TEXT_EXTENSIONS.has(ext);
}

export function ChatView() {
  const conversations = usePareStore((s) => s.conversations);
  const activeId = usePareStore((s) => s.activeConversationId);
  const persistentMessages = usePareStore((s) => s.messages);
  const incognito = usePareStore((s) => s.incognito);
  const incognitoMessages = usePareStore((s) => s.incognitoMessages);
  const burnIncognitoSession = usePareStore((s) => s.burnIncognitoSession);
  const isGenerating = usePareStore((s) => s.isGenerating);
  const streamingText = usePareStore((s) => s.streamingText);
  const streamingReasoning = usePareStore((s) => s.streamingReasoning);
  const liveTps = usePareStore((s) => s.liveTps);
  const liveToolStatus = usePareStore((s) => s.liveToolStatus);
  const liveSources = usePareStore((s) => s.liveSources);
  const lastMessageSources = usePareStore((s) => s.lastMessageSources);
  const runtime = usePareStore((s) => s.runtime);
  const runtimeLoading = usePareStore((s) => s.runtimeLoading);
  const bootstrapping = usePareStore((s) => s.bootstrapping);
  const bootstrapStatus = usePareStore((s) => s.bootstrapStatus);
  const logs = usePareStore((s) => s.logs);
  const localModels = usePareStore((s) => s.localModels);
  const hardware = usePareStore((s) => s.hardware);
  const rescanningModels = usePareStore((s) => s.rescanningModels);
  const refreshModelsAndCatalog = usePareStore((s) => s.refreshModelsAndCatalog);
  const chatParams = usePareStore((s) => s.chatParams);
  const setChatParams = usePareStore((s) => s.setChatParams);
  const setErrorBanner = usePareStore((s) => s.setErrorBanner);

  const selectConversation = usePareStore((s) => s.selectConversation);
  const newConversation = usePareStore((s) => s.newConversation);
  const removeConversation = usePareStore((s) => s.removeConversation);
  const sendMessage = usePareStore((s) => s.sendMessage);
  const retryLastMessage = usePareStore((s) => s.retryLastMessage);
  const stopChat = usePareStore((s) => s.stopChat);
  const startLlm = usePareStore((s) => s.startLlm);
  const stopEngine = usePareStore((s) => s.stopEngine);
  const saveHardwareConfig = usePareStore((s) => s.saveHardwareConfig);
  const openLightbox = usePareStore((s) => s.openLightbox);
  const openModelsDiscover = usePareStore((s) => s.openModelsDiscover);

  const [input, setInput] = useState("");
  const [attachedImages, setAttachedImages] = useState<string[]>([]);
  const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
  const [paramsOpen, setParamsOpen] = useState(false);
  const [selectedModelPath, setSelectedModelPath] = useState<string>("");

  const llmReady =
    runtime.running &&
    runtime.ready &&
    runtime.engine === "llama" &&
    !runtimeLoading;
  const isEngineLoading = runtimeLoading || (runtime.running && !runtime.ready);
  const loadEta = useLoadingEta();
  const llmModels = localModels.filter((m) => m.kind !== "image");
  const activeModelPath =
    selectedModelPath && llmModels.some((m) => m.path === selectedModelPath)
      ? selectedModelPath
      : runtime.engine === "llama" &&
        runtime.model_path &&
        llmModels.some((m) => m.path === runtime.model_path)
      ? runtime.model_path
      : llmModels[0]?.path || "";
  const chosenModel = llmModels.find((m) => m.path === activeModelPath);
  const chatBackendPref = hardware?.config.backend ?? "auto";
  const hasLlamaCuda = Boolean(hardware?.detected.cuda_runtime_available);
  const hasLlamaVulkan = Boolean(hardware?.detected.vulkan_runtime_available);
  const recentLogs = logs.slice(-4);
  const messages = incognito ? incognitoMessages : persistentMessages;

  const handleChatBackendChange = async (val: string) => {
    if (!hardware) return;
    const next = val as HardwareConfig["backend"];
    await saveHardwareConfig({ ...hardware.config, backend: next });
    if (runtime.running && runtime.engine === "llama" && runtime.model_path) {
      await startLlm(runtime.model_path);
    }
  };

  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, streamingText, streamingReasoning, liveToolStatus]);

  const handleFiles = (fileList: FileList | File[] | null) => {
    if (!fileList) return;
    const files = Array.from(fileList);
    for (const file of files) {
      if (file.type.startsWith("image/")) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            setAttachedImages((prev) => [...prev, reader.result as string]);
          }
        };
        reader.readAsDataURL(file);
      } else if (isTextLikeFile(file)) {
        if (file.size > MAX_TEXT_FILE_BYTES) {
          setErrorBanner(
            `"${file.name}" is too large (${formatBytes(file.size)}). Text and code files up to 512 KB are supported.`
          );
          continue;
        }
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            setAttachedFiles((prev) => [
              ...prev,
              { name: file.name, size: file.size, content: reader.result as string },
            ]);
          }
        };
        reader.readAsText(file);
      } else {
        setErrorBanner(
          `"${file.name}" is not supported yet. Attach images or text/code files (.txt, .md, .csv, .json, .py, .ts, etc.).`
        );
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const dt = e.clipboardData;
    if (!dt) return;

    const collected: File[] = [];
    if (dt.files && dt.files.length > 0) {
      collected.push(...Array.from(dt.files));
    } else if (dt.items) {
      for (const item of Array.from(dt.items)) {
        if (item.kind === "file") {
          const f = item.getAsFile();
          if (f) collected.push(f);
        }
      }
    }

    if (collected.length > 0) {
      e.preventDefault();
      handleFiles(collected);
    }
  };

  const handleSend = async () => {
    if (!llmReady || isGenerating) return;
    const trimmed = input.trim();
    if (!trimmed && attachedImages.length === 0 && attachedFiles.length === 0) return;

    const filePrefix = attachedFiles
      .map((f) => `<<<FILE:${f.name}>>>\n${f.content}\n<<<END_FILE>>>`)
      .join("\n\n");
    const combinedText = [filePrefix, trimmed].filter(Boolean).join("\n\n");
    const imgs = [...attachedImages];

    setInput("");
    setAttachedImages([]);
    setAttachedFiles([]);
    await sendMessage(combinedText, imgs);
  };

  return (
    <div className="flex h-full min-h-0">
      {/* Left Conversation & Model Sidebar */}
      <aside className="w-[264px] shrink-0 bg-[var(--bg-panel)] border-r border-[var(--border-default)] flex flex-col">
        {/* Chat Model & Engine Selector */}
        <div className="p-3 border-b border-[var(--border-default)] space-y-2.5">
          <div className="space-y-1.5">
            <label
              htmlFor="chat-model-select"
              className="block text-[11px] font-medium text-[var(--text-secondary)]"
            >
              Chat model
            </label>
            <Select
              id="chat-model-select"
              ariaLabel="Chat model"
              value={activeModelPath}
              onChange={setSelectedModelPath}
              options={llmModels.map((m) => ({
                value: m.path,
                label: m.name,
                tag: m.kind === "vision" ? "Vision" : undefined,
                meta: formatBytes(m.size_bytes + m.mmproj_size_bytes),
              }))}
              placeholder={
                bootstrapping && llmModels.length === 0
                  ? "Scanning drive..."
                  : "No chat models"
              }
              disabled={bootstrapping || isEngineLoading || llmModels.length === 0}
              buttonClassName="!h-8 !text-xs"
              menuWidthClass="w-72"
            />
          </div>

          {chosenModel && (
            <div className="flex items-center justify-between gap-2">
              <FitBadge fit={chosenModel.fit} compact />
              {isEngineLoading ? (
                <button
                  onClick={stopEngine}
                  className="h-7 px-2.5 rounded-md bg-[var(--status-warn-soft)] border border-[var(--status-warn-border)] text-[var(--status-warn-text)] text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <CircleNotch size={11} className="animate-spin" />
                  Cancel
                </button>
              ) : llmReady && runtime.model_path === chosenModel.path ? (
                <button
                  onClick={stopEngine}
                  className="h-7 px-2.5 rounded-md bg-[var(--status-err-soft)] border border-[var(--status-err-border)] text-[var(--status-err-text)] text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Stop size={11} weight="fill" />
                  Stop
                </button>
              ) : (
                <button
                  onClick={() => startLlm(chosenModel.path)}
                  disabled={runtimeLoading}
                  className="h-7 px-2.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50 transition-colors duration-150"
                >
                  <Play size={10} weight="fill" />
                  {llmReady ? "Switch" : "Start"}
                </button>
              )}
            </div>
          )}

          <div className="space-y-1">
            <label
              htmlFor="chat-engine-select"
              className="block text-[11px] font-medium text-[var(--text-secondary)]"
            >
              Chat engine
            </label>
            <Select
              id="chat-engine-select"
              ariaLabel="Chat engine"
              value={chatBackendPref}
              onChange={handleChatBackendChange}
              disabled={isEngineLoading || isGenerating}
              buttonClassName="!h-8 !text-xs"
              options={[
                { value: "auto", label: "Automatic (best)" },
                {
                  value: "cuda",
                  label: hasLlamaCuda ? "NVIDIA CUDA" : "NVIDIA CUDA (missing)",
                  disabled: !hasLlamaCuda,
                },
                {
                  value: "vulkan",
                  label: hasLlamaVulkan
                    ? "Universal Vulkan"
                    : "Universal Vulkan (missing)",
                  disabled: !hasLlamaVulkan,
                },
                { value: "cpu", label: "CPU only" },
              ]}
            />
          </div>
        </div>

        {incognito ? (
          <div className="p-3.5 space-y-3">
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-1.5 font-medium text-[var(--status-warn-text)]">
                <Detective size={14} weight="fill" />
                Private mode active
              </div>
              <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                Chats stay in RAM only. Nothing writes to your USB drive or this PC.
              </p>
            </div>
            <div className="pt-2 border-t border-[var(--border-soft)]">
              <button
                onClick={burnIncognitoSession}
                className="w-full h-8 px-2.5 rounded-md hover:bg-[var(--status-err-soft)] text-xs font-medium text-[var(--status-err-text)] flex items-center gap-2 cursor-pointer transition-colors duration-150"
              >
                <Flame size={13} weight="fill" />
                Clear session now
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="p-2 border-b border-[var(--border-soft)]">
              <button
                onClick={newConversation}
                className="w-full h-8 px-2.5 rounded-md hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-2 cursor-pointer transition-colors duration-150"
              >
                <Plus size={14} weight="bold" className="text-[var(--accent)]" />
                New chat
              </button>
            </div>

            <div className="px-3.5 pt-3 pb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
              Saved on drive
            </div>

            <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
              {conversations.length === 0 ? (
                <div className="px-2.5 py-6 text-xs text-[var(--text-muted)] leading-relaxed">
                  Your saved conversations appear here, stored inside your portable drive.
                </div>
              ) : (
                conversations.map((conv) => {
                  const active = conv.id === activeId;
                  return (
                    <div
                      key={conv.id}
                      className={`group rounded-md text-xs flex items-center justify-between gap-1 px-2 py-1.5 transition-colors duration-150 ${
                        active
                          ? "bg-[var(--bg-subtle)] text-[var(--text-primary)] font-medium"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/60"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => selectConversation(conv.id)}
                        className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer rounded"
                      >
                        <span className="truncate">{conv.title}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeConversation(conv.id)}
                        aria-label={`Delete ${conv.title}`}
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-[var(--text-muted)] hover:text-[var(--status-err-text)] cursor-pointer shrink-0 p-0.5 rounded"
                        title="Delete chat"
                      >
                        <Trash size={12} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </aside>

      {/* Main Editorial Chat Canvas */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[var(--bg-canvas)]">
        {isEngineLoading && messages.length > 0 && (
          <div className="shrink-0 bg-[var(--bg-panel)] border-b border-[var(--border-default)]">
            <div className="px-5 py-1.5 flex items-center justify-between gap-2 text-xs text-[var(--status-warn-text)]">
              <div className="flex items-center gap-2 min-w-0">
                <CircleNotch size={13} className="animate-spin shrink-0" />
                <span className="truncate">
                  Loading {loadEta.modelName ?? "AI model"} into memory...
                </span>
              </div>
              {loadEta.etaLabel && (
                <span className="font-mono tabular-nums text-[11px] shrink-0">
                  {loadEta.etaLabel}
                </span>
              )}
            </div>
            <div className="h-[2px] w-full bg-[var(--bg-subtle)] overflow-hidden">
              {loadEta.progressPct !== null ? (
                <div
                  className="h-full bg-[var(--status-warn)] transition-all duration-300"
                  style={{ width: `${loadEta.progressPct}%` }}
                />
              ) : (
                <div className="h-full bg-[var(--status-warn)] pare-progress-indeterminate" />
              )}
            </div>
          </div>
        )}

        {/* Scrollable Editorial Column */}
        <div
          ref={scrollRef}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (llmReady) {
              handleFiles(e.dataTransfer.files);
            }
          }}
          className="flex-1 overflow-y-auto px-6 py-6"
        >
          <div className="max-w-[740px] mx-auto w-full h-full flex flex-col">
            {bootstrapping && messages.length === 0 && !llmReady ? (
              <div className="my-auto py-8 flex items-center justify-center">
                <div className="max-w-md w-full bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-6 space-y-4">
                  <div className="flex items-center gap-3">
                    <CircleNotch
                      size={20}
                      className="animate-spin text-[var(--accent)] shrink-0"
                    />
                    <div>
                      <h2 className="text-[16px] font-medium text-[var(--text-primary)]">
                        Starting up PARE
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Checking your portable drive and computer hardware...
                      </p>
                    </div>
                  </div>

                  <div className="border-t border-[var(--border-soft)] divide-y divide-[var(--border-soft)] text-xs">
                    {[
                      { key: "isolation", label: "Setting up private .pare folder" },
                      { key: "hardware", label: "Checking GPU and memory" },
                      { key: "models", label: "Scanning AI models on drive" },
                      { key: "sessions", label: "Loading saved chats" },
                    ].map((item) => {
                      const done =
                        bootstrapStatus[item.key as keyof typeof bootstrapStatus];
                      return (
                        <div
                          key={item.key}
                          className="flex items-center justify-between py-2.5"
                        >
                          <span
                            className={
                              done
                                ? "text-[var(--text-primary)]"
                                : "text-[var(--text-secondary)]"
                            }
                          >
                            {item.label}
                          </span>
                          {done ? (
                            <CheckCircle
                              size={15}
                              weight="fill"
                              className="text-[var(--status-ok)] shrink-0"
                            />
                          ) : (
                            <CircleNotch
                              size={13}
                              className="animate-spin text-[var(--accent)] shrink-0"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : isEngineLoading && messages.length === 0 ? (
              <div className="my-auto py-8 flex items-center justify-center">
                <div className="max-w-lg w-full bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-6 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <CircleNotch
                        size={20}
                        className="animate-spin text-[var(--status-warn)] shrink-0"
                      />
                      <div className="min-w-0">
                        <h2 className="text-[16px] font-medium text-[var(--text-primary)] truncate">
                          Loading {loadEta.modelName ?? "AI model"}
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Preparing weights in memory. Chatting unlocks automatically when ready.
                        </p>
                      </div>
                    </div>
                    {loadEta.etaLabel && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--status-warn-soft)] text-[var(--status-warn-text)] font-mono tabular-nums text-[11px] font-medium shrink-0">
                        {loadEta.etaLabel}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="h-[3px] w-full rounded-full bg-[var(--bg-strong)] overflow-hidden">
                      {loadEta.progressPct !== null ? (
                        <div
                          className="h-full bg-[var(--status-warn)] transition-all duration-300"
                          style={{ width: `${loadEta.progressPct}%` }}
                        />
                      ) : (
                        <div className="h-full bg-[var(--status-warn)] pare-progress-indeterminate" />
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                      <span>{loadEta.elapsedSecs}s elapsed</span>
                      <span>
                        {loadEta.readMbps !== null
                          ? `USB speed ${loadEta.readMbps.toFixed(0)} MB/s`
                          : "Estimating load speed..."}
                      </span>
                    </div>
                  </div>

                  <div className="text-xs font-mono tabular-nums text-[var(--text-secondary)] flex flex-wrap gap-3">
                    {runtime.backend_used !== "none" && (
                      <span>Engine: {runtime.backend_used}</span>
                    )}
                    {runtime.ngl_used !== null && (
                      <span>GPU layers: {runtime.ngl_used}</span>
                    )}
                    {runtime.ctx_size !== null && (
                      <span>Context: {runtime.ctx_size}</span>
                    )}
                  </div>

                  {recentLogs.length > 0 && (
                    <div className="bg-[var(--bg-panel)] border border-[var(--border-soft)] rounded-lg p-3 font-mono text-[11px] text-[var(--text-secondary)] space-y-1 max-h-32 overflow-y-auto">
                      {recentLogs.map((line, i) => (
                        <div key={i} className="truncate">
                          {line}
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    Large models read from a USB drive can take 10 to 45 seconds on first warm-up.
                  </p>
                </div>
              </div>
            ) : !llmReady && messages.length === 0 ? (
              <div className="my-auto py-8 flex items-center justify-center">
                <div className="max-w-lg w-full bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-6 space-y-5">
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="text-[22px] font-normal tracking-[-0.015em] leading-snug text-[var(--text-primary)]">
                        Pick an AI model on your drive
                      </h2>
                      <button
                        onClick={() => refreshModelsAndCatalog()}
                        disabled={rescanningModels}
                        title="Recheck free RAM and VRAM budget"
                        className="shrink-0 h-7 px-2.5 rounded-lg bg-[var(--bg-panel)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors duration-150"
                      >
                        <ArrowCounterClockwise
                          size={12}
                          className={rescanningModels ? "animate-spin text-[var(--accent)]" : ""}
                        />
                        {rescanningModels ? "Checking..." : "Refresh"}
                      </button>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      Runs locally on this computer without installing software or leaving traces behind.
                    </p>
                    {hardware && (
                      <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] pt-0.5">
                        {hardware.effective.active_backend !== "cpu"
                          ? `Live budget: ${formatMb(hardware.effective.vram_free_mb)} free VRAM · ${formatMb(hardware.effective.ram_available_mb)} free RAM`
                          : `Live budget: ${formatMb(hardware.effective.ram_available_mb)} free RAM (CPU)`}
                      </div>
                    )}
                  </div>

                  {llmModels.length > 0 ? (
                    <div className="space-y-3">
                      <div className="rounded-lg border border-[var(--border-default)] divide-y divide-[var(--border-soft)] overflow-hidden">
                        {llmModels.map((m) => (
                          <div
                            key={m.path}
                            className="px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-[var(--bg-panel)] transition-colors duration-150"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                                  {m.name}
                                </span>
                                {m.kind === "vision" && (
                                  <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[10.5px] font-medium">
                                    Vision
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2.5 text-xs">
                                <span className="font-mono tabular-nums text-[var(--text-muted)]">
                                  {formatBytes(m.size_bytes + m.mmproj_size_bytes)}
                                </span>
                                <FitBadge fit={m.fit} compact />
                              </div>
                            </div>

                            <button
                              onClick={() => startLlm(m.path)}
                              disabled={runtimeLoading}
                              className="shrink-0 h-8 px-3 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-strong)] border border-[var(--border-default)] text-[var(--text-primary)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors duration-150"
                            >
                              <Play size={11} weight="fill" className="text-[var(--accent)]" />
                              Start
                            </button>
                          </div>
                        ))}
                      </div>

                      <button
                        onClick={openModelsDiscover}
                        className="w-full h-8 rounded-lg hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors duration-150"
                      >
                        Download more models from Hugging Face
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={openModelsDiscover}
                      className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-medium cursor-pointer transition-colors duration-150"
                    >
                      Download models from Hugging Face
                    </button>
                  )}
                </div>
              </div>
            ) : messages.length === 0 && !isGenerating ? (
              <div className="my-auto py-8 flex items-center justify-center text-center">
                <div className="space-y-1.5 max-w-md">
                  <h2 className="text-[22px] font-normal tracking-[-0.015em] text-[var(--text-primary)]">
                    {runtime.model_name} is ready
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {runtime.is_vision
                      ? "Ask anything, paste images (Ctrl+V), drop code or text files, or enable Web: Auto below."
                      : "Ask anything, drop text or code files, or enable Web: Auto below."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-5 pb-2">
                {messages.map((m, idx) => {
                  const isLastAssistant =
                    !isGenerating &&
                    m.role === "assistant" &&
                    idx === messages.length - 1;
                  return (
                    <MessageBubble
                      key={m.id}
                      role={m.role}
                      content={m.content}
                      reasoning={m.reasoning}
                      images={m.images}
                      tokensPerSec={m.tokens_per_sec}
                      completionTokens={m.completion_tokens}
                      sources={
                        m.sources && m.sources.length > 0
                          ? m.sources
                          : lastMessageSources[m.id] ?? []
                      }
                      onRetry={
                        isLastAssistant && llmReady ? retryLastMessage : undefined
                      }
                    />
                  );
                })}

                {isGenerating && (
                  <MessageBubble
                    role="assistant"
                    content={streamingText}
                    reasoning={streamingReasoning || null}
                    tokensPerSec={liveTps}
                    toolStatus={liveToolStatus}
                    sources={liveSources}
                    isStreaming
                  />
                )}
              </div>
            )}
          </div>
        </div>

        {/* Single Unified Composer */}
        <div className="shrink-0 px-6 pb-4 pt-2 bg-[var(--bg-canvas)]">
          <div className="max-w-[740px] mx-auto w-full rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] focus-within:border-[var(--border-strong)] transition-colors duration-150">
            {(attachedImages.length > 0 || attachedFiles.length > 0) && (
              <div className="px-3.5 pt-3 pb-1 space-y-2 border-b border-[var(--border-soft)]">
                {attachedImages.length > 0 && !runtime.is_vision && (
                  <div className="text-xs text-[var(--status-warn-text)]">
                    Note: The loaded model is text-only. Switch to a Vision model to analyze images.
                  </div>
                )}

                <div className="flex flex-wrap gap-2 items-center pb-2">
                  {attachedImages.map((src, i) => (
                    <div key={`img-${i}`} className="relative group">
                      <button
                        type="button"
                        onClick={() =>
                          openLightbox(
                            attachedImages.map((imgSrc, idx) => ({
                              src: imgSrc,
                              alt: `Attachment ${idx + 1}`,
                              filename: `attachment-${idx + 1}.png`,
                            })),
                            i
                          )
                        }
                        aria-label={`Preview attached image ${i + 1}`}
                        className="block rounded-lg overflow-hidden border border-[var(--border-default)] cursor-zoom-in"
                      >
                        <img
                          src={src}
                          alt={`Pasted preview ${i + 1}`}
                          className="h-14 w-14 object-cover"
                        />
                      </button>
                      <button
                        onClick={() =>
                          setAttachedImages((prev) =>
                            prev.filter((_, idx) => idx !== i)
                          )
                        }
                        aria-label="Remove attached image"
                        className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[var(--status-err)] text-white flex items-center justify-center cursor-pointer"
                      >
                        <X size={10} weight="bold" />
                      </button>
                    </div>
                  ))}

                  {attachedFiles.map((f, i) => (
                    <div
                      key={`file-${i}`}
                      className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[var(--bg-panel)] border border-[var(--border-default)] text-xs font-mono text-[var(--text-primary)]"
                    >
                      <FileText size={13} className="text-[var(--text-muted)] shrink-0" />
                      <span className="max-w-[180px] truncate">{f.name}</span>
                      <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                        {formatBytes(f.size)}
                      </span>
                      <button
                        onClick={() =>
                          setAttachedFiles((prev) =>
                            prev.filter((_, idx) => idx !== i)
                          )
                        }
                        aria-label={`Remove ${f.name}`}
                        className="text-[var(--text-muted)] hover:text-[var(--status-err-text)] cursor-pointer"
                      >
                        <X size={12} weight="bold" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={
                llmReady
                  ? runtime.is_vision
                    ? "Ask anything, paste images or files (Ctrl+V), or paste a link..."
                    : "Ask anything, paste files (Ctrl+V), or paste a link..."
                  : isEngineLoading
                  ? "Loading AI model into memory, please wait..."
                  : "Start a chat model from the left panel first..."
              }
              disabled={!llmReady}
              rows={2}
              className="w-full min-h-[52px] max-h-40 resize-none bg-transparent disabled:bg-[var(--bg-panel)] rounded-t-xl px-4 pt-3 pb-1 text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />

            <div className="px-3 pb-2.5 pt-1 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.txt,.md,.json,.csv,.py,.js,.jsx,.ts,.tsx,.rs,.html,.css,.xml,.yaml,.yml,.toml,.log,.sql,.sh,.bat,.c,.cpp,.h,.java,.go"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleFiles(e.target.files);
                    e.target.value = "";
                  }}
                />

                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!llmReady}
                  title="Attach image or text/code file (or paste with Ctrl+V)"
                  aria-label="Attach image or file"
                  className="h-7 px-2 rounded-md hover:bg-[var(--bg-subtle)] disabled:text-[var(--text-disabled)] disabled:pointer-events-none inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors duration-150"
                >
                  <Paperclip size={14} />
                  <span className="hidden sm:inline">Attach</span>
                </button>

                <button
                  onClick={() =>
                    setChatParams({ web_search: !chatParams.web_search })
                  }
                  title={
                    chatParams.web_search
                      ? "Web Auto is ON: searches online only when needed for live info"
                      : "Web is OFF: strictly offline answers using only your local AI"
                  }
                  className={`h-7 px-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150 ${
                    chatParams.web_search
                      ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Globe
                    size={14}
                    weight={chatParams.web_search ? "fill" : "regular"}
                    className={
                      chatParams.web_search
                        ? "text-[var(--accent)]"
                        : "text-[var(--text-muted)]"
                    }
                  />
                  <span>{chatParams.web_search ? "Web: Auto" : "Offline"}</span>
                </button>

                <button
                  onClick={() => setParamsOpen((v) => !v)}
                  title="Adjust thinking depth and reply settings"
                  aria-label="Toggle chat settings"
                  className={`h-7 px-2 rounded-md text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150 ${
                    paramsOpen
                      ? "bg-[var(--bg-subtle)] text-[var(--text-primary)] font-medium"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <SlidersHorizontal
                    size={14}
                    className={paramsOpen ? "text-[var(--accent)]" : "text-[var(--text-muted)]"}
                  />
                  <span className="capitalize">
                    Thinking: {chatParams.reasoning_effort}
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 ml-auto">
                {isGenerating ? (
                  <button
                    onClick={stopChat}
                    className="h-7 px-3 rounded-lg bg-[var(--status-err-soft)] border border-[var(--status-err-border)] text-[var(--status-err-text)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
                  >
                    <Stop size={12} weight="fill" />
                    Stop
                  </button>
                ) : (
                  <button
                    onClick={handleSend}
                    disabled={
                      !llmReady ||
                      (!input.trim() &&
                        attachedImages.length === 0 &&
                        attachedFiles.length === 0)
                    }
                    className="h-7 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-[var(--bg-subtle)] disabled:text-[var(--text-disabled)] disabled:pointer-events-none text-[var(--accent-ink)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
                  >
                    <PaperPlaneRight size={13} weight="fill" />
                    Send
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Parameters Inspector */}
      {paramsOpen && (
        <aside className="w-72 shrink-0 bg-[var(--bg-panel)] border-l border-[var(--border-default)] p-4 space-y-5 overflow-y-auto">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border-soft)]">
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              Chat settings
            </h3>
            <button
              onClick={() => setParamsOpen(false)}
              aria-label="Close chat settings"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1 rounded"
            >
              <X size={14} />
            </button>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              Thinking depth
            </span>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-soft)]">
              {(["none", "low", "high", "max"] as const).map((level) => (
                <button
                  key={level}
                  onClick={() => setChatParams({ reasoning_effort: level })}
                  className={`py-1 rounded-md text-xs capitalize cursor-pointer transition-colors duration-150 ${
                    chatParams.reasoning_effort === level
                      ? "bg-[var(--bg-card)] text-[var(--text-primary)] font-medium border border-[var(--border-default)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent"
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>
            <p className="text-[11.5px] text-[var(--text-muted)] leading-relaxed">
              {chatParams.reasoning_effort === "none"
                ? "Instant direct answers with thinking turned off."
                : chatParams.reasoning_effort === "low"
                ? "Quick thinking pass before answering (fast)."
                : chatParams.reasoning_effort === "high"
                ? "Deeper step-by-step reasoning for harder questions."
                : "Unlimited thinking budget for complex math or code."}
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="chat-system-prompt"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Instructions for the AI
            </label>
            <textarea
              id="chat-system-prompt"
              value={chatParams.system_prompt}
              onChange={(e) => setChatParams({ system_prompt: e.target.value })}
              rows={5}
              className="w-full resize-none bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)] leading-relaxed"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <label
                htmlFor="chat-temp"
                className="text-[var(--text-secondary)]"
              >
                Creativity
              </label>
              <span className="font-mono tabular-nums text-[var(--text-primary)]">
                {chatParams.temperature.toFixed(2)}
              </span>
            </div>
            <input
              id="chat-temp"
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={chatParams.temperature}
              onChange={(e) =>
                setChatParams({ temperature: parseFloat(e.target.value) })
              }
              className="pare-range"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <label
                htmlFor="chat-top-p"
                className="text-[var(--text-secondary)]"
              >
                Word variety
              </label>
              <span className="font-mono tabular-nums text-[var(--text-primary)]">
                {chatParams.top_p.toFixed(2)}
              </span>
            </div>
            <input
              id="chat-top-p"
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={chatParams.top_p}
              onChange={(e) =>
                setChatParams({ top_p: parseFloat(e.target.value) })
              }
              className="pare-range"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <label
                htmlFor="chat-max-tokens"
                className="text-[var(--text-secondary)]"
              >
                Max reply length
              </label>
              <span className="font-mono tabular-nums text-[var(--text-primary)]">
                {chatParams.max_tokens} tok
              </span>
            </div>
            <input
              id="chat-max-tokens"
              type="range"
              min={256}
              max={8192}
              step={256}
              value={chatParams.max_tokens}
              onChange={(e) =>
                setChatParams({ max_tokens: parseInt(e.target.value, 10) })
              }
              className="pare-range"
            />
          </div>
        </aside>
      )}
    </div>
  );
}
