import {
  Check,
  Copy,
  ShieldCheck,
  TerminalWindow,
  Trash,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { usePareStore } from "../store/usePareStore";

export function LogsView() {
  const logs = usePareStore((s) => s.logs);
  const logsClearedAt = usePareStore((s) => s.logsClearedAt);
  const clearLogs = usePareStore((s) => s.clearLogs);
  const runtime = usePareStore((s) => s.runtime);
  const isolation = usePareStore((s) => s.isolation);

  const [filter, setFilter] = useState("");
  const [copiedApi, setCopiedApi] = useState(false);
  const [copiedLogs, setCopiedLogs] = useState(false);
  const tailRef = useRef<HTMLDivElement>(null);

  const visibleLogs = logs.slice(logsClearedAt);
  const filtered = filter.trim()
    ? visibleLogs.filter((l) => l.toLowerCase().includes(filter.toLowerCase()))
    : visibleLogs;

  useEffect(() => {
    if (tailRef.current) {
      tailRef.current.scrollTop = tailRef.current.scrollHeight;
    }
  }, [filtered.length]);

  const copyApi = async () => {
    if (!runtime.api_base_url) return;
    await navigator.clipboard.writeText(runtime.api_base_url);
    setCopiedApi(true);
    setTimeout(() => setCopiedApi(false), 1500);
  };

  const copyAllLogs = async () => {
    if (filtered.length === 0) return;
    await navigator.clipboard.writeText(filtered.join("\n"));
    setCopiedLogs(true);
    setTimeout(() => setCopiedLogs(false), 1500);
  };

  return (
    <div className="h-full flex flex-col min-h-0 bg-[var(--bg-canvas)] p-6">
      <div className="max-w-6xl mx-auto w-full flex-1 min-h-0 flex flex-col gap-4">
        {/* Top Endpoint & Zero-Trace Telemetry */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 shrink-0">
          <div className="bg-[var(--bg-panel)] border border-[var(--border-default)] rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                Local app link (OpenAI API)
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                  runtime.running
                    ? "bg-[var(--spruce-soft)] border-[var(--spruce-border)] text-[var(--spruce-text)]"
                    : "bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-muted)]"
                }`}
              >
                {runtime.running ? "Active on this PC" : "Offline"}
              </span>
            </div>

            {runtime.running && runtime.api_base_url ? (
              <div className="flex items-center justify-between gap-2 bg-[var(--bg-code)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 font-mono text-xs">
                <span className="text-[var(--spruce-text)] truncate">
                  {runtime.api_base_url}
                </span>
                <button
                  onClick={copyApi}
                  aria-label="Copy local OpenAI API URL"
                  className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                >
                  {copiedApi ? (
                    <Check size={14} className="text-[var(--spruce)]" />
                  ) : (
                    <Copy size={14} />
                  )}
                </button>
              </div>
            ) : (
              <div className="text-xs text-[var(--text-secondary)]">
                Start a model to connect local apps (such as editors or scripts)
                over loopback.
              </div>
            )}
          </div>

          <div className="bg-[var(--bg-panel)] border border-[var(--border-default)] rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                Private folder paths (zero trace)
              </span>
              <ShieldCheck size={16} weight="fill" className="text-[var(--spruce)]" />
            </div>
            <div className="grid grid-cols-1 gap-1 text-[11.5px] font-mono max-h-20 overflow-y-auto">
              {isolation &&
                Object.entries(isolation.redirected_env_vars).map(([k, v]) => (
                  <div key={k} className="flex items-center gap-2 truncate">
                    <span className="text-[var(--spruce-text)] shrink-0">{k}=</span>
                    <span className="text-[var(--text-secondary)] truncate">{v}</span>
                  </div>
                ))}
            </div>
          </div>
        </div>

        {/* Console Log Stream */}
        <div className="flex-1 min-h-0 bg-[var(--bg-panel)] border border-[var(--border-default)] rounded-2xl flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
              <TerminalWindow size={15} className="text-[var(--accent)]" />
              <span>
                Live activity log{" "}
                <span className="font-mono tabular-nums text-[var(--text-muted)]">
                  ({filtered.length} lines)
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter logs..."
                aria-label="Filter runtime logs"
                className="h-8 w-52 sm:w-60 bg-[var(--bg-canvas)] border border-[var(--border-default)] rounded-lg px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-border)]"
              />
              <button
                onClick={copyAllLogs}
                disabled={filtered.length === 0}
                title="Copy visible log lines"
                className="h-8 px-2.5 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-control-hover)] border border-[var(--border-default)] disabled:bg-[var(--bg-canvas)] disabled:text-[var(--text-muted)] disabled:pointer-events-none text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {copiedLogs ? (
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
              <button
                onClick={clearLogs}
                disabled={visibleLogs.length === 0}
                title="Clear displayed logs"
                className="h-8 px-2.5 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-control-hover)] border border-[var(--border-default)] disabled:bg-[var(--bg-canvas)] disabled:text-[var(--text-muted)] disabled:pointer-events-none text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Trash size={13} />
                Clear
              </button>
            </div>
          </div>

          <div
            ref={tailRef}
            className="flex-1 overflow-y-auto p-4 font-mono text-[11.5px] leading-relaxed space-y-0.5 bg-[var(--bg-code)]"
          >
            {filtered.length === 0 ? (
              <div className="text-[var(--text-muted)]">
                No runtime logs yet. Load an LLM or Image model to inspect child
                process telemetry.
              </div>
            ) : (
              filtered.map((line, i) => (
                <div
                  key={i}
                  className={
                    line.startsWith("[PARE]")
                      ? "text-[var(--spruce-text)]"
                      : line.toLowerCase().includes("error")
                      ? "text-[var(--danger-text)]"
                      : "text-[var(--text-secondary)]"
                  }
                >
                  {line}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
