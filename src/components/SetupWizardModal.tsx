import {
  CheckCircle,
  CircleNotch,
  Cpu,
  DownloadSimple,
  HardDrive,
  ImageSquare,
  Lightning,
  Trash,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { formatBytes, formatEta, formatSpeed } from "../lib/format";
import { api } from "../lib/tauri";
import { usePareStore } from "../store/usePareStore";
import { Select } from "./Select";

export function SetupWizardModal() {
  const open = usePareStore((s) => s.setupWizardOpen);
  const setOpen = usePareStore((s) => s.setSetupWizardOpen);
  const setupStatus = usePareStore((s) => s.setupStatus);
  const hardware = usePareStore((s) => s.hardware);
  const recommendations = usePareStore((s) => s.recommendations);
  const refreshAfterSetup = usePareStore((s) => s.refreshAfterSetup);
  const refreshEnginesAndHardware = usePareStore((s) => s.refreshEnginesAndHardware);
  const refreshingEngines = usePareStore((s) => s.refreshingEngines);
  const deleteEngine = usePareStore((s) => s.deleteEngine);

  const [installCpu, setInstallCpu] = useState(true);
  const [installVulkan, setInstallVulkan] = useState(true);
  const [installCuda, setInstallCuda] = useState(false);
  const [installSdVulkan, setInstallSdVulkan] = useState(false);
  const [installSdCuda, setInstallSdCuda] = useState(false);
  const [selectedModelId, setSelectedModelId] = useState<string>("none");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [phase, setPhase] = useState<"config" | "running" | "done">("config");
  const [stageInfo, setStageInfo] = useState<{
    step: number;
    total: number;
    label: string;
    detail: string;
  }>({ step: 1, total: 1, label: "Starting setup...", detail: "" });
  const [dlProgress, setDlProgress] = useState<{
    label: string;
    downloaded: number;
    total: number;
    speed: number;
    eta: number | null;
    extracting: boolean;
  } | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [summary, setSummary] = useState<{
    cpu: boolean;
    vulkan: boolean;
    cuda: boolean;
    sdVulkan: boolean;
    sdCuda: boolean;
    model: boolean;
  } | null>(null);

  const starterChoices = useMemo(() => {
    return recommendations
      .filter((m) => m.category !== "image" && m.fit.tier !== "wont_fit")
      .slice(0, 5);
  }, [recommendations]);

  useEffect(() => {
    if (!open) return;
    void refreshEnginesAndHardware();
    setConfirmDeleteId(null);
    setDeletingId(null);
  }, [open, refreshEnginesAndHardware]);

  useEffect(() => {
    if (!open || !setupStatus) return;
    setInstallCpu(!setupStatus.has_llama_cpu);
    setInstallVulkan(!setupStatus.has_llama_vulkan);
    // CUDA packs (~1.1 GB each) are always optional; clearly badged for NVIDIA GPUs.
    setInstallCuda(false);
    setInstallSdVulkan(false);
    setInstallSdCuda(false);
    setSetupError(null);
    if (setupStatus.local_model_count === 0 && starterChoices.length > 0) {
      const compact =
        starterChoices.find((m) => m.approx_size_bytes <= 3_000_000_000) ??
        starterChoices[0];
      setSelectedModelId(compact.id);
    } else {
      setSelectedModelId("none");
    }
    setPhase("config");
  }, [open, setupStatus?.needs_setup, starterChoices]);

  if (!open || !setupStatus) return null;

  const handleDeleteEngine = async (engineId: string) => {
    setDeletingId(engineId);
    try {
      await deleteEngine(engineId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const renderEngineRowControls = (
    engineId: string,
    installed: boolean,
    bytes: number,
    badgeText: string,
    badgeClass: string
  ) => (
    <div className="shrink-0 flex items-center gap-2">
      {installed && bytes > 0 && (
        <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
          {formatBytes(bytes)}
        </span>
      )}
      <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${badgeClass}`}>
        {badgeText}
      </span>
      {installed &&
        (confirmDeleteId === engineId ? (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                void handleDeleteEngine(engineId);
              }}
              disabled={deletingId === engineId}
              className="h-6 px-2 rounded bg-[var(--status-err-soft)] border border-[var(--status-err-border)] text-[11px] font-medium text-[var(--status-err-text)] cursor-pointer disabled:opacity-50"
            >
              {deletingId === engineId ? "..." : "Delete"}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setConfirmDeleteId(null);
              }}
              className="h-6 px-1.5 rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              setConfirmDeleteId(engineId);
            }}
            disabled={deletingId !== null}
            title="Remove this engine from your drive"
            className="h-6 px-1.5 rounded hover:bg-[var(--status-err-soft)] text-[11px] text-[var(--text-muted)] hover:text-[var(--status-err-text)] inline-flex items-center gap-1 cursor-pointer transition-colors duration-150"
          >
            <Trash size={12} />
            Remove
          </button>
        ))}
    </div>
  );

  const chosenModel =
    selectedModelId !== "none"
      ? starterChoices.find((m) => m.id === selectedModelId) ??
        starterChoices[0] ??
        null
      : null;

  const handleStart = async () => {
    if (
      !installCpu &&
      !installVulkan &&
      !installCuda &&
      !installSdVulkan &&
      !installSdCuda &&
      !chosenModel
    ) {
      setSetupError("Pick at least one engine or starter model to install.");
      return;
    }
    setPhase("running");
    setSetupError(null);
    setDlProgress(null);

    try {
      await api.runFullSetup(
        {
          install_llama_cpu: installCpu,
          install_llama_vulkan: installVulkan,
          install_llama_cuda: installCuda,
          install_sd_vulkan: installSdVulkan,
          install_sd_cuda: installSdCuda,
          starter_model: chosenModel
            ? {
                repo_id: chosenModel.repo_id,
                remote_path: chosenModel.recommended_filename,
                category: chosenModel.category,
                mmproj_remote_path: chosenModel.mmproj_filename,
                display_name: chosenModel.name,
              }
            : null,
        },
        (ev) => {
          if (ev.event === "Stage") {
            setDlProgress(null);
            setStageInfo({
              step: ev.data.step_index,
              total: ev.data.total_steps,
              label: ev.data.label,
              detail: ev.data.detail,
            });
          } else if (ev.event === "DownloadProgress") {
            setDlProgress({
              label: ev.data.label,
              downloaded: ev.data.downloaded_bytes,
              total: ev.data.total_bytes,
              speed: ev.data.speed_bps,
              eta: ev.data.eta_secs,
              extracting: false,
            });
          } else if (ev.event === "Extracting") {
            setDlProgress({
              label: ev.data.label,
              downloaded: 0,
              total: 0,
              speed: 0,
              eta: null,
              extracting: true,
            });
          } else if (ev.event === "Completed") {
            setSummary({
              cpu: ev.data.installed_cpu,
              vulkan: ev.data.installed_vulkan,
              cuda: ev.data.installed_cuda,
              sdVulkan: ev.data.installed_sd_vulkan,
              sdCuda: ev.data.installed_sd,
              model: ev.data.installed_model,
            });
            setPhase("done");
          } else if (ev.event === "Cancelled") {
            setPhase("config");
            setSetupError("Setup cancelled.");
          } else if (ev.event === "Error") {
            setSetupError(ev.data.message);
            setPhase("config");
          }
        }
      );
      await refreshAfterSetup();
    } catch (e) {
      setSetupError(String(e));
      setPhase("config");
    }
  };

  const pct =
    dlProgress && dlProgress.total > 0
      ? Math.min(100, (dlProgress.downloaded / dlProgress.total) * 100)
      : 0;

  const starterOptions = [
    { value: "none", label: "Skip: I already have models or will pick later" },
    ...starterChoices.map((m) => ({
      value: m.id,
      label: m.name,
      tag: m.match_badge,
      meta: formatBytes(m.approx_size_bytes + m.mmproj_size_bytes),
    })),
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "var(--backdrop)" }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="setup-wizard-title"
        className="w-full max-w-xl max-h-[88vh] bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-xl flex flex-col overflow-hidden"
      >
        <div className="shrink-0 px-5 py-3.5 border-b border-[var(--border-default)] bg-[var(--bg-panel)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <HardDrive size={16} className="text-[var(--accent)]" weight="duotone" />
            <div>
              <h2
                id="setup-wizard-title"
                className="text-sm font-medium text-[var(--text-primary)]"
              >
                {setupStatus.needs_setup
                  ? "Welcome to PARE: First-time setup"
                  : "Setup & AI engines"}
              </h2>
              <p className="text-[11px] font-mono text-[var(--text-muted)]">
                Installing inside {setupStatus.portable_root}
              </p>
            </div>
          </div>

          {phase !== "running" && (
            <button
              onClick={() => setOpen(false)}
              aria-label="Close setup wizard"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1 rounded-md"
              title="Close"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
          {setupError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[var(--status-err-soft)] border border-[var(--status-err-border)] text-[var(--status-err-text)] flex items-start gap-2"
            >
              <WarningCircle
                size={15}
                className="text-[var(--status-err)] shrink-0 mt-0.5"
              />
              <span className="font-mono text-[11px] break-all">{setupError}</span>
            </div>
          )}

          {phase === "config" && (
            <>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                {setupStatus.needs_setup
                  ? "It looks like this folder only has PARE.exe so far. PARE will store its portable engines, models, and app data inside .pare/ on your drive."
                  : "Check or install missing AI runtime engines inside .pare/ on this drive."}
              </p>

              {/* Detected Hardware Summary */}
              <div className="px-3.5 py-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-default)] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[var(--text-muted)]">
                  GPU:{" "}
                  <span className="text-[var(--text-primary)] font-medium">
                    {setupStatus.gpu_name ?? "No dedicated GPU detected"}
                  </span>
                </span>
                {hardware && (
                  <span className="text-[var(--text-muted)]">
                    RAM:{" "}
                    <span className="text-[var(--text-primary)] font-mono tabular-nums">
                      {Math.round(hardware.detected.ram_total_mb / 1024)} GB
                    </span>
                  </span>
                )}
              </div>

              {/* Engine Checkboxes */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-medium text-[var(--text-secondary)]">
                    1. Choose AI engines to install
                  </div>
                  {refreshingEngines && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                      <CircleNotch size={11} className="animate-spin text-[var(--accent)]" />
                      Checking installed engines...
                    </span>
                  )}
                </div>

                <div className="rounded-lg border border-[var(--border-default)] divide-y divide-[var(--border-soft)] overflow-hidden">
                  <label className="flex flex-wrap items-start justify-between gap-3 p-3 bg-[var(--bg-card)] hover:bg-[var(--bg-panel)] cursor-pointer transition-colors duration-150">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={installCpu}
                        onChange={(e) => setInstallCpu(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[var(--accent)]"
                      />
                      <div className="space-y-0.5">
                        <div className="font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                          <Cpu size={13} className="text-[var(--text-muted)]" />
                          Standard CPU Engine (works on any PC)
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Lightweight fallback (~45 MB). Runs on PCs without a compatible GPU.
                        </div>
                      </div>
                    </div>
                    {renderEngineRowControls(
                      "llama-cpu",
                      setupStatus.has_llama_cpu,
                      setupStatus.llama_cpu_bytes,
                      setupStatus.has_llama_cpu ? "Installed" : "Recommended",
                      setupStatus.has_llama_cpu
                        ? "bg-[var(--status-ok-soft)] text-[var(--status-ok-text)]"
                        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                    )}
                  </label>

                  <label className="flex flex-wrap items-start justify-between gap-3 p-3 bg-[var(--bg-card)] hover:bg-[var(--bg-panel)] cursor-pointer transition-colors duration-150">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={installVulkan}
                        onChange={(e) => setInstallVulkan(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[var(--accent)]"
                      />
                      <div className="space-y-0.5">
                        <div className="font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                          <Lightning size={13} className="text-[var(--accent)]" />
                          Universal GPU Engine (Vulkan · NVIDIA, AMD & Intel)
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Compact GPU engine (~50 MB). Accelerates Chat & Vision on almost any Windows graphics card.
                        </div>
                      </div>
                    </div>
                    {renderEngineRowControls(
                      "llama-vulkan",
                      setupStatus.has_llama_vulkan,
                      setupStatus.llama_vulkan_bytes,
                      setupStatus.has_llama_vulkan ? "Installed" : "Recommended",
                      setupStatus.has_llama_vulkan
                        ? "bg-[var(--status-ok-soft)] text-[var(--status-ok-text)]"
                        : "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                    )}
                  </label>

                  <label className="flex flex-wrap items-start justify-between gap-3 p-3 bg-[var(--bg-card)] hover:bg-[var(--bg-panel)] cursor-pointer transition-colors duration-150">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={installCuda}
                        onChange={(e) => setInstallCuda(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[var(--accent)]"
                      />
                      <div className="space-y-0.5">
                        <div className="font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                          <Lightning size={13} className="text-[var(--status-warn)]" />
                          NVIDIA CUDA Engine + Libraries (Chat & Vision)
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Optional download (~1.1 GB). Recommended for NVIDIA GPUs for 15 to 35% faster chat and vision than Vulkan.
                        </div>
                      </div>
                    </div>
                    {renderEngineRowControls(
                      "llama-cuda",
                      setupStatus.has_llama_cuda,
                      setupStatus.llama_cuda_bytes,
                      setupStatus.has_llama_cuda
                        ? "Installed"
                        : setupStatus.has_nvidia_gpu
                        ? "Recommended for NVIDIA"
                        : "Optional · NVIDIA",
                      setupStatus.has_llama_cuda
                        ? "bg-[var(--status-ok-soft)] text-[var(--status-ok-text)]"
                        : setupStatus.has_nvidia_gpu
                        ? "bg-[var(--status-warn-soft)] text-[var(--status-warn-text)]"
                        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                    )}
                  </label>

                  <label className="flex flex-wrap items-start justify-between gap-3 p-3 bg-[var(--bg-card)] hover:bg-[var(--bg-panel)] cursor-pointer transition-colors duration-150">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={installSdVulkan}
                        onChange={(e) => setInstallSdVulkan(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[var(--accent)]"
                      />
                      <div className="space-y-0.5">
                        <div className="font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                          <ImageSquare size={13} className="text-[var(--text-muted)]" />
                          Image Creator Engine (Vulkan · Any GPU)
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Optional offline Stable Diffusion (~50 MB). Works on NVIDIA, AMD, and Intel GPUs.
                        </div>
                      </div>
                    </div>
                    {renderEngineRowControls(
                      "sd-vulkan",
                      setupStatus.has_sd_vulkan,
                      setupStatus.sd_vulkan_bytes,
                      setupStatus.has_sd_vulkan ? "Installed" : "Optional",
                      setupStatus.has_sd_vulkan
                        ? "bg-[var(--status-ok-soft)] text-[var(--status-ok-text)]"
                        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                    )}
                  </label>

                  <label className="flex flex-wrap items-start justify-between gap-3 p-3 bg-[var(--bg-card)] hover:bg-[var(--bg-panel)] cursor-pointer transition-colors duration-150">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={installSdCuda}
                        onChange={(e) => setInstallSdCuda(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[var(--accent)]"
                      />
                      <div className="space-y-0.5">
                        <div className="font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                          <ImageSquare size={13} className="text-[var(--status-warn)]" />
                          Image Creator CUDA Pack (NVIDIA)
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Optional download (~1.1 GB). Recommended for NVIDIA GPUs for faster Stable Diffusion rendering and LoRA stability.
                        </div>
                      </div>
                    </div>
                    {renderEngineRowControls(
                      "sd-cuda",
                      setupStatus.has_sd_cuda,
                      setupStatus.sd_cuda_bytes,
                      setupStatus.has_sd_cuda
                        ? "Installed"
                        : setupStatus.has_nvidia_gpu
                        ? "Recommended for NVIDIA"
                        : "Optional · NVIDIA",
                      setupStatus.has_sd_cuda
                        ? "bg-[var(--status-ok-soft)] text-[var(--status-ok-text)]"
                        : setupStatus.has_nvidia_gpu
                        ? "bg-[var(--status-warn-soft)] text-[var(--status-warn-text)]"
                        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                    )}
                  </label>
                </div>
              </div>

              {/* Starter Model Picker */}
              <div className="space-y-1.5">
                <label
                  htmlFor="starter-model-select"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  2. Optional starter AI model (Hugging Face)
                </label>
                <Select
                  id="starter-model-select"
                  ariaLabel="Optional starter AI model"
                  value={selectedModelId}
                  onChange={setSelectedModelId}
                  options={starterOptions}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-soft)]">
                <button
                  onClick={() => setOpen(false)}
                  className="h-8 px-3 rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors duration-150"
                >
                  Skip for now
                </button>
                <button
                  onClick={handleStart}
                  className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
                >
                  <DownloadSimple size={14} weight="bold" />
                  Start automatic setup
                </button>
              </div>
            </>
          )}

          {phase === "running" && (
            <div className="py-3 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <CircleNotch
                    size={20}
                    className="animate-spin text-[var(--accent)] shrink-0"
                  />
                  <div>
                    <div className="text-sm font-medium text-[var(--text-primary)]">
                      {stageInfo.label}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {stageInfo.detail}
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[11px] font-mono tabular-nums text-[var(--text-secondary)] shrink-0">
                  Step {stageInfo.step} / {stageInfo.total}
                </span>
              </div>

              {dlProgress ? (
                dlProgress.extracting ? (
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[var(--status-warn-text)]">
                      {dlProgress.label}
                    </div>
                    <div className="h-[3px] rounded-full bg-[var(--bg-strong)] overflow-hidden">
                      <div className="h-full bg-[var(--status-warn)] pare-progress-indeterminate" />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex justify-between text-[11px] font-mono">
                      <span className="text-[var(--text-primary)] truncate max-w-[260px]">
                        {dlProgress.label}
                      </span>
                      <span className="text-[var(--text-secondary)] tabular-nums">
                        {dlProgress.total > 0 ? `${pct.toFixed(0)}% · ` : ""}
                        {formatBytes(dlProgress.downloaded)}
                        {dlProgress.total > 0
                          ? ` / ${formatBytes(dlProgress.total)}`
                          : ""}
                      </span>
                    </div>
                    <div className="h-[3px] rounded-full bg-[var(--bg-strong)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent)] transition-all duration-150"
                        style={{ width: `${dlProgress.total > 0 ? pct : 35}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                      <span>{formatSpeed(dlProgress.speed)}</span>
                      <span>ETA {formatEta(dlProgress.eta)}</span>
                    </div>
                  </div>
                )
              ) : (
                <div className="h-[3px] rounded-full bg-[var(--bg-strong)] overflow-hidden">
                  <div className="h-full bg-[var(--accent)] pare-progress-indeterminate" />
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  onClick={() => api.cancelSetup()}
                  className="h-8 px-3 rounded-lg bg-[var(--status-err-soft)] border border-[var(--status-err-border)] text-[var(--status-err-text)] font-medium cursor-pointer transition-colors duration-150"
                >
                  Cancel setup
                </button>
              </div>
            </div>
          )}

          {phase === "done" && summary && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-[var(--status-ok-soft)] border border-[var(--status-ok-border)] flex items-start gap-2.5">
                <CheckCircle
                  size={18}
                  weight="fill"
                  className="text-[var(--status-ok)] shrink-0 mt-0.5"
                />
                <div className="space-y-1">
                  <div className="text-sm font-medium text-[var(--status-ok-text)]">
                    Setup complete
                  </div>
                  <p className="text-[var(--text-primary)] leading-relaxed">
                    Everything is installed inside{" "}
                    <span className="font-mono font-medium">
                      {setupStatus.portable_root}
                    </span>
                    . Your portable AI drive is ready.
                  </p>
                </div>
              </div>

              <div className="bg-[var(--bg-panel)] border border-[var(--border-default)] rounded-lg p-3.5 space-y-1.5 text-xs">
                {summary.cpu && (
                  <div className="flex items-center gap-2 text-[var(--status-ok-text)]">
                    <CheckCircle size={14} weight="fill" />
                    <span>Standard CPU Engine ready</span>
                  </div>
                )}
                {summary.vulkan && (
                  <div className="flex items-center gap-2 text-[var(--status-ok-text)]">
                    <CheckCircle size={14} weight="fill" />
                    <span>Universal GPU Engine (Vulkan) ready</span>
                  </div>
                )}
                {summary.cuda && (
                  <div className="flex items-center gap-2 text-[var(--status-ok-text)]">
                    <CheckCircle size={14} weight="fill" />
                    <span>NVIDIA CUDA Engine ready</span>
                  </div>
                )}
                {summary.sdVulkan && (
                  <div className="flex items-center gap-2 text-[var(--status-ok-text)]">
                    <CheckCircle size={14} weight="fill" />
                    <span>Image Creator Engine (Vulkan) ready</span>
                  </div>
                )}
                {summary.sdCuda && (
                  <div className="flex items-center gap-2 text-[var(--status-ok-text)]">
                    <CheckCircle size={14} weight="fill" />
                    <span>Image Creator CUDA Pack ready</span>
                  </div>
                )}
                {summary.model && (
                  <div className="flex items-center gap-2 text-[var(--status-ok-text)]">
                    <CheckCircle size={14} weight="fill" />
                    <span>Starter AI model downloaded</span>
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => setOpen(false)}
                  className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] font-medium cursor-pointer transition-colors duration-150"
                >
                  Start using PARE
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
