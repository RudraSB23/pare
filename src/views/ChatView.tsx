import {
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
      {/* Left Conversation History */}
      <aside className="w-60 shrink-0 bg-[#0D0F13] border-r border-[#232730] flex flex-col">
        {incognito ? (
          <div className="p-3 space-y-3">
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-amber-300">
                <Detective size={15} weight="fill" />
                PRIVATE MODE ON
              </div>
              <p className="text-[11px] text-[#C7CDD6] leading-relaxed">
                Nothing you chat here is saved to your USB drive or this PC. It
                lives only in memory until you clear or close.
              </p>
            </div>
            <button
              onClick={burnIncognitoSession}
              className="w-full h-8 rounded-md bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-xs font-medium text-red-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Flame size={14} weight="fill" />
              Clear Chat Now
            </button>
          </div>
        ) : (
          <>
            <div className="p-3 border-b border-[#232730] space-y-2">
              <button
                onClick={newConversation}
                className="w-full h-8 rounded-md bg-[#181B21] hover:bg-[#20242C] border border-[#2A303C] text-xs font-medium text-[#E4E7EC] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus size={14} weight="bold" className="text-emerald-400" />
                New Chat
              </button>
              <button
                onClick={toggleIncognito}
                className="w-full h-8 rounded-md bg-amber-500/10 hover:bg-amber-500/18 border border-amber-500/30 text-xs font-medium text-amber-200 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Detective size={14} weight="fill" />
                Incognito Chat
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {conversations.length === 0 ? (
                <div className="px-2 py-6 text-center text-[11px] text-[#6B7280]">
                  Your chats stay saved on your USB drive — nothing is stored on
                  this PC.
                </div>
              ) : (
                conversations.map((conv) => {
                  const active = conv.id === activeId;
                  return (
                    <div
                      key={conv.id}
                      onClick={() => selectConversation(conv.id)}
                      className={`group px-2.5 py-2 rounded-md text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        active
                          ? "bg-emerald-500/12 text-emerald-200 border border-emerald-500/25"
                          : "text-[#9CA3AF] hover:text-white hover:bg-[#161920] border border-transparent"
                      }`}
                    >
                      <span className="truncate">{conv.title}</span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          removeConversation(conv.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 text-[#6B7280] hover:text-red-400 cursor-pointer shrink-0"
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
      <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#0A0B0D]">
        {incognito && (
          <div className="shrink-0 px-4 py-2 bg-amber-500/10 border-b border-amber-500/25 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-amber-200 font-mono text-[11px]">
              <Detective size={14} weight="fill" className="text-amber-300 shrink-0" />
              <span>
                PRIVATE MODE — Temporary memory only. Nothing is written to your
                USB or this computer.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={burnIncognitoSession}
                className="px-2 py-1 rounded bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-200 text-[11px] font-mono inline-flex items-center gap-1 cursor-pointer"
              >
                <Flame size={12} weight="fill" />
                Clear Now
              </button>
              <button
                onClick={toggleIncognito}
                className="px-2 py-1 rounded bg-[#181B21] hover:bg-[#222630] border border-[#2B313E] text-[#E4E7EC] text-[11px] font-mono cursor-pointer"
              >
                Turn Off
              </button>
            </div>
          </div>
        )}

        {isEngineLoading && messages.length > 0 && (
          <div className="shrink-0 bg-[#13161D] border-b border-amber-500/25">
            <div className="px-4 py-2 flex items-center gap-2 text-xs font-mono text-amber-200">
              <CircleNotch size={14} className="animate-spin text-amber-400 shrink-0" />
              <span>
                Loading {runtime.model_name ?? "AI model"} into memory...
              </span>
            </div>
            <div className="h-[2px] w-full bg-[#1C212B] overflow-hidden">
              <div className="h-full bg-amber-400 pare-progress-indeterminate" />
            </div>
          </div>
        )}

        <div
          ref={scrollRef}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (llmReady) {
              handleFiles(e.dataTransfer.files);
            }
          }}
          className="flex-1 overflow-y-auto px-6 py-5 space-y-4"
        >
          {bootstrapping && messages.length === 0 && !llmReady ? (
            <div className="h-full flex items-center justify-center">
              <div className="max-w-md w-full bg-[#111317] border border-[#232730] rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <CircleNotch
                    size={22}
                    className="animate-spin text-emerald-400 shrink-0"
                  />
                  <div>
                    <div className="text-xs font-mono text-emerald-400 uppercase tracking-wider">
                      Starting Up
                    </div>
                    <h2 className="text-sm font-semibold text-[#F3F4F6]">
                      Checking your USB drive and computer specs...
                    </h2>
                  </div>
                </div>

                <div className="space-y-2 pt-1 text-xs font-mono">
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
                        className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0D0F13] border border-[#1E222B]"
                      >
                        <span
                          className={done ? "text-[#E4E7EC]" : "text-[#8A94A6]"}
                        >
                          {item.label}
                        </span>
                        {done ? (
                          <CheckCircle
                            size={15}
                            weight="fill"
                            className="text-emerald-400 shrink-0"
                          />
                        ) : (
                          <CircleNotch
                            size={14}
                            className="animate-spin text-emerald-400 shrink-0"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : isEngineLoading && messages.length === 0 ? (
            <div className="h-full flex items-center justify-center">
              <div className="max-w-lg w-full bg-[#111317] border border-amber-500/30 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <CircleNotch
                    size={22}
                    className="animate-spin text-amber-400 shrink-0"
                  />
                  <div>
                    <div className="text-xs font-mono text-amber-300 uppercase tracking-wider">
                      Loading AI into Memory
                    </div>
                    <div className="text-sm font-semibold text-[#F3F4F6]">
                      {runtime.model_name ?? "Getting your model ready..."}
                    </div>
                  </div>
                </div>

                <div className="text-xs font-mono text-[#9CA3AF] flex flex-wrap gap-3">
                  {runtime.backend_used !== "none" && (
                    <span>RUNNING ON: {runtime.backend_used}</span>
                  )}
                  {runtime.ngl_used !== null && (
                    <span>GPU LAYERS: {runtime.ngl_used}</span>
                  )}
                  {runtime.ctx_size !== null && (
                    <span>MEMORY WINDOW: {runtime.ctx_size}</span>
                  )}
                </div>

                {recentLogs.length > 0 && (
                  <div className="bg-[#08090B] border border-[#20242E] rounded-lg p-3 font-mono text-[11px] text-[#8A94A6] space-y-1 max-h-32 overflow-y-auto">
                    {recentLogs.map((line, i) => (
                      <div key={i} className="truncate">
                        {line}
                      </div>
                    ))}
                  </div>
                )}

                <p className="text-[11px] text-[#8A94A6]">
                  Large AI models stored on a USB drive can take 10–45 seconds to
                  load. Chatting unlocks automatically as soon as it’s ready.
                </p>
              </div>
            </div>
          ) : !llmReady && messages.length === 0 ? (
            <div className="h-full flex items-center justify-center">
              <div className="max-w-lg w-full bg-[#111317] border border-[#232730] rounded-xl p-6 space-y-4">
                <div className="space-y-1">
                  <div className="text-xs font-mono text-emerald-400 uppercase tracking-wider">
                    Private Offline AI
                  </div>
                  <h2 className="text-lg font-semibold text-[#F3F4F6]">
                    Pick an AI model on your drive to start chatting
                  </h2>
                  <p className="text-xs text-[#9CA3AF] leading-relaxed">
                    Runs directly on this computer’s hardware without installing
                    anything or leaving files behind.
                  </p>
                </div>

                {llmModels.length > 0 ? (
                  <div className="space-y-3">
                    <div className="space-y-2">
                      {llmModels.map((m) => (
                        <div
                          key={m.path}
                          className="p-3 rounded-lg bg-[#161920] border border-[#252A35] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-[#F3F4F6] truncate">
                                {m.name}
                              </span>
                              {m.kind === "vision" && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-300 text-[10px] font-mono">
                                  <Eye size={11} /> SEES IMAGES
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] font-mono text-[#8A94A6]">
                              <span>{formatBytes(m.size_bytes + m.mmproj_size_bytes)}</span>
                              <FitBadge fit={m.fit} compact />
                            </div>
                          </div>

                          <button
                            onClick={() => startLlm(m.path)}
                            disabled={runtimeLoading}
                            className="shrink-0 h-8 px-3 rounded-md bg-emerald-500 hover:bg-emerald-400 text-[#07100C] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Play size={13} weight="fill" />
                            Start
                          </button>
                        </div>
                      ))}
                    </div>

                    <button
                      onClick={openModelsDiscover}
                      className="w-full h-8 rounded-md bg-[#181B21] hover:bg-[#222732] border border-[#2C3444] text-xs font-medium text-emerald-300 cursor-pointer"
                    >
                      Download More Models from Hugging Face
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={openModelsDiscover}
                    className="px-4 py-2 rounded-md bg-emerald-500 hover:bg-emerald-400 text-[#07100C] text-xs font-semibold cursor-pointer"
                  >
                    Download Models from Hugging Face
                  </button>
                )}
              </div>
            </div>
          ) : messages.length === 0 && !isGenerating ? (
            <div className="h-full flex items-center justify-center text-center">
              <div className="space-y-2 max-w-md">
                <div className="text-sm font-semibold text-[#F3F4F6]">
                  {runtime.model_name} is ready
                </div>
                <p className="text-xs text-[#8A94A6]">
                  {runtime.is_vision
                    ? "Paste screenshots (Ctrl+V), drop files or images, or turn on Web Search below."
                    : "Ask anything, paste or drop text/code files, or turn on Web Search below."}
                </p>
              </div>
            </div>
          ) : (
            <>
              {messages.map((m) => (
                <MessageBubble
                  key={m.id}
                  role={m.role}
                  content={m.content}
                  reasoning={m.reasoning}
                  images={m.images}
                  tokensPerSec={m.tokens_per_sec}
                  completionTokens={m.completion_tokens}
                  sources={lastMessageSources[m.id] ?? []}
                />
              ))}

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
            </>
          )}
        </div>

        {/* Composer */}
        <div className="shrink-0 border-t border-[#232730] bg-[#111317] p-3 space-y-2">
          {(attachedImages.length > 0 || attachedFiles.length > 0) && (
            <div className="space-y-2 px-1">
              {attachedImages.length > 0 && !runtime.is_vision && (
                <div className="text-[11px] text-amber-300 font-mono">
                  Note: The currently loaded model is text-only. Switch to a
                  “SEES IMAGES” model to analyze images.
                </div>
              )}

              <div className="flex flex-wrap gap-2 items-center">
                {attachedImages.map((src, i) => (
                  <div key={`img-${i}`} className="relative group">
                    <img
                      src={src}
                      alt="Pasted preview"
                      className="h-14 w-14 object-cover rounded-md border border-[#2C3342]"
                    />
                    <button
                      onClick={() =>
                        setAttachedImages((prev) =>
                          prev.filter((_, idx) => idx !== i)
                        )
                      }
                      className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-500 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X size={10} weight="bold" />
                    </button>
                  </div>
                ))}

                {attachedFiles.map((f, i) => (
                  <div
                    key={`file-${i}`}
                    className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-[#181B21] border border-[#2A3242] text-xs font-mono text-[#E4E7EC]"
                  >
                    <FileText size={14} className="text-emerald-400 shrink-0" />
                    <span className="max-w-[180px] truncate">{f.name}</span>
                    <span className="text-[10px] text-[#6B7280]">
                      {formatBytes(f.size)}
                    </span>
                    <button
                      onClick={() =>
                        setAttachedFiles((prev) =>
                          prev.filter((_, idx) => idx !== i)
                        )
                      }
                      className="text-[#8A94A6] hover:text-red-400 cursor-pointer"
                    >
                      <X size={12} weight="bold" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-end gap-2">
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
              className="h-10 w-10 shrink-0 rounded-lg bg-[#181B21] hover:bg-[#21252E] border border-[#2A303C] disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center text-[#C9D1D9] cursor-pointer"
            >
              <Paperclip size={18} />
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
              className={`h-10 px-2.5 shrink-0 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                chatParams.web_search
                  ? "bg-sky-500/15 border-sky-500/40 text-sky-300"
                  : "bg-[#181B21] border-[#2A303C] text-[#9CA3AF] hover:text-white"
              }`}
            >
              <Globe size={16} weight={chatParams.web_search ? "fill" : "regular"} />
              <span className="hidden md:inline">
                {chatParams.web_search ? "Web: Auto" : "Offline"}
              </span>
            </button>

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
              rows={1}
              className="flex-1 min-h-10 max-h-36 resize-y bg-[#181B21] border border-[#2A303C] rounded-lg px-3.5 py-2.5 text-sm text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:border-emerald-500/60 disabled:opacity-50"
            />

            <button
              onClick={() => setParamsOpen((v) => !v)}
              title="AI behavior & reply settings"
              className={`h-10 w-10 shrink-0 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                paramsOpen
                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                  : "bg-[#181B21] border-[#2A303C] text-[#9CA3AF] hover:text-white"
              }`}
            >
              <SlidersHorizontal size={18} />
            </button>

            {isGenerating ? (
              <button
                onClick={stopChat}
                className="h-10 px-4 shrink-0 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Stop size={15} weight="fill" />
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
                className="h-10 px-4 shrink-0 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:pointer-events-none text-[#07100C] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <PaperPlaneRight size={15} weight="fill" />
                Send
              </button>
            )}
          </div>

          <div className="flex items-center justify-between px-1 text-[11px] font-mono text-[#6B7280]">
            <span>
              Reasoning:{" "}
              <span className="text-[#9CA3AF] uppercase">
                {chatParams.reasoning_effort}
              </span>
              {" · "}
              {chatParams.web_search ? "Smart Web Auto" : "Offline Mode"}
            </span>
            {liveTps !== null && liveTps > 0 && (
              <span className="text-emerald-400">
                Speed: {liveTps.toFixed(1)} tok/s
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Right Parameters Drawer */}
      {paramsOpen && (
        <aside className="w-72 shrink-0 bg-[#0D0F13] border-l border-[#232730] p-4 space-y-5 overflow-y-auto">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[#C9D1D9]">
              Chat Settings
            </h3>
            <button
              onClick={() => setParamsOpen(false)}
              className="text-[#8A94A6] hover:text-white cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>

          <div className="space-y-2">
            <label className="block text-[11px] font-mono text-[#8A94A6]">
              THINKING / REASONING PRESET
            </label>
            <div className="grid grid-cols-4 gap-1">
              {(["none", "low", "high", "max"] as const).map((level) => (
                <button
                  key={level}
                  onClick={() => setChatParams({ reasoning_effort: level })}
                  className={`py-1.5 rounded text-[11px] font-mono uppercase border cursor-pointer transition-colors ${
                    chatParams.reasoning_effort === level
                      ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300 font-semibold"
                      : "bg-[#161920] border-[#282D38] text-[#9CA3AF] hover:text-white"
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[#6B7280]">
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
            <label className="block text-[11px] font-mono text-[#8A94A6]">
              INSTRUCTIONS FOR THE AI
            </label>
            <textarea
              value={chatParams.system_prompt}
              onChange={(e) => setChatParams({ system_prompt: e.target.value })}
              rows={5}
              className="w-full bg-[#161920] border border-[#282D38] rounded-md p-2.5 text-xs text-[#E4E7EC] focus:outline-none focus:border-emerald-500/50"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] font-mono">
              <span className="text-[#8A94A6]">CREATIVITY</span>
              <span className="text-emerald-400">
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
              className="w-full accent-emerald-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] font-mono">
              <span className="text-[#8A94A6]">WORD VARIETY</span>
              <span className="text-emerald-400">{chatParams.top_p.toFixed(2)}</span>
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
              className="w-full accent-emerald-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] font-mono">
              <span className="text-[#8A94A6]">MAX REPLY LENGTH</span>
              <span className="text-emerald-400">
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
              className="w-full accent-emerald-500"
            />
          </div>
        </aside>
      )}
    </div>
  );
}
