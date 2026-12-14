import {
  CircleNotch,
  Detective,
  DownloadSimple,
  Eye,
  Play,
  Sliders,
  Sparkle,
  Stop,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useState } from "react";
import { usePareStore } from "../store/usePareStore";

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
  const isReady = runtime.running && runtime.ready;
  const activeDls = Object.values(downloads).filter((d) => d.status === "downloading");
  const firstDl = activeDls[0];
  const firstDlPct =
    firstDl && firstDl.total_bytes > 0
      ? Math.round((firstDl.downloaded_bytes / firstDl.total_bytes) * 100)
      : 0;

  const handleLaunch = async () => {
    if (!targetModel) return;
    if (targetModel.kind === "image") {
      await startSd(targetModel.path);
    } else {
      await startLlm(targetModel.path);
    }
  };

  return (
    <header className="shrink-0 bg-[var(--bg-panel)] border-b border-[var(--border-subtle)]">
      <div className="h-14 px-5 flex items-center justify-between gap-4">
        {/* Identity + Live Runtime State */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <span className="font-semibold text-[15px] tracking-tight text-[var(--text-primary)]">
              PARE
            </span>
            <span className="text-xs text-[var(--text-muted)] hidden xl:inline truncate">
              Pendrive AI Runtime Engine
            </span>
          </div>

          <div className="h-4 w-px bg-[var(--border-default)]" />

          <div
            className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-xs border ${
              bootstrapping
                ? "bg-[var(--spruce-soft)] border-[var(--spruce-border)] text-[var(--spruce-text)]"
                : isLoading
                ? "bg-[var(--ochre-soft)] border-[var(--ochre-border)] text-[var(--ochre-text)]"
                : isReady
                ? "bg-[var(--spruce-soft)] border-[var(--spruce-border)] text-[var(--spruce-text)]"
                : "bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                bootstrapping
                  ? "bg-[var(--spruce)] animate-pulse"
                  : isLoading
                  ? "bg-[var(--ochre)] animate-pulse"
                  : isReady
                  ? "bg-[var(--spruce)]"
                  : "bg-[var(--text-muted)]"
              }`}
            />
            {bootstrapping ? (
              <span className="font-medium">Starting up</span>
            ) : isLoading ? (
              <span className="font-medium">Loading model...</span>
            ) : isReady ? (
              <span className="font-medium truncate max-w-[260px]">
                Ready ·{" "}
                {runtime.engine === "stable_diffusion"
                  ? "Images"
                  : runtime.backend_used.toUpperCase()}
                {runtime.is_vision ? " · Vision" : ""}
              </span>
            ) : (
              <span>No model loaded</span>
            )}
          </div>
        </div>

        {/* Workspace Actions + Unified Model Switcher */}
        <div className="flex items-center gap-2 min-w-0">
          {updateInfo?.update_available &&
            appSettings.skipped_version !== updateInfo.latest_version && (
              <button
                onClick={() => setUpdateModalOpen(true)}
                title={`PARE v${updateInfo.latest_version} available on GitHub`}
                className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                  updateDownload.status === "ready" || updateInfo.staged_path
                    ? "bg-[var(--spruce-soft)] hover:bg-[rgba(75,168,132,0.22)] border-[var(--spruce-border)] text-[var(--spruce-text)]"
                    : "bg-[var(--accent-soft)] hover:bg-[rgba(224,138,72,0.22)] border-[var(--accent-border)] text-[var(--accent-text)]"
                }`}
              >
                <Sparkle size={14} weight="fill" />
                <span>
                  {updateDownload.status === "ready" || updateInfo.staged_path
                    ? "Restart to update"
                    : `Update v${updateInfo.latest_version}`}
                </span>
              </button>
            )}

          {setupStatus?.needs_setup && (
            <button
              onClick={() => setSetupWizardOpen(true)}
              className="h-9 px-3 rounded-lg bg-[var(--ochre)] hover:brightness-110 text-[#1A1308] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all shrink-0"
            >
              <DownloadSimple size={14} weight="bold" />
              Setup required
            </button>
          )}

          {activeDls.length > 0 && (
            <button
              onClick={openModelsDiscover}
              title={`Downloading ${firstDl?.filename ?? "model"}`}
              className="h-9 px-3 rounded-lg bg-[var(--accent-soft)] hover:bg-[rgba(224,138,72,0.22)] border border-[var(--accent-border)] text-[var(--accent-text)] text-xs font-mono tabular-nums inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
            >
              <DownloadSimple size={14} className="animate-pulse" />
              <span>
                {activeDls.length > 1
                  ? `${activeDls.length} DLs · ${firstDlPct}%`
                  : `${firstDlPct}%`}
              </span>
            </button>
          )}

          {hardware?.effective.is_overridden && (
            <button
              onClick={() => setTab("hardware")}
              title="Custom hardware limits active — click to edit in Device"
              className="hidden xl:inline-flex h-9 px-2.5 rounded-lg bg-[var(--ochre-soft)] hover:bg-[rgba(217,164,65,0.22)] border border-[var(--ochre-border)] text-[var(--ochre-text)] text-xs font-medium items-center gap-1.5 cursor-pointer transition-colors shrink-0"
            >
              <Sliders size={13} />
              Custom specs
            </button>
          )}

          <button
            onClick={toggleIncognito}
            title={
              incognito
                ? "Turn off Private Mode (clears temporary chat & images)"
                : "Incognito Mode: nothing you chat or generate is saved on the USB or PC"
            }
            className={`h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all shrink-0 ${
              incognito
                ? "bg-[var(--ochre-soft)] border-[var(--ochre-border)] text-[var(--ochre-text)]"
                : "bg-[var(--bg-control)] hover:bg-[var(--bg-control-hover)] border-[var(--border-default)] text-[var(--text-primary)]"
            }`}
          >
            <Detective size={15} weight={incognito ? "fill" : "duotone"} />
            <span>{incognito ? "Incognito on" : "Incognito"}</span>
          </button>

          {/* Grouped Model Switcher & Engine Control */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] min-w-0">
            <select
              aria-label="Select AI model"
              value={effectiveSelected}
              onChange={(e) => setSelectedPath(e.target.value)}
              disabled={bootstrapping || isLoading || localModels.length === 0}
              className="h-7 min-w-0 max-w-[230px] bg-transparent px-2.5 text-xs text-[var(--text-primary)] focus:outline-none cursor-pointer disabled:text-[var(--text-secondary)]"
            >
              {bootstrapping && localModels.length === 0 ? (
                <option value="">Scanning USB drive...</option>
              ) : localModels.length === 0 ? (
                <option value="">No models — open Models</option>
              ) : (
                localModels.map((m) => (
                  <option key={m.path} value={m.path}>
                    {m.kind === "vision" ? "Vision" : m.kind === "image" ? "Image" : "Chat"} ·{" "}
                    {m.name}
                  </option>
                ))
              )}
            </select>

            {targetModel?.kind === "vision" && (
              <span
                title={
                  targetModel.mmproj_filename
                    ? `Supports pasted & uploaded images (${targetModel.mmproj_filename})`
                    : "Supports image understanding"
                }
                className="hidden 2xl:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--spruce-soft)] border border-[var(--spruce-border)] text-[var(--spruce-text)] text-[11px] font-medium shrink-0"
              >
                <Eye size={12} />
                Vision
              </span>
            )}

            {bootstrapping && localModels.length === 0 ? (
              <div className="h-7 px-3 rounded-lg bg-[var(--bg-control)] text-[var(--text-secondary)] text-xs inline-flex items-center gap-1.5 shrink-0">
                <CircleNotch size={13} className="animate-spin text-[var(--accent)]" />
                Scanning
              </div>
            ) : isLoading ? (
              <button
                onClick={stopEngine}
                className="h-7 px-3 rounded-lg bg-[var(--ochre-soft)] hover:bg-[rgba(217,164,65,0.22)] border border-[var(--ochre-border)] text-[var(--ochre-text)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
              >
                <CircleNotch size={13} className="animate-spin" />
                Cancel
              </button>
            ) : isReady && runtime.model_path === effectiveSelected ? (
              <button
                onClick={stopEngine}
                className="h-7 px-3 rounded-lg bg-[var(--danger-soft)] hover:bg-[rgba(224,90,90,0.24)] border border-[var(--danger-border)] text-[var(--danger-text)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
              >
                <Stop size={13} weight="fill" />
                Stop
              </button>
            ) : (
              <button
                onClick={handleLaunch}
                disabled={!targetModel}
                className="h-7 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-[var(--bg-control)] disabled:text-[var(--text-muted)] disabled:border disabled:border-[var(--border-subtle)] disabled:pointer-events-none text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
              >
                <Play size={12} weight="fill" />
                {isReady ? "Switch" : "Start model"}
              </button>
            )}
          </div>
        </div>
      </div>

      {(bootstrapping || isLoading) && (
        <div className="h-[2px] w-full bg-[var(--bg-canvas)] overflow-hidden">
          <div
            className={`h-full pare-progress-indeterminate ${
              isLoading ? "bg-[var(--ochre)]" : "bg-[var(--spruce)]"
            }`}
          />
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="px-5 py-2.5 bg-[rgba(62,22,24,0.88)] border-t border-[var(--danger-border)] flex items-center justify-between gap-3 text-xs text-[var(--danger-text)]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <WarningCircle size={15} className="text-[var(--danger)] shrink-0" />
            <span className="truncate font-mono">{errorBanner}</span>
          </div>
          <button
            onClick={() => setErrorBanner(null)}
            aria-label="Dismiss error"
            className="text-[var(--danger-text)] hover:text-white shrink-0 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </header>
  );
}
