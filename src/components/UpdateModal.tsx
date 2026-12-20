import {
  ArrowCircleUp,
  ArrowSquareOut,
  CheckCircle,
  DownloadSimple,
  ShieldCheck,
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "var(--backdrop)" }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pare-update-title"
        className="w-full max-w-lg bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-[var(--border-default)] bg-[var(--bg-panel)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ArrowCircleUp size={17} className="text-[var(--accent)]" weight="bold" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="pare-update-title"
                  className="text-sm font-medium text-[var(--text-primary)]"
                >
                  PARE v{updateInfo.latest_version} is available
                </h2>
                {updateInfo.prerelease && (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--status-warn-soft)] text-[var(--status-warn-text)] text-[11px] font-medium">
                    Pre-release
                  </span>
                )}
              </div>
              <p className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                v{updateInfo.current_version} -&gt; v{updateInfo.latest_version} ·{" "}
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
              <X size={15} />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4 text-xs">
          {updateDownload.error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[var(--status-err-soft)] border border-[var(--status-err-border)] text-[var(--status-err-text)] flex items-start gap-2"
            >
              <WarningCircle
                size={14}
                className="text-[var(--status-err)] shrink-0 mt-0.5"
              />
              <span className="font-mono break-all">{updateDownload.error}</span>
            </div>
          )}

          {updateInfo.release_notes ? (
            <div className="bg-[var(--bg-panel)] border border-[var(--border-default)] rounded-lg p-3.5 max-h-52 overflow-y-auto pare-markdown text-xs text-[var(--text-secondary)]">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {updateInfo.release_notes}
              </ReactMarkdown>
            </div>
          ) : (
            <p className="text-[var(--text-secondary)] leading-relaxed">
              A newer portable release of PARE is ready on GitHub. Your models, runtimes, and chat history stay untouched inside .pare/.
            </p>
          )}

          <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5 text-[var(--status-ok-text)]">
              <ShieldCheck size={13} weight="fill" />
              {updateInfo.checksum_url
                ? "Verified via GitHub SHA256SUMS.txt"
                : "Swaps PARE.exe in place with zero host trace"}
            </span>
            <a
              href={updateInfo.release_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
            >
              Release notes
              <ArrowSquareOut size={11} />
            </a>
          </div>

          {(isDownloading || isVerifying) && (
            <div className="space-y-2 pt-2 border-t border-[var(--border-soft)]">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  {isVerifying
                    ? "Verifying SHA-256 checksum..."
                    : `Downloading ${updateInfo.asset_name}...`}
                </span>
                {!isVerifying && (
                  <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                    {updateDownload.totalBytes > 0 ? `${pct.toFixed(0)}% · ` : ""}
                    {formatBytes(updateDownload.downloadedBytes)}
                  </span>
                )}
              </div>
              <div className="h-[3px] rounded-full bg-[var(--bg-strong)] overflow-hidden">
                {isVerifying ? (
                  <div className="h-full bg-[var(--status-ok)] pare-progress-indeterminate" />
                ) : (
                  <div
                    className="h-full bg-[var(--accent)] transition-all duration-150"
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
            <div className="p-3.5 rounded-lg bg-[var(--status-ok-soft)] border border-[var(--status-ok-border)] flex items-start gap-2.5">
              <CheckCircle
                size={16}
                weight="fill"
                className="text-[var(--status-ok)] shrink-0 mt-0.5"
              />
              <div className="space-y-0.5">
                <div className="font-medium text-[var(--status-ok-text)]">
                  Update verified and ready to apply
                </div>
                <p className="text-[var(--text-primary)] leading-relaxed">
                  Restarting stops active AI engines, replaces{" "}
                  <span className="font-mono">PARE.exe</span> in place, and reopens automatically.
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border-soft)]">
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
                  className="h-8 px-3 rounded-lg bg-[var(--status-err-soft)] border border-[var(--status-err-border)] text-[var(--status-err-text)] font-medium cursor-pointer transition-colors duration-150"
                >
                  Cancel download
                </button>
              ) : (
                <button
                  onClick={() => setOpen(false)}
                  disabled={isVerifying}
                  className="h-8 px-3 rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:text-[var(--text-disabled)] cursor-pointer transition-colors duration-150"
                >
                  Later
                </button>
              )}

              {isReady ? (
                <button
                  onClick={applyUpdateAndRestart}
                  className="h-8 px-3.5 rounded-lg bg-[var(--status-ok)] hover:opacity-90 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
                >
                  <ArrowCircleUp size={13} weight="bold" />
                  Restart & install now
                </button>
              ) : !isDownloading && !isVerifying ? (
                <button
                  onClick={downloadUpdate}
                  className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
                >
                  <DownloadSimple size={14} weight="bold" />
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
