import { CheckCircle, Eject, ShieldCheck, Trash, X } from "@phosphor-icons/react";
import { useState } from "react";
import { formatBytes } from "../lib/format";
import { api } from "../lib/tauri";
import { usePareStore } from "../store/usePareStore";
import type { SafeEjectReport } from "../types/pare";

export function SafeEjectModal() {
  const open = usePareStore((s) => s.ejectModalOpen);
  const setOpen = usePareStore((s) => s.setEjectModalOpen);
  const isolation = usePareStore((s) => s.isolation);
  const refreshTelemetry = usePareStore((s) => s.refreshTelemetry);

  const [wipeCaches, setWipeCaches] = useState(true);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<SafeEjectReport | null>(null);

  if (!open) return null;

  const handlePrepare = async () => {
    setBusy(true);
    try {
      const res = await api.safeEjectPrepare(wipeCaches);
      setReport(res);
      await refreshTelemetry();
      setTimeout(() => {
        api.quitApp();
      }, 1200);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="safe-unplug-title"
        className="w-full max-w-md bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-2xl shadow-[var(--shadow-elevated)] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] inline-flex items-center justify-center">
              <Eject size={15} className="text-[var(--accent)]" weight="bold" />
            </span>
            <h2
              id="safe-unplug-title"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Safe unplug & privacy check
            </h2>
          </div>
          <button
            onClick={() => {
              setReport(null);
              setOpen(false);
            }}
            aria-label="Close Safe Unplug modal"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1 rounded-md"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {!report ? (
            <>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                Safely stops any active AI engine so nothing is locked, clears
                temporary scratch files, and verifies nothing was left on this PC.
              </p>

              <div className="bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl divide-y divide-[var(--border-subtle)] font-mono text-[11px]">
                <div className="px-3.5 py-2.5 flex justify-between gap-3">
                  <span className="font-sans text-[var(--text-muted)]">USB / App folder</span>
                  <span className="text-[var(--text-primary)] truncate max-w-[220px]">
                    {isolation?.portable_root}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex justify-between gap-3">
                  <span className="font-sans text-[var(--text-muted)]">Temp scratch files</span>
                  <span className="text-[var(--text-primary)] tabular-nums">
                    {formatBytes(isolation?.ephemeral_cache_bytes ?? 0)}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex justify-between gap-3">
                  <span className="font-sans text-[var(--text-muted)]">
                    Saved chats (kept on USB)
                  </span>
                  <span className="text-[var(--spruce-text)] tabular-nums">
                    {formatBytes(isolation?.db_bytes ?? 0)}
                  </span>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-[var(--text-primary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={wipeCaches}
                  onChange={(e) => setWipeCaches(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)] rounded"
                />
                <Trash size={14} className="text-[var(--text-muted)]" />
                <span>Delete temporary scratch files before unplugging</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)] cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handlePrepare}
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {busy ? "Stopping..." : "Stop AI & prepare to unplug"}
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[var(--spruce-soft)] border border-[var(--spruce-border)] flex items-start gap-3">
                <CheckCircle
                  size={22}
                  weight="fill"
                  className="text-[var(--spruce)] shrink-0"
                />
                <div className="space-y-1">
                  <div className="font-semibold text-[var(--spruce-text)] text-sm">
                    Safe to unplug — closing PARE...
                  </div>
                  <p className="text-[var(--text-primary)] leading-relaxed">
                    The AI stopped cleanly and cleared{" "}
                    <span className="font-mono tabular-nums font-semibold">
                      {formatBytes(report.bytes_freed)}
                    </span>{" "}
                    of temporary files. App will close automatically.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs font-medium text-[var(--spruce-text)]">
                <ShieldCheck size={15} weight="fill" />
                <span>
                  Zero trace on this PC:{" "}
                  {report.zero_trace_verified ? "Verified" : "Check folder"}
                </span>
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => api.quitApp()}
                  className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] font-semibold cursor-pointer transition-colors"
                >
                  Close app now
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
