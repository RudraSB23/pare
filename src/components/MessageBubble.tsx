import {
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
        <div className="max-w-[78%] rounded-xl bg-[#181C24] border border-[#282F3D] px-4 py-3 space-y-2">
          <div className="flex items-center gap-2 text-[11px] font-mono text-[#8A94A6]">
            <User size={13} className="text-emerald-400" />
            <span>YOU</span>
          </div>
          {images.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {images.map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt="Attached input"
                  className="max-h-48 rounded-lg border border-[#2D3444] object-contain bg-black/30"
                />
              ))}
            </div>
          )}
          {parsed.files.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {parsed.files.map((f, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#11141A] border border-[#2A3242] text-[11px] font-mono text-emerald-300"
                >
                  <FileText size={13} />
                  {f.name}
                </span>
              ))}
            </div>
          )}
          {parsed.text && (
            <div className="text-sm text-[#F3F4F6] whitespace-pre-wrap leading-relaxed">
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
      <div className="w-full max-w-[88%] rounded-xl bg-[#111317] border border-[#232730] px-4 py-3.5 space-y-2.5 group">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px] font-mono text-[#8A94A6]">
            <Cpu size={13} className="text-emerald-400" />
            <span className="text-emerald-400 font-semibold">PARE</span>
            {isStreaming && (
              <span className="text-amber-300 animate-pulse">WRITING...</span>
            )}
            {tokensPerSec !== null && tokensPerSec !== undefined && tokensPerSec > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-[#171B22] border border-[#252B36] text-emerald-300 text-[10px]">
                {tokensPerSec.toFixed(1)} tok/s
                {!isStreaming && completionTokens ? ` · ${completionTokens} tok` : ""}
              </span>
            )}
          </div>

          {!isStreaming && cleanContent && (
            <button
              onClick={handleCopy}
              className="opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1 text-[11px] font-mono text-[#8A94A6] hover:text-white cursor-pointer"
            >
              {copied ? (
                <>
                  <Check size={13} className="text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy size={13} />
                  Copy
                </>
              )}
            </button>
          )}
        </div>

        {toolStatus && (
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-sky-500/10 border border-sky-500/25 text-xs text-sky-300 font-mono">
            <CircleNotch size={13} className="animate-spin shrink-0" />
            <span className="truncate max-w-[420px]">{toolStatus}</span>
          </div>
        )}

        {parsedReasoning && (
          <div className="rounded-lg border border-[#242934] bg-[#0D0F13] overflow-hidden">
            <button
              onClick={() => setThinkOpen((v) => !v)}
              className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] font-mono text-[#9CA3AF] hover:text-white cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Brain size={13} className="text-emerald-400" />
                AI Thinking Steps
              </span>
              {thinkOpen ? <CaretDown size={12} /> : <CaretRight size={12} />}
            </button>
            {thinkOpen && (
              <div className="px-3 pb-2.5 pt-1 text-xs font-mono text-[#8A94A6] whitespace-pre-wrap border-t border-[#1D212A] max-h-60 overflow-y-auto">
                {parsedReasoning}
              </div>
            )}
          </div>
        )}

        <div className="pare-markdown text-sm text-[#E4E7EC]">
          {cleanContent ? (
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[rehypeHighlight]}
            >
              {cleanContent}
            </ReactMarkdown>
          ) : isStreaming && !toolStatus ? (
            <div className="space-y-2 py-1">
              <div className="flex items-center gap-2 text-xs font-mono text-[#8A94A6]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Generating reply...</span>
              </div>
              <div className="h-1 w-48 rounded-full bg-[#1B2028] overflow-hidden">
                <div className="h-full bg-emerald-500/80 rounded-full pare-progress-indeterminate" />
              </div>
            </div>
          ) : null}
        </div>

        {sources.length > 0 && (
          <div className="pt-2 border-t border-[#1D212A] space-y-1.5">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8A94A6]">
              <Globe size={12} className="text-sky-400" />
              Web Sources Checked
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
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#161920] hover:bg-[#1E232D] border border-[#262C38] text-[11px] text-[#D1D5DB] max-w-[240px]"
                  >
                    <span className="text-sky-400 font-mono text-[10px]">
                      [{idx + 1}]
                    </span>
                    <span className="truncate">{src.title || host}</span>
                    <ArrowSquareOut size={11} className="text-[#6B7280] shrink-0" />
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
