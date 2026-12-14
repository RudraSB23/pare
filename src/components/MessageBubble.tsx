import {
  ArrowCounterClockwise,
  ArrowSquareOut,
  Brain,
  CaretDown,
  CaretRight,
  Check,
  CircleNotch,
  Copy,
  Cpu,
  FileText,
  Globe,
  User,
} from "@phosphor-icons/react";
import { useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import type { WebSearchResult } from "../types/pare";

interface Props {
  role: "user" | "assistant";
  content: string;
  reasoning?: string | null;
  images?: string[];
  tokensPerSec?: number | null;
  completionTokens?: number | null;
  isStreaming?: boolean;
  toolStatus?: string | null;
  sources?: WebSearchResult[];
  onRetry?: () => void;
}

function splitAttachedFiles(raw: string): {
  files: { name: string }[];
  text: string;
} {
  const files: { name: string }[] = [];
  const stripped = raw.replace(
    /<<<FILE:([^\n>]+)>>>\n[\s\S]*?\n<<<END_FILE>>>\n*/g,
    (_, fname: string) => {
      files.push({ name: fname.trim() });
      return "";
    }
  );
  return { files, text: stripped.trim() };
}

export function MessageBubble({
  role,
  content,
  reasoning,
  images = [],
  tokensPerSec,
  completionTokens,
  isStreaming = false,
  toolStatus = null,
  sources = [],
  onRetry,
}: Props) {
  const [thinkOpen, setThinkOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (role === "user") {
    const parsed = splitAttachedFiles(content);
    return (
      <div className="flex justify-end">
        <div className="max-w-[76%] rounded-2xl rounded-tr-sm bg-[var(--bg-card)] border border-[var(--border-default)] px-4 py-3 space-y-2.5 shadow-[0_6px_18px_-10px_rgba(0,0,0,0.45)]">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
            <User size={13} className="text-[var(--accent)]" />
            <span>You</span>
          </div>

          {images.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {images.map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt="Attached input"
                  className="max-h-48 rounded-lg border border-[var(--border-default)] object-contain bg-[var(--bg-code)]"
                />
              ))}
            </div>
          )}

          {parsed.files.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {parsed.files.map((f, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--bg-panel)] border border-[var(--border-default)] text-xs font-mono text-[var(--spruce-text)]"
                >
                  <FileText size={13} />
                  {f.name}
                </span>
              ))}
            </div>
          )}

          {parsed.text && (
            <div className="text-sm text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
              {parsed.text}
            </div>
          )}
        </div>
      </div>
    );
  }

  let parsedReasoning = reasoning ?? "";
  let cleanContent = content;
  if (!parsedReasoning && content.includes("<think>")) {
    const startIdx = content.indexOf("<think>");
    const endIdx = content.indexOf("</think>");
    if (endIdx > startIdx) {
      parsedReasoning = content.slice(startIdx + 7, endIdx).trim();
      cleanContent = (content.slice(0, startIdx) + content.slice(endIdx + 8)).trim();
    } else if (isStreaming) {
      parsedReasoning = content.slice(startIdx + 7).trim();
      cleanContent = content.slice(0, startIdx).trim();
    }
  }

  return (
    <div className="flex justify-start">
      <div className="w-full rounded-2xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] px-5 py-4 space-y-3 group">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="w-5 h-5 rounded-md bg-[var(--accent-soft)] border border-[var(--accent-border)] inline-flex items-center justify-center">
              <Cpu size={12} className="text-[var(--accent)]" />
            </span>
            <span className="font-semibold text-[var(--text-primary)]">PARE</span>
            {isStreaming && (
              <span className="text-[11px] font-medium text-[var(--ochre-text)] animate-pulse">
                Writing...
              </span>
            )}
            {tokensPerSec !== null && tokensPerSec !== undefined && tokensPerSec > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--spruce-soft)] border border-[var(--spruce-border)] text-[var(--spruce-text)] font-mono tabular-nums text-[11px]">
                {tokensPerSec.toFixed(1)} tok/s
                {!isStreaming && completionTokens ? ` · ${completionTokens} tok` : ""}
              </span>
            )}
          </div>

          {!isStreaming && cleanContent && (
            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
              {onRetry && (
                <button
                  onClick={onRetry}
                  title="Regenerate reply"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--bg-card)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <ArrowCounterClockwise size={13} />
                  Retry
                </button>
              )}
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-[var(--bg-card)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check size={13} className="text-[var(--spruce)]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy size={13} />
                    Copy
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {toolStatus && (
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[var(--sky-soft)] border border-[var(--sky-border)] text-xs text-[var(--sky-text)]">
            <CircleNotch size={13} className="animate-spin shrink-0" />
            <span className="truncate max-w-[440px]">{toolStatus}</span>
          </div>
        )}

        {parsedReasoning && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden">
            <button
              onClick={() => setThinkOpen((v) => !v)}
              className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <Brain size={14} className="text-[var(--accent)]" />
                AI thinking steps
              </span>
              {thinkOpen ? <CaretDown size={13} /> : <CaretRight size={13} />}
            </button>
            {thinkOpen && (
              <div className="px-3.5 pb-3 pt-2 text-xs font-mono text-[var(--text-secondary)] whitespace-pre-wrap border-t border-[var(--border-subtle)] max-h-60 overflow-y-auto leading-relaxed">
                {parsedReasoning}
              </div>
            )}
          </div>
        )}

        <div className="pare-markdown text-[14.5px] text-[var(--text-primary)]">
          {cleanContent ? (
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[rehypeHighlight]}
            >
              {cleanContent}
            </ReactMarkdown>
          ) : isStreaming && !toolStatus ? (
            <div className="space-y-2 py-1">
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
                <span>Generating reply...</span>
              </div>
              <div className="h-1 w-48 rounded-full bg-[var(--bg-control)] overflow-hidden">
                <div className="h-full bg-[var(--accent)] rounded-full pare-progress-indeterminate" />
              </div>
            </div>
          ) : null}
        </div>

        {sources.length > 0 && (
          <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
              <Globe size={13} className="text-[var(--sky)]" />
              Web sources checked
            </div>
            <div className="flex flex-wrap gap-1.5">
              {sources.map((src, idx) => {
                let host = src.url;
                try {
                  host = new URL(src.url).hostname.replace(/^www\./, "");
                } catch {
                  // keep raw url
                }
                return (
                  <a
                    key={idx}
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    title={src.snippet || src.url}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-control)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] max-w-[260px] transition-colors"
                  >
                    <span className="text-[var(--sky-text)] font-mono tabular-nums text-[11px]">
                      [{idx + 1}]
                    </span>
                    <span className="truncate">{src.title || host}</span>
                    <ArrowSquareOut size={11} className="text-[var(--text-muted)] shrink-0" />
                  </a>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
