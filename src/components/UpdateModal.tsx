import {
  ArrowSquareOut,
  CheckCircle,
  DownloadSimple,
  ShieldCheck,
  Sparkle,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { formatBytes, formatEta, formatSpeed } from "../lib/format";
import { usePareStore } from "../store/usePareStore";

export function UpdateModal() {
  const open = usePareStore((s) => s.updateModalOpen);
  const setOpen = usePareStore((s) => s.setUpdateModalOpen);
  const updateInfo = usePareStore((s) => s.updateInfo);
  const updateDownload = usePareStore((s) => s.updateDownload);
  const downloadUpdate = usePareStore((s) => s.downloadUpdate);
  const cancelUpdateDownload = usePareStore((s) => s.cancelUpdateDownload);
  const applyUpdateAndRestart = usePareStore((s) => s.applyUpdateAndRestart);
  const skipCurrentUpdate = usePareStore((s) => s.skipCurrentUpdate);

  if (!open || !updateInfo || !updateInfo.update_available) return null;

  const isDownloading = updateDownload.status === "downloading";
  const isVerifying = updateDownload.status === "verifying";
  const isReady =
    updateDownload.status === "ready" || Boolean(updateInfo.staged_path);
  const pct =
    updateDownload.totalBytes > 0
      ? Math.min(
          100,
          (updateDownload.downloadedBytes / updateDownload.totalBytes) * 100
        )
      : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pare-update-title"
        className="w-full max-w-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-2xl shadow-[var(--shadow-elevated)] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] inline-flex items-center justify-center shrink-0">
              <Sparkle size={17} className="text-[var(--accent)]" weight="fill" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="pare-update-title"
                  className="text-sm font-semibold text-[var(--text-primary)]"
                >
                  PARE v{updateInfo.latest_version} is available
                </h2>
                {updateInfo.prerelease && (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--ochre-soft)] border border-[var(--ochre-border)] text-[var(--ochre-text)] text-[11px] font-medium">
                    Pre-release
                  </span>
                )}
              </div>
              <p className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                v{updateInfo.current_version} → v{updateInfo.latest_version} ·{" "}
                {formatBytes(updateInfo.asset_size)}
              </p>
            </div>
          </div>

          {!isDownloading && !isVerifying && (
            <button
              onClick={() => setOpen(false)}
              aria-label="Close update dialog"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1 rounded-md"
            >
              <X size={17} />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4 text-xs">
          {updateDownload.error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger-border)] text-[var(--danger-text)] flex items-start gap-2"
            >
              <WarningCircle
                size={15}
                className="text-[var(--danger)] shrink-0 mt-0.5"
              />
              <span className="font-mono break-all">{updateDownload.error}</span>
            </div>
          )}

          {updateInfo.release_notes ? (
            <div className="bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl p-3.5 max-h-52 overflow-y-auto pare-markdown text-xs text-[var(--text-secondary)]">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {updateInfo.release_notes}
              </ReactMarkdown>
            </div>
          ) : (
            <p className="text-[var(--text-secondary)] leading-relaxed">
              A newer portable release of PARE is ready on GitHub. Your models,
              runtimes, and chat history stay untouched on your drive.
            </p>
          )}

          <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5 text-[var(--spruce-text)]">
              <ShieldCheck size={14} weight="fill" />
              {updateInfo.checksum_url
                ? "Verified via GitHub SHA256SUMS.txt"
                : "Swaps PARE.exe in place with zero host trace"}
            </span>
            <a
              href={updateInfo.release_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[var(--sky-text)] hover:underline"
            >
              Release notes
              <ArrowSquareOut size={11} />
            </a>
          </div>

          {(isDownloading || isVerifying) && (
            <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[var(--accent-text)]">
                  {isVerifying
                    ? "Verifying SHA-256 checksum..."
                    : `Downloading ${updateInfo.asset_name}...`}
                </span>
                {!isVerifying && (
                  <span className="font-mono tabular-nums text-[var(--spruce-text)]">
                    {updateDownload.totalBytes > 0 ? `${pct.toFixed(0)}% · ` : ""}
                    {formatBytes(updateDownload.downloadedBytes)}
                  </span>
                )}
              </div>
              <div className="h-2 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                {isVerifying ? (
                  <div className="h-full bg-[var(--spruce)] pare-progress-indeterminate" />
                ) : (
                  <div
                    className="h-full bg-[var(--accent)] transition-all duration-200"
                    style={{
                      width: `${updateDownload.totalBytes > 0 ? pct : 35}%`,
                    }}
                  />
                )}
              </div>
              {!isVerifying && (
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                  <span>{formatSpeed(updateDownload.speedBps)}</span>
                  <span>ETA {formatEta(updateDownload.etaSecs)}</span>
                </div>
              )}
            </div>
          )}

          {isReady && (
            <div className="p-3.5 rounded-xl bg-[var(--spruce-soft)] border border-[var(--spruce-border)] flex items-start gap-2.5">
              <CheckCircle
                size={18}
                weight="fill"
                className="text-[var(--spruce)] shrink-0 mt-0.5"
              />
              <div className="space-y-0.5">
                <div className="font-semibold text-[var(--spruce-text)]">
                  Update verified & ready to apply
                </div>
                <p className="text-[var(--text-primary)] leading-relaxed">
                  Clicking restart stops active AI engines, swaps{" "}
                  <span className="font-mono">PARE.exe</span> in place, and
                  reopens automatically.
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border-subtle)]">
            {!isDownloading && !isVerifying ? (
              <button
                onClick={skipCurrentUpdate}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Skip this version
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              {isDownloading ? (
                <button
                  onClick={cancelUpdateDownload}
                  className="px-3.5 py-2 rounded-lg bg-[var(--danger-soft)] hover:bg-[rgba(224,90,90,0.24)] border border-[var(--danger-border)] text-[var(--danger-text)] font-medium cursor-pointer transition-colors"
                >
                  Cancel download
                </button>
              ) : (
                <button
                  onClick={() => setOpen(false)}
                  disabled={isVerifying}
                  className="px-3.5 py-2 rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)] disabled:text-[var(--text-muted)] cursor-pointer transition-colors"
                >
                  Later
                </button>
              )}

              {isReady ? (
                <button
                  onClick={applyUpdateAndRestart}
                  className="px-4 py-2 rounded-lg bg-[var(--spruce)] hover:brightness-110 text-[#0B1913] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all"
                >
                  <Sparkle size={14} weight="fill" />
                  Restart & install now
                </button>
              ) : !isDownloading && !isVerifying ? (
                <button
                  onClick={downloadUpdate}
                  className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <DownloadSimple size={15} weight="bold" />
                  Download & update
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
