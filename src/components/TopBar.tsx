import {
  CircleNotch,
  Detective,
  DownloadSimple,
  Eye,
  Play,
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
  const openModelsDiscover = usePareStore((s) => s.openModelsDiscover);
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
    <header className="shrink-0 bg-[#111317] border-b border-[#232730]">
      <div className="h-12 px-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono font-semibold text-sm tracking-tight text-[#F3F4F6]">
              PARE
            </span>
            <span className="text-xs text-[#6B7280] hidden sm:inline">
              Pendrive AI Runtime Engine
            </span>
          </div>

          <div className="h-4 w-px bg-[#232730]" />

          {/* Runtime status pill */}
          <div className="flex items-center gap-2 text-xs font-mono">
            <span
              className={`w-2 h-2 rounded-full ${
                bootstrapping
                  ? "bg-emerald-400 animate-pulse"
                  : isLoading
                  ? "bg-amber-400 animate-pulse"
                  : isReady
                  ? "bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.7)]"
                  : "bg-[#4B5563]"
              }`}
            />
            {bootstrapping ? (
              <span className="text-emerald-300">STARTING UP...</span>
            ) : isLoading ? (
              <span className="text-amber-300">
                LOADING AI MODEL...
              </span>
            ) : isReady ? (
              <span className="text-emerald-300 truncate max-w-[300px]">
                READY (
                {runtime.engine === "stable_diffusion"
                  ? "IMAGES"
                  : runtime.backend_used}
                {runtime.is_vision ? " · SEES IMAGES" : ""})
              </span>
            ) : (
              <span className="text-[#8A94A6]">NO MODEL LOADED</span>
            )}
          </div>
        </div>

        {/* Model quick selector + Start/Stop */}
        <div className="flex items-center gap-2">
          {setupStatus?.needs_setup && (
            <button
              onClick={() => setSetupWizardOpen(true)}
              className="h-8 px-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-[#0A0B0D] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <DownloadSimple size={14} weight="bold" />
              Setup Required
            </button>
          )}

          {activeDls.length > 0 && (
            <button
              onClick={openModelsDiscover}
              title={`Downloading ${firstDl?.filename ?? "model"}`}
              className="h-8 px-2.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-mono inline-flex items-center gap-1.5 cursor-pointer"
            >
              <DownloadSimple size={14} className="animate-bounce" />
              <span>
                {activeDls.length > 1
                  ? `${activeDls.length} DLs · ${firstDlPct}%`
                  : `${firstDlPct}%`}
              </span>
            </button>
          )}

          <button
            onClick={toggleIncognito}
            title={
              incognito
                ? "Turn off Private Mode (clears temporary chat & images)"
                : "Incognito Mode: nothing you chat or generate is saved on the USB or PC"
            }
            className={`h-8 px-3 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
              incognito
                ? "bg-amber-500/20 border-amber-400/60 text-amber-200 shadow-[0_0_16px_-4px_rgba(245,158,11,0.5)]"
                : "bg-[#1B1F2A] hover:bg-[#242A38] border-[#384054] text-[#F3F4F6]"
            }`}
          >
            <Detective size={15} weight={incognito ? "fill" : "duotone"} />
            <span>{incognito ? "Incognito ON" : "Incognito"}</span>
          </button>

          {hardware?.effective.is_overridden && (
            <span className="px-2 py-0.5 rounded bg-amber-500/12 border border-amber-500/30 text-amber-300 text-[11px] font-mono">
              CUSTOM SPECS
            </span>
          )}

          <select
            value={effectiveSelected}
            onChange={(e) => setSelectedPath(e.target.value)}
            disabled={bootstrapping || isLoading || localModels.length === 0}
            className="h-8 max-w-[300px] bg-[#181B21] border border-[#2A303C] rounded-md px-2.5 text-xs text-[#E4E7EC] font-mono focus:outline-none focus:border-emerald-500/60"
          >
            {bootstrapping && localModels.length === 0 ? (
              <option value="">Scanning USB drive...</option>
            ) : localModels.length === 0 ? (
              <option value="">No models yet — open Models tab</option>
            ) : (
              localModels.map((m) => (
                <option key={m.path} value={m.path}>
                  [{m.kind === "vision" ? "CHAT + VISION" : m.kind === "image" ? "IMAGE" : "CHAT"}] {m.name}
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
              className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[11px] font-mono"
            >
              <Eye size={13} />
              SEES IMAGES
            </span>
          )}

          {bootstrapping && localModels.length === 0 ? (
            <div className="h-8 px-3 rounded-md bg-[#181B21] border border-[#2A303C] text-[#9CA3AF] text-xs font-mono inline-flex items-center gap-1.5">
              <CircleNotch size={14} className="animate-spin text-emerald-400" />
              Scanning...
            </div>
          ) : isLoading ? (
            <button
              onClick={stopEngine}
              className="h-8 px-3 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <CircleNotch size={14} className="animate-spin" />
              Cancel
            </button>
          ) : isReady && runtime.model_path === effectiveSelected ? (
            <button
              onClick={stopEngine}
              className="h-8 px-3 rounded-md bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Stop size={14} weight="fill" />
              Stop
            </button>
          ) : (
            <button
              onClick={handleLaunch}
              disabled={!targetModel}
              className="h-8 px-3 rounded-md bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 disabled:pointer-events-none text-[#07100C] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Play size={14} weight="fill" />
              {isReady ? "Switch" : "Start Model"}
            </button>
          )}
        </div>
      </div>

      {(bootstrapping || isLoading) && (
        <div className="h-[2px] w-full bg-[#1C212B] overflow-hidden">
          <div
            className={`h-full pare-progress-indeterminate ${
              isLoading ? "bg-amber-400" : "bg-emerald-400"
            }`}
          />
        </div>
      )}

      {errorBanner && (
        <div className="px-4 py-2 bg-red-950/60 border-t border-red-500/30 flex items-center justify-between gap-3 text-xs text-red-200">
          <div className="flex items-center gap-2 min-w-0">
            <WarningCircle size={15} className="text-red-400 shrink-0" />
            <span className="truncate font-mono">{errorBanner}</span>
          </div>
          <button
            onClick={() => setErrorBanner(null)}
            className="text-red-300 hover:text-white shrink-0 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </header>
  );
}
