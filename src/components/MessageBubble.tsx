import {
  ArrowCounterClockwise,
  ArrowSquareOut,
  CaretDown,
  CaretRight,
  Check,
  CircleNotch,
  Copy,
  FileText,
  Globe,
} from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import { usePareStore } from "../store/usePareStore";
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

function linkifyCitations(markdown: string, sources: WebSearchResult[]): string {
  if (!markdown || sources.length === 0) return markdown;

  // Split by fenced code blocks and inline code spans so array indices like arr[1] stay untouched.
  const segments = markdown.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return segments
    .map((seg) => {
      if (seg.startsWith("```") || seg.startsWith("`")) {
        return seg;
      }
      return seg.replace(
        /\[(\d+(?:\s*,\s*\d+)*)\](?!\s*[\[(])/g,
        (fullMatch, inner: string) => {
          const nums = inner
            .split(",")
            .map((s) => parseInt(s.trim(), 10))
            .filter((n) => !Number.isNaN(n));
          if (nums.length === 0) return fullMatch;

          const allValid = nums.every((n) => n >= 1 && n <= sources.length);
          if (!allValid) return fullMatch;

          return nums
            .map((n) => {
              const src = sources[n - 1];
              return `[\\[${n}\\]](${src.url})`;
            })
            .join(" ");
        }
      );
    })
    .join("");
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
  const openLightbox = usePareStore((s) => s.openLightbox);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (role === "user") {
    const parsed = splitAttachedFiles(content);
    return (
      <div className="flex justify-end">
        <div className="max-w-[74%] rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] px-4 py-2.5 space-y-2">
          {images.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {images.map((src, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() =>
                    openLightbox(
                      images.map((imgSrc, idx) => ({
                        src: imgSrc,
                        alt: `Attached image ${idx + 1}`,
                        filename: `attachment-${idx + 1}.png`,
                      })),
                      i
                    )
                  }
                  aria-label={`View attached image ${i + 1} full screen`}
                  className="rounded-lg overflow-hidden border border-[var(--border-default)] bg-[var(--bg-card)] cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <img
                    src={src}
                    alt={`Attached input ${i + 1}`}
                    className="max-h-48 object-contain"
                  />
                </button>
              ))}
            </div>
          )}

          {parsed.files.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {parsed.files.map((f, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-default)] text-xs font-mono text-[var(--text-primary)]"
                >
                  <FileText size={12} className="text-[var(--text-muted)]" />
                  {f.name}
                </span>
              ))}
            </div>
          )}

          {parsed.text && (
            <div className="text-[14px] text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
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

  const linkedMarkdown = useMemo(
    () => linkifyCitations(cleanContent, sources),
    [cleanContent, sources]
  );

  return (
    <article className="w-full py-2 space-y-2.5 group">
      {/* Quiet Editorial Header */}
      <div className="flex items-center justify-between gap-2 min-h-[22px]">
        <div className="flex items-center gap-2.5 text-xs">
          <span className="font-semibold text-[var(--text-primary)] tracking-tight">
            PARE
          </span>
          {isStreaming && (
            <span className="text-[11px] text-[var(--status-warn-text)]">
              Writing...
            </span>
          )}
          {tokensPerSec !== null && tokensPerSec !== undefined && tokensPerSec > 0 && (
            <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)]">
              {tokensPerSec.toFixed(1)} tok/s
              {!isStreaming && completionTokens ? ` · ${completionTokens} tok` : ""}
            </span>
          )}
        </div>

        {!isStreaming && cleanContent && (
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
            {onRetry && (
              <button
                onClick={onRetry}
                title="Regenerate reply"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--bg-subtle)] text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors duration-150"
              >
                <ArrowCounterClockwise size={12} />
                Retry
              </button>
            )}
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--bg-subtle)] text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors duration-150"
            >
              {copied ? (
                <>
                  <Check size={12} className="text-[var(--status-ok)]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy size={12} />
                  Copy
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Live Web Tool Activity (Scoped Timeline Blue) */}
      {toolStatus && (
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[var(--bg-panel)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)]">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: "var(--timeline-web)" }}
          />
          <CircleNotch size={12} className="animate-spin shrink-0 text-[var(--text-muted)]" />
          <span className="truncate max-w-[440px]">{toolStatus}</span>
        </div>
      )}

      {/* Subtle Collapsible Thinking Disclosure */}
      {parsedReasoning && (
        <div className="border-y border-[var(--border-soft)] py-1.5">
          <button
            onClick={() => setThinkOpen((v) => !v)}
            className="w-full py-1 flex items-center justify-between text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors duration-150"
          >
            <span className="inline-flex items-center gap-2">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: "var(--timeline-thinking)" }}
              />
              <span>Thinking trace</span>
            </span>
            {thinkOpen ? (
              <CaretDown size={12} className="text-[var(--text-muted)]" />
            ) : (
              <CaretRight size={12} className="text-[var(--text-muted)]" />
            )}
          </button>
          {thinkOpen && (
            <div className="mt-1.5 mb-1 pl-4 border-l border-[var(--border-default)] text-xs font-mono text-[var(--text-secondary)] whitespace-pre-wrap max-h-60 overflow-y-auto leading-relaxed">
              {parsedReasoning}
            </div>
          )}
        </div>
      )}

      {/* Editorial Assistant Prose */}
      <div className="pare-markdown text-[14px] text-[var(--text-primary)]">
        {cleanContent ? (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[rehypeHighlight]}
            components={{
              img: ({ src, alt }) => {
                if (!src) return null;
                return (
                  <button
                    type="button"
                    onClick={() =>
                      openLightbox([{ src, alt: alt || "Image", caption: alt }])
                    }
                    aria-label={`View image full screen: ${alt || "image"}`}
                    className="inline-block my-2 rounded-lg overflow-hidden border border-[var(--border-default)] cursor-zoom-in"
                  >
                    <img
                      src={src}
                      alt={alt || ""}
                      className="max-h-80 object-contain"
                    />
                  </button>
                );
              },
              a: ({ href, children, ...props }) => {
                const text =
                  typeof children === "string"
                    ? children
                    : Array.isArray(children)
                    ? children.join("")
                    : "";
                const citeMatch = /^\[(\d+)\]$/.exec(text.trim());
                if (citeMatch) {
                  const idx = parseInt(citeMatch[1], 10) - 1;
                  const src = sources[idx];
                  return (
                    <a
                      {...props}
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      title={src ? `${src.title}: ${src.url}` : href}
                      className="inline-flex items-center px-1 py-0.5 mx-0.5 rounded bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] text-[var(--accent-text)] font-mono text-[11px] leading-none no-underline hover:underline align-baseline transition-colors duration-150"
                    >
                      {children}
                    </a>
                  );
                }
                return (
                  <a {...props} href={href} target="_blank" rel="noreferrer">
                    {children}
                  </a>
                );
              },
            }}
          >
            {linkedMarkdown}
          </ReactMarkdown>
        ) : isStreaming && !toolStatus ? (
          <div className="space-y-2 py-1">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
              <span>Generating reply...</span>
            </div>
            <div className="h-[2px] w-40 rounded-full bg-[var(--bg-strong)] overflow-hidden">
              <div className="h-full bg-[var(--accent)] rounded-full pare-progress-indeterminate" />
            </div>
          </div>
        ) : null}
      </div>

      {/* Grounded Web Sources */}
      {sources.length > 0 && (
        <div className="pt-2.5 border-t border-[var(--border-soft)] space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
            <Globe size={12} />
            Sources checked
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
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] max-w-[260px] transition-colors duration-150"
                >
                  <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)]">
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
    </article>
  );
}
