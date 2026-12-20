import {
  ArrowCircleUp,
  CircleNotch,
  Detective,
  DownloadSimple,
  Play,
  Sliders,
  Stop,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useState } from "react";
import { formatBytes } from "../lib/format";
import { useLoadingEta } from "../lib/useLoadingEta";
import { usePareStore } from "../store/usePareStore";
import { Select } from "./Select";

export function TopBar() {
  const localModels = usePareStore((s) => s.localModels);
  const bootstrapping = usePareStore((s) => s.bootstrapping);
  const runtime = usePareStore((s) => s.runtime);
  const runtimeLoading = usePareStore((s) => s.runtimeLoading);
  const hardware = usePareStore((s) => s.hardware);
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
  const setTab = usePareStore((s) => s.setTab);
  const startLlm = usePareStore((s) => s.startLlm);
  const startSd = usePareStore((s) => s.startSd);
  const stopEngine = usePareStore((s) => s.stopEngine);
  const errorBanner = usePareStore((s) => s.errorBanner);
  const setErrorBanner = usePareStore((s) => s.setErrorBanner);

  const [selectedPath, setSelectedPath] = useState<string>("");

  const effectiveSelected =
    selectedPath ||
    runtime.model_path ||
    localModels.find((m) => m.kind !== "image")?.path ||
    localModels[0]?.path ||
    "";

  const targetModel = localModels.find((m) => m.path === effectiveSelected);

  const isLoading = runtimeLoading || (runtime.running && !runtime.ready);
  const loadEta = useLoadingEta();
  const isReady = runtime.running && runtime.ready;
  const activeDls = Object.values(downloads).filter((d) => d.status === "downloading");
  const firstDl = activeDls[0];
  const firstDlPct =
    firstDl && firstDl.total_bytes > 0
      ? Math.round((firstDl.downloaded_bytes / firstDl.total_bytes) * 100)
      : 0;

  const modelOptions = localModels.map((m) => ({
    value: m.path,
    label: m.name,
    tag: m.kind === "vision" ? "Vision" : m.kind === "image" ? "Image" : undefined,
    meta: formatBytes(m.size_bytes + m.mmproj_size_bytes),
  }));

  const handleLaunch = async () => {
    if (!targetModel) return;
    if (targetModel.kind === "image") {
      await startSd(targetModel.path);
    } else {
      await startLlm(targetModel.path);
    }
  };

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
                Ready ·{" "}
                {runtime.engine === "stable_diffusion"
                  ? "Images"
                  : runtime.backend_used.toUpperCase()}
                {runtime.active_loras && runtime.active_loras.length > 0
                  ? ` · ${runtime.active_loras.length} LoRA`
                  : ""}
              </span>
            ) : (
              <span className="text-[var(--text-muted)]">Idle</span>
            )}
          </div>
        </div>

        {/* Workspace Controls & Model Switcher */}
        <div className="flex items-center gap-2 min-w-0">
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

          {hardware?.effective.is_overridden && (
            <button
              onClick={() => setTab("hardware")}
              title="Custom hardware limits active: click to edit in Device"
              className="hidden xl:inline-flex h-8 px-2.5 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--status-warn-text)] text-xs font-medium items-center gap-1.5 cursor-pointer transition-colors duration-150 shrink-0"
            >
              <Sliders size={13} />
              Custom specs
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

          <div className="flex items-center gap-1.5 min-w-0">
            <Select
              ariaLabel="Select AI model"
              value={effectiveSelected}
              onChange={setSelectedPath}
              options={modelOptions}
              placeholder={
                bootstrapping && localModels.length === 0
                  ? "Scanning drive..."
                  : "No models found"
              }
              disabled={bootstrapping || isLoading || localModels.length === 0}
              className="w-48 sm:w-56"
              buttonClassName="!h-8 !text-xs"
              menuWidthClass="w-80"
              align="right"
            />

            {bootstrapping && localModels.length === 0 ? (
              <div className="h-8 px-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--text-secondary)] text-xs inline-flex items-center gap-1.5 shrink-0">
                <CircleNotch size={12} className="animate-spin text-[var(--accent)]" />
                Scanning
              </div>
            ) : isLoading ? (
              <button
                onClick={stopEngine}
                className="h-8 px-3 rounded-lg bg-[var(--status-warn-soft)] border border-[var(--status-warn-border)] text-[var(--status-warn-text)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150 shrink-0"
              >
                <CircleNotch size={12} className="animate-spin" />
                Cancel
              </button>
            ) : isReady && runtime.model_path === effectiveSelected ? (
              <button
                onClick={stopEngine}
                className="h-8 px-3 rounded-lg bg-[var(--status-err-soft)] hover:opacity-90 border border-[var(--status-err-border)] text-[var(--status-err-text)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150 shrink-0"
              >
                <Stop size={12} weight="fill" />
                Stop
              </button>
            ) : (
              <button
                onClick={handleLaunch}
                disabled={!targetModel}
                className="h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-[var(--bg-subtle)] disabled:text-[var(--text-disabled)] disabled:border disabled:border-[var(--border-default)] disabled:pointer-events-none text-[var(--accent-ink)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150 shrink-0"
              >
                <Play size={11} weight="fill" />
                {isReady ? "Switch" : "Start"}
              </button>
            )}
          </div>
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
