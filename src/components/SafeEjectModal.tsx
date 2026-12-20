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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "var(--backdrop)" }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="safe-unplug-title"
        className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-[var(--border-default)] bg-[var(--bg-panel)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Eject size={15} className="text-[var(--accent)]" weight="bold" />
            <h2
              id="safe-unplug-title"
              className="text-sm font-medium text-[var(--text-primary)]"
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
            <X size={15} />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {!report ? (
            <>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                Stops any active AI engine cleanly, clears temporary scratch files, and verifies nothing was left on this computer.
              </p>

              <div className="bg-[var(--bg-panel)] border border-[var(--border-default)] rounded-lg divide-y divide-[var(--border-soft)] font-mono text-[11px]">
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
                  <span className="text-[var(--status-ok-text)] tabular-nums">
                    {formatBytes(isolation?.db_bytes ?? 0)}
                  </span>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-[var(--text-primary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={wipeCaches}
                  onChange={(e) => setWipeCaches(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                <Trash size={14} className="text-[var(--text-muted)]" />
                <span>Delete temporary scratch files before unplugging</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setOpen(false)}
                  className="h-8 px-3 rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors duration-150"
                >
                  Cancel
                </button>
                <button
                  onClick={handlePrepare}
                  disabled={busy}
                  className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] font-medium cursor-pointer disabled:opacity-50 transition-colors duration-150"
                >
                  {busy ? "Stopping..." : "Stop AI & prepare to unplug"}
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-[var(--status-ok-soft)] border border-[var(--status-ok-border)] flex items-start gap-2.5">
                <CheckCircle
                  size={18}
                  weight="fill"
                  className="text-[var(--status-ok)] shrink-0 mt-0.5"
                />
                <div className="space-y-1">
                  <div className="font-medium text-[var(--status-ok-text)] text-sm">
                    Safe to unplug. Closing PARE...
                  </div>
                  <p className="text-[var(--text-primary)] leading-relaxed">
                    The AI stopped cleanly and cleared{" "}
                    <span className="font-mono tabular-nums font-medium">
                      {formatBytes(report.bytes_freed)}
                    </span>{" "}
                    of temporary files. App will close automatically.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs font-medium text-[var(--status-ok-text)]">
                <ShieldCheck size={14} weight="fill" />
                <span>
                  Zero trace on this PC:{" "}
                  {report.zero_trace_verified ? "Verified" : "Check folder"}
                </span>
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => api.quitApp()}
                  className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] font-medium cursor-pointer transition-colors duration-150"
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
