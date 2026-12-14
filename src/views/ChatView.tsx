import {
  Brain,
  CheckCircle,
  CircleNotch,
  Detective,
  Eye,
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
import { formatBytes } from "../lib/format";
import { usePareStore } from "../store/usePareStore";
import type { AttachedFile } from "../types/pare";

const TEXT_EXTENSIONS = new Set([
  "txt", "md", "markdown", "json", "csv", "tsv", "py", "js", "jsx", "ts", "tsx",
  "rs", "html", "htm", "css", "scss", "xml", "yaml", "yml", "toml", "ini", "cfg",
  "log", "sql", "sh", "bash", "bat", "ps1", "c", "h", "cpp", "hpp", "java", "go",
  "rb", "php", "env", "gitignore",
]);

const MAX_TEXT_FILE_BYTES = 512 * 1024; // 512 KB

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
  const toggleIncognito = usePareStore((s) => s.toggleIncognito);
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
  const openModelsDiscover = usePareStore((s) => s.openModelsDiscover);

  const [input, setInput] = useState("");
  const [attachedImages, setAttachedImages] = useState<string[]>([]);
  const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
  const [paramsOpen, setParamsOpen] = useState(false);

  const llmReady =
    runtime.running &&
    runtime.ready &&
    runtime.engine === "llama" &&
    !runtimeLoading;
  const isEngineLoading = runtimeLoading || (runtime.running && !runtime.ready);
  const llmModels = localModels.filter((m) => m.kind !== "image");
  const recentLogs = logs.slice(-4);
  const messages = incognito ? incognitoMessages : persistentMessages;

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
            `"${file.name}" is too large (${formatBytes(file.size)}). Text & code files up to 512 KB are supported.`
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
          `"${file.name}" isn't supported yet. Attach images or text/code files (.txt, .md, .csv, .json, .py, .ts, etc.).`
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
      {/* Left Conversation Drawer */}
      <aside className="w-[248px] shrink-0 bg-[var(--bg-panel)] border-r border-[var(--border-subtle)] flex flex-col">
        {incognito ? (
          <div className="p-3.5 space-y-3">
            <div className="p-3.5 rounded-xl bg-[var(--ochre-soft)] border border-[var(--ochre-border)] space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ochre-text)]">
                <Detective size={15} weight="fill" />
                Private mode active
              </div>
              <p className="text-[11.5px] text-[var(--text-primary)] leading-relaxed">
                Chats stay purely in RAM. Nothing is saved to your USB drive or
                this computer.
              </p>
            </div>
            <button
              onClick={burnIncognitoSession}
              className="w-full h-9 rounded-lg bg-[var(--danger-soft)] hover:bg-[rgba(224,90,90,0.24)] border border-[var(--danger-border)] text-xs font-medium text-[var(--danger-text)] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Flame size={14} weight="fill" />
              Clear chat now
            </button>
          </div>
        ) : (
          <>
            <div className="p-3 border-b border-[var(--border-subtle)] space-y-2">
              <button
                onClick={newConversation}
                className="w-full h-9 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-control-hover)] border border-[var(--border-default)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus size={14} weight="bold" className="text-[var(--accent)]" />
                New chat
              </button>
              <button
                onClick={toggleIncognito}
                className="w-full h-8 rounded-lg bg-[var(--ochre-soft)] hover:bg-[rgba(217,164,65,0.22)] border border-[var(--ochre-border)] text-xs font-medium text-[var(--ochre-text)] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Detective size={14} weight="fill" />
                Incognito chat
              </button>
            </div>

            <div className="px-3 pt-3 pb-1 text-[11px] font-medium text-[var(--text-muted)]">
              Saved on USB
            </div>

            <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-1">
              {conversations.length === 0 ? (
                <div className="px-3 py-6 text-center text-xs text-[var(--text-muted)] leading-relaxed">
                  Conversations stay stored on your USB drive — zero host trace.
                </div>
              ) : (
                conversations.map((conv) => {
                  const active = conv.id === activeId;
                  return (
                    <div
                      key={conv.id}
                      className={`group rounded-lg text-xs flex items-center justify-between gap-1 px-1.5 py-1 transition-colors border ${
                        active
                          ? "bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--accent-border)] font-medium"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)]/60 border-transparent"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => selectConversation(conv.id)}
                        className="flex-1 min-w-0 flex items-center gap-2 px-1.5 py-1 text-left cursor-pointer rounded"
                      >
                        {active && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" />
                        )}
                        <span className="truncate">{conv.title}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeConversation(conv.id)}
                        aria-label={`Delete ${conv.title}`}
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-[var(--text-muted)] hover:text-[var(--danger-text)] cursor-pointer shrink-0 p-1 rounded"
                        title="Delete chat"
                      >
                        <Trash size={13} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </aside>

      {/* Main Chat Canvas */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[var(--bg-canvas)]">
        {incognito && (
          <div className="shrink-0 px-5 py-2 bg-[var(--ochre-soft)] border-b border-[var(--ochre-border)] flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[var(--ochre-text)]">
              <Detective size={15} weight="fill" className="shrink-0" />
              <span>
                Private Mode — Temporary RAM only. Nothing is written to your USB
                or this computer.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={burnIncognitoSession}
                className="px-2.5 py-1 rounded-md bg-[var(--danger-soft)] hover:bg-[rgba(224,90,90,0.24)] border border-[var(--danger-border)] text-[var(--danger-text)] text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Flame size={12} weight="fill" />
                Clear Now
              </button>
              <button
                onClick={toggleIncognito}
                className="px-2.5 py-1 rounded-md bg-[var(--bg-card)] hover:bg-[var(--bg-control-hover)] border border-[var(--border-default)] text-[var(--text-primary)] text-xs cursor-pointer transition-colors"
              >
                Turn Off
              </button>
            </div>
          </div>
        )}

        {isEngineLoading && messages.length > 0 && (
          <div className="shrink-0 bg-[var(--bg-panel)] border-b border-[var(--ochre-border)]">
            <div className="px-5 py-2 flex items-center gap-2 text-xs text-[var(--ochre-text)]">
              <CircleNotch size={14} className="animate-spin shrink-0" />
              <span>
                Loading {runtime.model_name ?? "AI model"} into memory...
              </span>
            </div>
            <div className="h-[2px] w-full bg-[var(--bg-canvas)] overflow-hidden">
              <div className="h-full bg-[var(--ochre)] pare-progress-indeterminate" />
            </div>
          </div>
        )}

        {/* Scrollable Message & Empty-State Column */}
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
          <div className="max-w-[780px] mx-auto w-full h-full flex flex-col">
            {bootstrapping && messages.length === 0 && !llmReady ? (
              <div className="my-auto py-8 flex items-center justify-center">
                <div className="max-w-md w-full bg-[var(--bg-panel)] border border-[var(--border-default)] rounded-2xl p-6 space-y-4 shadow-[var(--shadow-elevated)]">
                  <div className="flex items-center gap-3">
                    <CircleNotch
                      size={22}
                      className="animate-spin text-[var(--spruce)] shrink-0"
                    />
                    <div>
                      <h2 className="text-base font-semibold text-[var(--text-primary)]">
                        Starting up PARE
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Checking your USB drive and computer specs...
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] text-xs">
                    {[
                      { key: "isolation", label: "Setting up private USB folder" },
                      { key: "hardware", label: "Checking GPU & memory" },
                      { key: "models", label: "Finding AI models on drive" },
                      { key: "sessions", label: "Loading saved chats" },
                    ].map((item) => {
                      const done =
                        bootstrapStatus[item.key as keyof typeof bootstrapStatus];
                      return (
                        <div
                          key={item.key}
                          className="flex items-center justify-between px-3.5 py-2.5"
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
                              className="text-[var(--spruce)] shrink-0"
                            />
                          ) : (
                            <CircleNotch
                              size={14}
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
                <div className="max-w-lg w-full bg-[var(--bg-panel)] border border-[var(--ochre-border)] rounded-2xl p-6 space-y-4 shadow-[var(--shadow-elevated)]">
                  <div className="flex items-center gap-3">
                    <CircleNotch
                      size={22}
                      className="animate-spin text-[var(--ochre)] shrink-0"
                    />
                    <div>
                      <h2 className="text-base font-semibold text-[var(--text-primary)]">
                        Loading {runtime.model_name ?? "AI model"}
                      </h2>
                      <p className="text-xs text-[var(--ochre-text)]">
                        Preparing weights in memory — chatting unlocks automatically
                      </p>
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
                    <div className="bg-[var(--bg-code)] border border-[var(--border-subtle)] rounded-xl p-3 font-mono text-[11px] text-[var(--text-secondary)] space-y-1 max-h-32 overflow-y-auto">
                      {recentLogs.map((line, i) => (
                        <div key={i} className="truncate">
                          {line}
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    Large models read from a USB drive can take 10–45 seconds on
                    first warm-up.
                  </p>
                </div>
              </div>
            ) : !llmReady && messages.length === 0 ? (
              <div className="my-auto py-8 flex items-center justify-center">
                <div className="max-w-lg w-full bg-[var(--bg-panel)] border border-[var(--border-default)] rounded-2xl p-6 space-y-5 shadow-[var(--shadow-elevated)]">
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-semibold text-[var(--text-primary)] tracking-tight">
                      Pick an AI model on your drive to start chatting
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      Runs directly on this computer’s hardware without installing
                      software or leaving files behind.
                    </p>
                  </div>

                  {llmModels.length > 0 ? (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] divide-y divide-[var(--border-subtle)] overflow-hidden">
                        {llmModels.map((m) => (
                          <div
                            key={m.path}
                            className="p-3.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-card)]/60 transition-colors"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                  {m.name}
                                </span>
                                {m.kind === "vision" && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--spruce-soft)] border border-[var(--spruce-border)] text-[var(--spruce-text)] text-[11px] font-medium">
                                    <Eye size={11} /> Vision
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
                              className="shrink-0 h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                            >
                              <Play size={13} weight="fill" />
                              Start
                            </button>
                          </div>
                        ))}
                      </div>

                      <button
                        onClick={openModelsDiscover}
                        className="w-full h-9 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-control-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--accent-text)] cursor-pointer transition-colors"
                      >
                        Download more models from Hugging Face
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={openModelsDiscover}
                      className="px-4 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Download models from Hugging Face
                    </button>
                  )}
                </div>
              </div>
            ) : messages.length === 0 && !isGenerating ? (
              <div className="my-auto py-8 flex items-center justify-center text-center">
                <div className="space-y-2 max-w-md">
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    {runtime.model_name} is ready
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {runtime.is_vision
                      ? "Ask anything, paste screenshots (Ctrl+V), drop text/code files, or turn on Web Auto below."
                      : "Ask anything, paste or drop text/code files, or turn on Web Auto below."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4 pb-2">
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
                      sources={lastMessageSources[m.id] ?? []}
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

        {/* Unified Floating Composer Card */}
        <div className="shrink-0 px-6 pb-4 pt-2 bg-[var(--bg-canvas)]">
          <div className="max-w-[780px] mx-auto w-full rounded-2xl bg-[var(--bg-card)] border border-[var(--border-default)] focus-within:border-[var(--accent-border)] shadow-[0_10px_28px_-14px_rgba(0,0,0,0.6)] transition-colors">
            {(attachedImages.length > 0 || attachedFiles.length > 0) && (
              <div className="px-3.5 pt-3 pb-1 space-y-2 border-b border-[var(--border-subtle)]">
                {attachedImages.length > 0 && !runtime.is_vision && (
                  <div className="text-xs text-[var(--ochre-text)]">
                    Note: The currently loaded model is text-only. Switch to a
                    Vision model to analyze images.
                  </div>
                )}

                <div className="flex flex-wrap gap-2 items-center pb-2">
                  {attachedImages.map((src, i) => (
                    <div key={`img-${i}`} className="relative group">
                      <img
                        src={src}
                        alt="Pasted preview"
                        className="h-14 w-14 object-cover rounded-lg border border-[var(--border-default)]"
                      />
                      <button
                        onClick={() =>
                          setAttachedImages((prev) =>
                            prev.filter((_, idx) => idx !== i)
                          )
                        }
                        aria-label="Remove attached image"
                        className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[var(--danger)] text-white flex items-center justify-center cursor-pointer"
                      >
                        <X size={10} weight="bold" />
                      </button>
                    </div>
                  ))}

                  {attachedFiles.map((f, i) => (
                    <div
                      key={`file-${i}`}
                      className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-default)] text-xs font-mono text-[var(--text-primary)]"
                    >
                      <FileText size={14} className="text-[var(--spruce)] shrink-0" />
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
                        className="text-[var(--text-muted)] hover:text-[var(--danger-text)] cursor-pointer"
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
                    ? "Ask anything, paste images/files (Ctrl+V), or paste a link..."
                    : "Ask anything, paste files (Ctrl+V), or paste a link..."
                  : isEngineLoading
                  ? "Loading AI model into memory — please wait..."
                  : "Start an AI model from the top bar first..."
              }
              disabled={!llmReady}
              rows={2}
              className="w-full min-h-[54px] max-h-40 resize-none bg-transparent disabled:bg-[var(--bg-panel)] rounded-t-2xl px-4 pt-3 pb-1 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />

            <div className="px-3 pb-2.5 pt-1.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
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
                  title="Attach image or text/code file (or paste directly with Ctrl+V)"
                  aria-label="Attach image or file"
                  className="h-8 px-2.5 rounded-lg bg-[var(--bg-control)] hover:bg-[var(--bg-control-hover)] border border-[var(--border-subtle)] disabled:bg-[var(--bg-panel)] disabled:text-[var(--text-muted)] disabled:pointer-events-none inline-flex items-center gap-1.5 text-xs text-[var(--text-primary)] cursor-pointer transition-colors"
                >
                  <Paperclip size={15} />
                  <span className="hidden sm:inline">Attach</span>
                </button>

                <button
                  onClick={() =>
                    setChatParams({ web_search: !chatParams.web_search })
                  }
                  title={
                    chatParams.web_search
                      ? "Web Auto is ON: searches online only when needed for live info or links"
                      : "Web is OFF: strictly offline answers using only the local AI"
                  }
                  className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    chatParams.web_search
                      ? "bg-[var(--sky-soft)] border-[var(--sky-border)] text-[var(--sky-text)]"
                      : "bg-[var(--bg-control)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Globe
                    size={15}
                    weight={chatParams.web_search ? "fill" : "regular"}
                  />
                  <span>{chatParams.web_search ? "Web: Auto" : "Offline"}</span>
                </button>

                <button
                  onClick={() => setParamsOpen((v) => !v)}
                  title="Adjust thinking depth and reply behavior"
                  className="h-8 px-2.5 rounded-lg bg-[var(--bg-control)] hover:bg-[var(--bg-control-hover)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Brain size={14} className="text-[var(--accent)]" />
                  <span className="capitalize">
                    Thinking: {chatParams.reasoning_effort}
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 ml-auto">
                {liveTps !== null && liveTps > 0 && (
                  <span className="hidden sm:inline font-mono tabular-nums text-xs text-[var(--spruce-text)] px-2">
                    {liveTps.toFixed(1)} tok/s
                  </span>
                )}

                <button
                  onClick={() => setParamsOpen((v) => !v)}
                  title="AI behavior & reply settings"
                  aria-label="Toggle chat settings"
                  className={`h-8 w-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                    paramsOpen
                      ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-text)]"
                      : "bg-[var(--bg-control)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <SlidersHorizontal size={16} />
                </button>

                {isGenerating ? (
                  <button
                    onClick={stopChat}
                    className="h-8 px-3.5 rounded-lg bg-[var(--danger-soft)] hover:bg-[rgba(224,90,90,0.24)] border border-[var(--danger-border)] text-[var(--danger-text)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Stop size={14} weight="fill" />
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
                    className="h-8 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-[var(--bg-control)] disabled:text-[var(--text-muted)] disabled:border disabled:border-[var(--border-subtle)] disabled:pointer-events-none text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <PaperPlaneRight size={14} weight="fill" />
                    Send
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Parameters Drawer */}
      {paramsOpen && (
        <aside className="w-72 shrink-0 bg-[var(--bg-panel)] border-l border-[var(--border-subtle)] p-4 space-y-5 overflow-y-auto">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Chat settings
            </h3>
            <button
              onClick={() => setParamsOpen(false)}
              aria-label="Close chat settings"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1 rounded"
            >
              <X size={15} />
            </button>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Thinking & reasoning preset
            </label>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
              {(["none", "low", "high", "max"] as const).map((level) => (
                <button
                  key={level}
                  onClick={() => setChatParams({ reasoning_effort: level })}
                  className={`py-1.5 rounded-lg text-xs capitalize cursor-pointer transition-colors ${
                    chatParams.reasoning_effort === level
                      ? "bg-[var(--accent)] text-[var(--accent-ink)] font-semibold"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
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
              className="w-full bg-[var(--bg-canvas)] border border-[var(--border-default)] rounded-xl p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-[var(--text-secondary)]">Creativity</span>
              <span className="font-mono tabular-nums text-[var(--accent-text)]">
                {chatParams.temperature.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={chatParams.temperature}
              onChange={(e) =>
                setChatParams({ temperature: parseFloat(e.target.value) })
              }
              className="w-full accent-[var(--accent)]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-[var(--text-secondary)]">Word variety</span>
              <span className="font-mono tabular-nums text-[var(--accent-text)]">
                {chatParams.top_p.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={chatParams.top_p}
              onChange={(e) =>
                setChatParams({ top_p: parseFloat(e.target.value) })
              }
              className="w-full accent-[var(--accent)]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-[var(--text-secondary)]">Max reply length</span>
              <span className="font-mono tabular-nums text-[var(--accent-text)]">
                {chatParams.max_tokens} tokens
              </span>
            </div>
            <input
              type="range"
              min={256}
              max={8192}
              step={256}
              value={chatParams.max_tokens}
              onChange={(e) =>
                setChatParams({ max_tokens: parseInt(e.target.value, 10) })
              }
              className="w-full accent-[var(--accent)]"
            />
          </div>
        </aside>
      )}
    </div>
  );
}
