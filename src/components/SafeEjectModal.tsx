import {
  CheckCircle,
  CircleNotch,
  Eject,
  ShieldCheck,
  Trash,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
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
  const [closing, setClosing] = useState(false);
  const [report, setReport] = useState<SafeEjectReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setReport(null);
      setError(null);
      setBusy(false);
      setClosing(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy && !closing) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, closing, setOpen]);

  if (!open) return null;

  const handlePrepare = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.safeEjectPrepare(wipeCaches);
      await refreshTelemetry().catch(() => {});
      setReport(res);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleExitApp = async () => {
    setClosing(true);
    setError(null);
    try {
      await api.quitApp();
    } catch (e) {
      setError(
        `Could not exit automatically (${String(e)}). Please close the window manually.`
      );
      setClosing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "var(--backdrop)" }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy && !closing) {
          setOpen(false);
        }
      }}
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
          {!busy && !closing && (
            <button
              onClick={() => setOpen(false)}
              aria-label="Close Safe Unplug modal"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1 rounded-md"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4 text-xs">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[var(--status-err-soft)] border border-[var(--status-err-border)] text-[var(--status-err-text)] flex items-start gap-2"
            >
              <WarningCircle
                size={15}
                className="text-[var(--status-err)] shrink-0 mt-0.5"
              />
              <span className="font-mono text-[11px] break-all">{error}</span>
            </div>
          )}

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
                  disabled={busy}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                <Trash size={14} className="text-[var(--text-muted)]" />
                <span>Delete temporary scratch files before unplugging</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                {error && (
                  <button
                    onClick={handleExitApp}
                    disabled={closing || busy}
                    className="h-8 px-3 rounded-lg bg-[var(--status-err-soft)] border border-[var(--status-err-border)] text-[var(--status-err-text)] font-medium cursor-pointer disabled:opacity-50 transition-colors duration-150 mr-auto"
                  >
                    Force exit app
                  </button>
                )}
                <button
                  onClick={() => setOpen(false)}
                  disabled={busy}
                  className="h-8 px-3 rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50 transition-colors duration-150"
                >
                  Cancel
                </button>
                <button
                  onClick={handlePrepare}
                  disabled={busy}
                  className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors duration-150"
                >
                  {busy && <CircleNotch size={13} className="animate-spin" />}
                  {busy
                    ? "Stopping & cleaning..."
                    : error
                    ? "Retry cleanup"
                    : "Stop AI & prepare to unplug"}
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
                    Ready to unplug safely
                  </div>
                  <p className="text-[var(--text-primary)] leading-relaxed">
                    Cleanup finished. All AI engines stopped and{" "}
                    <span className="font-mono tabular-nums font-medium">
                      {formatBytes(report.bytes_freed)}
                    </span>{" "}
                    of temporary files were cleared. Confirm below to exit PARE.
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

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setOpen(false)}
                  disabled={closing}
                  className="h-8 px-3 rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50 transition-colors duration-150"
                >
                  Keep using app
                </button>
                <button
                  onClick={handleExitApp}
                  disabled={closing}
                  className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors duration-150"
                >
                  {closing && <CircleNotch size={13} className="animate-spin" />}
                  {closing ? "Exiting..." : "Exit PARE"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
