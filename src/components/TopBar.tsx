import {
  ArrowCircleUp,
  Detective,
  DownloadSimple,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useLoadingEta } from "../lib/useLoadingEta";
import { usePareStore } from "../store/usePareStore";

export function TopBar() {
  const bootstrapping = usePareStore((s) => s.bootstrapping);
  const runtime = usePareStore((s) => s.runtime);
  const runtimeLoading = usePareStore((s) => s.runtimeLoading);
  const incognito = usePareStore((s) => s.incognito);
  const toggleIncognito = usePareStore((s) => s.toggleIncognito);
  const downloads = usePareStore((s) => s.downloads);
  const setupStatus = usePareStore((s) => s.setupStatus);
  const setSetupWizardOpen = usePareStore((s) => s.setSetupWizardOpen);
  const updateInfo = usePareStore((s) => s.updateInfo);
  const updateDownload = usePareStore((s) => s.updateDownload);
  const appSettings = usePareStore((s) => s.appSettings);
  const setUpdateModalOpen = usePareStore((s) => s.setUpdateModalOpen);
  const openModelsDiscover = usePareStore((s) => s.openModelsDiscover);
  const errorBanner = usePareStore((s) => s.errorBanner);
  const setErrorBanner = usePareStore((s) => s.setErrorBanner);

  const isLoading = runtimeLoading || (runtime.running && !runtime.ready);
  const loadEta = useLoadingEta();
  const isReady = runtime.running && runtime.ready;
  const activeDls = Object.values(downloads).filter((d) => d.status === "downloading");
  const firstDl = activeDls[0];
  const firstDlPct =
    firstDl && firstDl.total_bytes > 0
      ? Math.round((firstDl.downloaded_bytes / firstDl.total_bytes) * 100)
      : 0;

  return (
    <header className="shrink-0 bg-[var(--bg-panel)] border-b border-[var(--border-default)]">
      <div className="h-12 px-4 flex items-center justify-between gap-3">
        {/* Identity & Calm Runtime Status */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
            <span className="font-semibold text-[13.5px] tracking-tight text-[var(--text-primary)]">
              PARE
            </span>
          </div>

          <div className="h-3.5 w-px bg-[var(--border-default)] shrink-0" />

          <div className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] min-w-0">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                bootstrapping
                  ? "bg-[var(--accent)] animate-pulse"
                  : isLoading
                  ? "bg-[var(--status-warn)] animate-pulse"
                  : isReady
                  ? "bg-[var(--status-ok)]"
                  : "bg-[var(--text-disabled)]"
              }`}
            />
            {bootstrapping ? (
              <span>Starting up...</span>
            ) : isLoading ? (
              <span className="text-[var(--status-warn-text)] font-medium truncate">
                Loading model{loadEta.etaLabel ? ` · ${loadEta.etaLabel}` : "..."}
              </span>
            ) : isReady ? (
              <span className="text-[var(--text-primary)] font-medium truncate">
                {runtime.model_name ? `${runtime.model_name} · ` : "Ready · "}
                {runtime.engine === "stable_diffusion"
                  ? `Images (${runtime.backend_used})`
                  : runtime.backend_used.toUpperCase()}
              </span>
            ) : (
              <span className="text-[var(--text-muted)]">Idle</span>
            )}
          </div>
        </div>

        {/* Global Alerts & Single Incognito Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          {updateInfo?.update_available &&
            appSettings.skipped_version !== updateInfo.latest_version && (
              <button
                onClick={() => setUpdateModalOpen(true)}
                title={`PARE v${updateInfo.latest_version} available on GitHub`}
                className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150 shrink-0 ${
                  updateDownload.status === "ready" || updateInfo.staged_path
                    ? "bg-[var(--status-ok-soft)] border-[var(--status-ok-border)] text-[var(--status-ok-text)]"
                    : "bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-text)]"
                }`}
              >
                <ArrowCircleUp size={14} weight="bold" />
                <span>
                  {updateDownload.status === "ready" || updateInfo.staged_path
                    ? "Restart to update"
                    : `v${updateInfo.latest_version}`}
                </span>
              </button>
            )}

          {setupStatus?.needs_setup && (
            <button
              onClick={() => setSetupWizardOpen(true)}
              className="h-8 px-2.5 rounded-lg bg-[var(--status-warn-soft)] border border-[var(--status-warn-border)] text-[var(--status-warn-text)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150 shrink-0"
            >
              <DownloadSimple size={13} weight="bold" />
              Setup required
            </button>
          )}

          {activeDls.length > 0 && (
            <button
              onClick={openModelsDiscover}
              title={`Downloading ${firstDl?.filename ?? "model"}`}
              className="h-8 px-2.5 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-text)] text-xs font-mono tabular-nums inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150 shrink-0"
            >
              <DownloadSimple size={13} />
              <span>
                {activeDls.length > 1
                  ? `${activeDls.length} · ${firstDlPct}%`
                  : `${firstDlPct}%`}
              </span>
            </button>
          )}

          <button
            onClick={toggleIncognito}
            title={
              incognito
                ? "Turn off Incognito mode (clears temporary chat and images)"
                : "Incognito mode: nothing is saved to your USB drive or this computer"
            }
            className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150 shrink-0 ${
              incognito
                ? "bg-[var(--status-warn-soft)] border-[var(--status-warn-border)] text-[var(--status-warn-text)]"
                : "bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Detective size={14} weight={incognito ? "fill" : "regular"} />
            <span>{incognito ? "Incognito on" : "Incognito"}</span>
          </button>
        </div>
      </div>

      {(bootstrapping || isLoading) && (
        <div className="h-[2px] w-full bg-[var(--bg-subtle)] overflow-hidden">
          <div
            className={`h-full pare-progress-indeterminate ${
              isLoading ? "bg-[var(--status-warn)]" : "bg-[var(--accent)]"
            }`}
          />
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="px-4 py-2 bg-[var(--status-err-soft)] border-t border-[var(--status-err-border)] flex items-center justify-between gap-3 text-xs text-[var(--status-err-text)]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <WarningCircle size={14} className="text-[var(--status-err)] shrink-0" />
            <span className="truncate font-mono">{errorBanner}</span>
          </div>
          <button
            onClick={() => setErrorBanner(null)}
            aria-label="Dismiss error"
            className="text-[var(--status-err-text)] hover:opacity-75 shrink-0 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </header>
  );
}
