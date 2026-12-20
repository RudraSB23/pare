import {
  ArrowCircleUp,
  ArrowClockwise,
  ArrowSquareOut,
  CheckCircle,
  CircleNotch,
  Cpu,
  DownloadSimple,
  Eject,
  HardDrive,
  ShieldCheck,
  WarningCircle,
  Wrench,
} from "@phosphor-icons/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { formatBytes, formatEta, formatSpeed } from "../lib/format";
import { usePareStore } from "../store/usePareStore";

export function SettingsView() {
  const appVersion = usePareStore((s) => s.appVersion);
  const appSettings = usePareStore((s) => s.appSettings);
  const saveAppSettings = usePareStore((s) => s.saveAppSettings);
  const theme = usePareStore((s) => s.theme);
  const setTheme = usePareStore((s) => s.setTheme);
  const updateInfo = usePareStore((s) => s.updateInfo);
  const checkingUpdates = usePareStore((s) => s.checkingUpdates);
  const updateError = usePareStore((s) => s.updateError);
  const lastUpdateCheckedAt = usePareStore((s) => s.lastUpdateCheckedAt);
  const updateDownload = usePareStore((s) => s.updateDownload);
  const checkForUpdates = usePareStore((s) => s.checkForUpdates);
  const downloadUpdate = usePareStore((s) => s.downloadUpdate);
  const cancelUpdateDownload = usePareStore((s) => s.cancelUpdateDownload);
  const applyUpdateAndRestart = usePareStore((s) => s.applyUpdateAndRestart);
  const setUpdateModalOpen = usePareStore((s) => s.setUpdateModalOpen);

  const isolation = usePareStore((s) => s.isolation);
  const setTab = usePareStore((s) => s.setTab);
  const setSetupWizardOpen = usePareStore((s) => s.setSetupWizardOpen);
  const setEjectModalOpen = usePareStore((s) => s.setEjectModalOpen);

  const isDownloading = updateDownload.status === "downloading";
  const isVerifying = updateDownload.status === "verifying";
  const isReadyToInstall =
    updateDownload.status === "ready" || Boolean(updateInfo?.staged_path);
  const hasUpdate = Boolean(updateInfo?.update_available);
  const dlPct =
    updateDownload.totalBytes > 0
      ? Math.min(
          100,
          (updateDownload.downloadedBytes / updateDownload.totalBytes) * 100
        )
      : 0;

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)] p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Page Header */}
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-normal tracking-[-0.015em] text-[var(--text-primary)]">
              App settings
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Appearance, GitHub updates, startup defaults, and portable drive tools. Hardware overrides live in Device.
            </p>
          </div>

          <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
            PARE v{appVersion}
          </span>
        </div>

        {/* 1. App Updates Panel */}
        <section className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-[16px] font-medium text-[var(--text-primary)]">
                  App updates
                </h2>
                {checkingUpdates ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[11px] font-medium text-[var(--text-secondary)]">
                    <CircleNotch size={11} className="animate-spin text-[var(--accent)]" />
                    Checking GitHub...
                  </span>
                ) : isReadyToInstall && updateInfo ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--status-ok-soft)] text-[11px] font-medium text-[var(--status-ok-text)]">
                    <CheckCircle size={11} weight="fill" />
                    Ready to install · v{updateInfo.latest_version}
                  </span>
                ) : hasUpdate && updateInfo ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[11px] font-medium text-[var(--accent-text)]">
                    <ArrowCircleUp size={11} weight="bold" />
                    Update available · v{updateInfo.latest_version}
                  </span>
                ) : updateInfo ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--status-ok-soft)] text-[11px] font-medium text-[var(--status-ok-text)]">
                    <CheckCircle size={11} weight="fill" />
                    Up to date
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Checks{" "}
                <span className="font-mono text-[var(--text-primary)]">
                  RudraSB23/pare
                </span>{" "}
                on GitHub Releases and verifies SHA-256 before replacing{" "}
                <span className="font-mono text-[var(--text-primary)]">PARE.exe</span>.
                {lastUpdateCheckedAt && (
                  <span className="text-[var(--text-muted)]">
                    {" "}
                    · Last checked{" "}
                    {new Date(lastUpdateCheckedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => checkForUpdates(false)}
                disabled={checkingUpdates || isDownloading || isVerifying}
                className="h-8 px-3 rounded-lg bg-[var(--bg-panel)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] disabled:text-[var(--text-disabled)] disabled:pointer-events-none text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
              >
                <ArrowClockwise
                  size={13}
                  className={checkingUpdates ? "animate-spin text-[var(--accent)]" : ""}
                />
                {checkingUpdates ? "Checking..." : "Check for updates"}
              </button>

              {isReadyToInstall ? (
                <button
                  onClick={applyUpdateAndRestart}
                  className="h-8 px-3.5 rounded-lg bg-[var(--status-ok)] hover:opacity-90 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
                >
                  <ArrowCircleUp size={13} weight="bold" />
                  Restart & install
                </button>
              ) : hasUpdate && !isDownloading && !isVerifying ? (
                <button
                  onClick={downloadUpdate}
                  className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
                >
                  <DownloadSimple size={13} weight="bold" />
                  Download & update
                </button>
              ) : null}
            </div>
          </div>

          {(updateError || updateDownload.error) && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[var(--status-err-soft)] border border-[var(--status-err-border)] text-xs text-[var(--status-err-text)] flex items-start gap-2"
            >
              <WarningCircle
                size={14}
                className="text-[var(--status-err)] shrink-0 mt-0.5"
              />
              <span className="font-mono break-all">
                {updateDownload.error ?? updateError}
              </span>
            </div>
          )}

          {(isDownloading || isVerifying) && (
            <div className="pt-4 border-t border-[var(--border-soft)] space-y-2">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  {isVerifying
                    ? "Verifying SHA-256 checksum..."
                    : `Downloading ${updateInfo?.asset_name ?? "PARE.exe"}...`}
                </span>
                <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] text-[var(--text-secondary)]">
                  {!isVerifying && (
                    <span>
                      {updateDownload.totalBytes > 0 ? `${dlPct.toFixed(0)}% · ` : ""}
                      {formatBytes(updateDownload.downloadedBytes)}
                      {updateDownload.totalBytes > 0
                        ? ` / ${formatBytes(updateDownload.totalBytes)}`
                        : ""}
                      {updateDownload.speedBps > 0
                        ? ` · ${formatSpeed(updateDownload.speedBps)}`
                        : ""}
                      {updateDownload.etaSecs !== null
                        ? ` · ETA ${formatEta(updateDownload.etaSecs)}`
                        : ""}
                    </span>
                  )}
                  {isDownloading && (
                    <button
                      onClick={cancelUpdateDownload}
                      className="font-sans text-[var(--status-err-text)] hover:underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
              <div className="h-[3px] rounded-full bg-[var(--bg-strong)] overflow-hidden">
                {isVerifying ? (
                  <div className="h-full bg-[var(--status-ok)] pare-progress-indeterminate" />
                ) : (
                  <div
                    className="h-full bg-[var(--accent)] transition-all duration-150"
                    style={{
                      width: `${updateDownload.totalBytes > 0 ? dlPct : 35}%`,
                    }}
                  />
                )}
              </div>
            </div>
          )}

          {hasUpdate && updateInfo && (
            <div className="pt-4 border-t border-[var(--border-soft)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-[var(--text-primary)]">
                    {updateInfo.release_name}
                  </span>
                  {updateInfo.prerelease && (
                    <span className="px-2 py-0.5 rounded-full bg-[var(--status-warn-soft)] text-[var(--status-warn-text)] text-[11px] font-medium">
                      Pre-release
                    </span>
                  )}
                  <span className="font-mono tabular-nums text-[var(--text-muted)]">
                    {formatBytes(updateInfo.asset_size)}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setUpdateModalOpen(true)}
                    className="text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    Open update dialog
                  </button>
                  <a
                    href={updateInfo.release_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                  >
                    GitHub release
                    <ArrowSquareOut size={12} />
                  </a>
                </div>
              </div>

              {updateInfo.release_notes && (
                <div className="pare-markdown text-xs text-[var(--text-secondary)] max-h-40 overflow-y-auto pr-1">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {updateInfo.release_notes}
                  </ReactMarkdown>
                </div>
              )}
            </div>
          )}

          <div className="pt-4 border-t border-[var(--border-soft)] divide-y divide-[var(--border-soft)] text-xs">
            <label
              htmlFor="set-auto-check"
              className="py-3 flex items-center justify-between gap-4 cursor-pointer"
            >
              <div>
                <div className="font-medium text-[var(--text-primary)]">
                  Check for updates automatically on startup
                </div>
                <div className="text-[var(--text-secondary)] mt-0.5">
                  Quietly checks GitHub Releases once after PARE launches (skipped if offline).
                </div>
              </div>
              <input
                id="set-auto-check"
                type="checkbox"
                checked={appSettings.auto_check_updates}
                onChange={(e) =>
                  saveAppSettings({ auto_check_updates: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--accent)] shrink-0"
              />
            </label>

            <label
              htmlFor="set-auto-dl"
              className="py-3 flex items-center justify-between gap-4 cursor-pointer"
            >
              <div>
                <div className="font-medium text-[var(--text-primary)]">
                  Download updates automatically in the background
                </div>
                <div className="text-[var(--text-secondary)] mt-0.5">
                  Downloads and SHA-256 verifies new builds into{" "}
                  <span className="font-mono">.pare/temp/</span>, then prompts to restart.
                </div>
              </div>
              <input
                id="set-auto-dl"
                type="checkbox"
                checked={appSettings.auto_download_updates}
                onChange={(e) =>
                  saveAppSettings({ auto_download_updates: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--accent)] shrink-0"
              />
            </label>

            <label
              htmlFor="set-prerelease"
              className="py-3 flex items-center justify-between gap-4 cursor-pointer"
            >
              <div>
                <div className="font-medium text-[var(--text-primary)]">
                  Include pre-release builds
                </div>
                <div className="text-[var(--text-secondary)] mt-0.5">
                  Opt in to beta and release-candidate builds before stable release.
                </div>
              </div>
              <input
                id="set-prerelease"
                type="checkbox"
                checked={appSettings.include_prereleases}
                onChange={(e) =>
                  saveAppSettings({ include_prereleases: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--accent)] shrink-0"
              />
            </label>

            {appSettings.skipped_version && (
              <div className="pt-3 flex items-center justify-between gap-3">
                <span className="text-[var(--text-muted)]">
                  Currently skipping updates for{" "}
                  <span className="font-mono text-[var(--text-primary)]">
                    v{appSettings.skipped_version}
                  </span>
                </span>
                <button
                  onClick={() => saveAppSettings({ skipped_version: null })}
                  className="text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  Reset skipped version
                </button>
              </div>
            )}
          </div>
        </section>

        {/* 2. Appearance & Startup Defaults */}
        <section className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-[16px] font-medium text-[var(--text-primary)]">
              Appearance & startup defaults
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Applied automatically each time PARE launches.
            </p>
          </div>

          <div className="divide-y divide-[var(--border-soft)] border-t border-[var(--border-soft)] text-xs">
            <div className="py-3.5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[var(--text-primary)]">
                  Color theme
                </div>
                <div className="text-[var(--text-secondary)] mt-0.5">
                  Warm Cream Light paper canvas or Matte Charcoal Dark mode.
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-soft)] w-44">
                {(["light", "dark"] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setTheme(mode)}
                    className={`py-1 rounded-md text-xs capitalize cursor-pointer transition-colors duration-150 ${
                      theme === mode
                        ? "bg-[var(--bg-card)] text-[var(--text-primary)] font-medium border border-[var(--border-default)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent"
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <label
              htmlFor="set-start-incognito"
              className="py-3.5 flex items-center justify-between gap-4 cursor-pointer"
            >
              <div>
                <div className="font-medium text-[var(--text-primary)]">
                  Start in Incognito mode (RAM only)
                </div>
                <div className="text-[var(--text-secondary)] mt-0.5">
                  Keep new sessions strictly in memory so nothing writes to{" "}
                  <span className="font-mono">.pare/pare.db</span> or{" "}
                  <span className="font-mono">.pare/outputs/</span>.
                </div>
              </div>
              <input
                id="set-start-incognito"
                type="checkbox"
                checked={appSettings.start_in_incognito}
                onChange={(e) =>
                  saveAppSettings({ start_in_incognito: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--accent)] shrink-0"
              />
            </label>

            <label
              htmlFor="set-default-web"
              className="py-3.5 flex items-center justify-between gap-4 cursor-pointer"
            >
              <div>
                <div className="font-medium text-[var(--text-primary)]">
                  Enable Web: Auto on launch
                </div>
                <div className="text-[var(--text-secondary)] mt-0.5">
                  Allows smart on-demand web search and URL reading when queries need live data.
                </div>
              </div>
              <input
                id="set-default-web"
                type="checkbox"
                checked={appSettings.default_web_search}
                onChange={(e) =>
                  saveAppSettings({ default_web_search: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--accent)] shrink-0"
              />
            </label>

            <div className="py-3.5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[var(--text-primary)]">
                  Default thinking & reasoning preset
                </div>
                <div className="text-[var(--text-secondary)] mt-0.5">
                  Sets the starting reasoning depth for new chat sessions.
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-soft)] w-60">
                {(["none", "low", "high", "max"] as const).map((level) => (
                  <button
                    key={level}
                    onClick={() =>
                      saveAppSettings({ default_reasoning_effort: level })
                    }
                    className={`py-1 rounded-md text-xs capitalize cursor-pointer transition-colors duration-150 ${
                      appSettings.default_reasoning_effort === level
                        ? "bg-[var(--bg-card)] text-[var(--text-primary)] font-medium border border-[var(--border-default)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent"
                    }`}
                  >
                    {level}
                  </button>
                ))}
              </div>
            </div>

            <label
              htmlFor="set-clear-exit"
              className="py-3.5 flex items-center justify-between gap-4 cursor-pointer"
            >
              <div>
                <div className="font-medium text-[var(--text-primary)]">
                  Clear temporary files on close
                </div>
                <div className="text-[var(--text-secondary)] mt-0.5">
                  Wipes <span className="font-mono">.pare/temp/</span>,{" "}
                  <span className="font-mono">.pare/cuda_cache/</span>, and{" "}
                  <span className="font-mono">.pare/hf_cache/</span> automatically when PARE exits.
                </div>
              </div>
              <input
                id="set-clear-exit"
                type="checkbox"
                checked={appSettings.clear_cache_on_exit}
                onChange={(e) =>
                  saveAppSettings({ clear_cache_on_exit: e.target.checked })
                }
                className="w-4 h-4 accent-[var(--accent)] shrink-0"
              />
            </label>
          </div>
        </section>

        {/* 3. Portable Storage & Shortcuts */}
        <section className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-medium text-[var(--text-primary)]">
                Portable storage & tools
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Quick access to runtime setup, hardware limits, and safe USB ejection.
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                isolation?.zero_trace_verified
                  ? "text-[var(--status-ok-text)]"
                  : "text-[var(--status-warn-text)]"
              }`}
            >
              <ShieldCheck size={13} weight="fill" />
              {isolation?.zero_trace_verified ? "Zero trace verified" : "Check folder"}
            </span>
          </div>

          <div className="divide-y divide-[var(--border-soft)] border-t border-[var(--border-soft)] text-xs">
            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-[var(--text-secondary)] inline-flex items-center gap-2">
                <HardDrive size={14} className="text-[var(--text-muted)]" />
                Portable drive root
              </span>
              <span className="font-mono text-[var(--text-primary)] truncate max-w-[360px]">
                {isolation?.portable_root ?? "..."}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-[var(--text-secondary)]">
                Saved chats database (.pare/pare.db)
              </span>
              <span className="font-mono tabular-nums text-[var(--text-primary)]">
                {formatBytes(isolation?.db_bytes ?? 0)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-[var(--text-secondary)]">
                Temporary scratch & CUDA cache
              </span>
              <span className="font-mono tabular-nums text-[var(--text-primary)]">
                {formatBytes(isolation?.ephemeral_cache_bytes ?? 0)}
              </span>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap gap-2">
            <button
              onClick={() => setSetupWizardOpen(true)}
              className="h-8 px-3 rounded-lg bg-[var(--bg-panel)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
            >
              <Wrench size={13} className="text-[var(--accent)]" />
              Setup & AI engines
            </button>
            <button
              onClick={() => setTab("hardware")}
              className="h-8 px-3 rounded-lg bg-[var(--bg-panel)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
            >
              <Cpu size={13} className="text-[var(--text-muted)]" />
              Device & hardware settings
            </button>
            <button
              onClick={() => setEjectModalOpen(true)}
              className="h-8 px-3 rounded-lg bg-[var(--bg-panel)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
            >
              <Eject size={13} weight="bold" className="text-[var(--accent)]" />
              Safe unplug
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
