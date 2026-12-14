import {
  CheckCircle,
  CircleNotch,
  Cpu,
  DownloadSimple,
  HardDrive,
  ImageSquare,
  Sparkle,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { formatBytes, formatEta, formatSpeed } from "../lib/format";
import { api } from "../lib/tauri";
import { usePareStore } from "../store/usePareStore";

export function SetupWizardModal() {
  const open = usePareStore((s) => s.setupWizardOpen);
  const setOpen = usePareStore((s) => s.setSetupWizardOpen);
  const setupStatus = usePareStore((s) => s.setupStatus);
  const hardware = usePareStore((s) => s.hardware);
  const recommendations = usePareStore((s) => s.recommendations);
  const refreshAfterSetup = usePareStore((s) => s.refreshAfterSetup);

  const [installCpu, setInstallCpu] = useState(true);
  const [installCuda, setInstallCuda] = useState(true);
  const [installSd, setInstallSd] = useState(false);
  const [selectedModelId, setSelectedModelId] = useState<string>("auto");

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
    cuda: boolean;
    sd: boolean;
    model: boolean;
  } | null>(null);

  const starterChoices = useMemo(() => {
    return recommendations
      .filter((m) => m.category !== "image" && m.fit.tier !== "wont_fit")
      .slice(0, 5);
  }, [recommendations]);

  useEffect(() => {
    if (!open || !setupStatus) return;
    setInstallCpu(!setupStatus.has_llama_cpu);
    setInstallCuda(setupStatus.has_nvidia_gpu && !setupStatus.has_llama_cuda);
    setInstallSd(false);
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
  }, [open, setupStatus, starterChoices]);

  if (!open || !setupStatus) return null;

  const chosenModel =
    selectedModelId !== "none"
      ? starterChoices.find((m) => m.id === selectedModelId) ??
        starterChoices[0] ??
        null
      : null;

  const handleStart = async () => {
    if (!installCpu && !installCuda && !installSd && !chosenModel) {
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
          install_llama_cuda: installCuda,
          install_sd_cuda: installSd,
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
              cuda: ev.data.installed_cuda,
              sd: ev.data.installed_sd,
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

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="setup-wizard-title"
        className="w-full max-w-xl bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-2xl shadow-[var(--shadow-elevated)] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] inline-flex items-center justify-center shrink-0">
              <HardDrive size={17} className="text-[var(--accent)]" weight="duotone" />
            </span>
            <div>
              <h2
                id="setup-wizard-title"
                className="text-sm font-semibold text-[var(--text-primary)]"
              >
                {setupStatus.needs_setup
                  ? "Welcome to PARE — First-time setup"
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
              <X size={17} />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4 text-xs">
          {setupError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger-border)] text-[var(--danger-text)] flex items-start gap-2.5"
            >
              <WarningCircle
                size={16}
                className="text-[var(--danger)] shrink-0 mt-0.5"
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
              <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[var(--text-muted)]">
                  GPU:{" "}
                  <span className="text-[var(--text-primary)] font-medium">
                    {setupStatus.gpu_name ?? "No NVIDIA GPU detected"}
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
                <div className="text-xs font-medium text-[var(--text-secondary)]">
                  1. Choose AI engines to install
                </div>

                <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--border-strong)] cursor-pointer transition-colors">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={installCpu}
                      onChange={(e) => setInstallCpu(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[var(--accent)]"
                    />
                    <div className="space-y-0.5">
                      <div className="font-semibold text-[var(--text-primary)] flex items-center gap-2">
                        <Cpu size={14} className="text-[var(--sky)]" />
                        Standard CPU Engine (works on any PC)
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Fallback engine (~40 MB). Lets your USB stick run even on
                        laptops without an NVIDIA graphics card.
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                      setupStatus.has_llama_cpu
                        ? "bg-[var(--spruce-soft)] border-[var(--spruce-border)] text-[var(--spruce-text)]"
                        : "bg-[var(--sky-soft)] border-[var(--sky-border)] text-[var(--sky-text)]"
                    }`}
                  >
                    {setupStatus.has_llama_cpu ? "Installed" : "Recommended"}
                  </span>
                </label>

                <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--border-strong)] cursor-pointer transition-colors">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={installCuda}
                      onChange={(e) => setInstallCuda(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[var(--accent)]"
                    />
                    <div className="space-y-0.5">
                      <div className="font-semibold text-[var(--text-primary)] flex items-center gap-2">
                        <Sparkle size={14} className="text-[var(--spruce)]" />
                        NVIDIA GPU Engine + CUDA Libraries
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Makes AI 5–10x faster on NVIDIA GPUs (~550 MB). Includes
                        portable CUDA DLLs so nothing installs on Windows.
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                      setupStatus.has_llama_cuda || setupStatus.has_nvidia_gpu
                        ? "bg-[var(--spruce-soft)] border-[var(--spruce-border)] text-[var(--spruce-text)]"
                        : "bg-[var(--bg-control)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {setupStatus.has_llama_cuda
                      ? "Installed"
                      : setupStatus.has_nvidia_gpu
                      ? "GPU detected"
                      : "Optional"}
                  </span>
                </label>

                <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--border-strong)] cursor-pointer transition-colors">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={installSd}
                      onChange={(e) => setInstallSd(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[var(--accent)]"
                    />
                    <div className="space-y-0.5">
                      <div className="font-semibold text-[var(--text-primary)] flex items-center gap-2">
                        <ImageSquare size={14} className="text-[var(--accent)]" />
                        Image Creator Engine (Stable Diffusion)
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Optional offline AI image generator for NVIDIA GPUs.
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                      setupStatus.has_sd_cuda
                        ? "bg-[var(--spruce-soft)] border-[var(--spruce-border)] text-[var(--spruce-text)]"
                        : "bg-[var(--bg-control)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {setupStatus.has_sd_cuda ? "Installed" : "Optional"}
                  </span>
                </label>
              </div>

              {/* Starter Model Picker */}
              <div className="space-y-1.5">
                <label
                  htmlFor="starter-model-select"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  2. Optional starter AI model (Hugging Face)
                </label>
                <select
                  id="starter-model-select"
                  value={selectedModelId}
                  onChange={(e) => setSelectedModelId(e.target.value)}
                  className="w-full h-9 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg px-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                >
                  <option value="none">Skip — I already have models or will pick later</option>
                  {starterChoices.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({formatBytes(m.approx_size_bytes + m.mmproj_size_bytes)}) —{" "}
                      {m.match_badge}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                <button
                  onClick={() => setOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)] cursor-pointer transition-colors"
                >
                  Skip for now
                </button>
                <button
                  onClick={handleStart}
                  className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <DownloadSimple size={15} weight="bold" />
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
                    size={22}
                    className="animate-spin text-[var(--accent)] shrink-0"
                  />
                  <div>
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      {stageInfo.label}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {stageInfo.detail}
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[11px] font-mono tabular-nums text-[var(--text-secondary)] shrink-0">
                  Step {stageInfo.step} / {stageInfo.total}
                </span>
              </div>

              {dlProgress ? (
                dlProgress.extracting ? (
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[var(--ochre-text)]">
                      {dlProgress.label}
                    </div>
                    <div className="h-2 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                      <div className="h-full bg-[var(--ochre)] pare-progress-indeterminate" />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex justify-between text-[11px] font-mono">
                      <span className="text-[var(--text-primary)] truncate max-w-[260px]">
                        {dlProgress.label}
                      </span>
                      <span className="text-[var(--spruce-text)] tabular-nums">
                        {dlProgress.total > 0 ? `${pct.toFixed(0)}% · ` : ""}
                        {formatBytes(dlProgress.downloaded)}
                        {dlProgress.total > 0
                          ? ` / ${formatBytes(dlProgress.total)}`
                          : ""}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent)] transition-all duration-200"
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
                <div className="h-2 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                  <div className="h-full bg-[var(--accent)] pare-progress-indeterminate" />
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  onClick={() => api.cancelSetup()}
                  className="px-3.5 py-2 rounded-lg bg-[var(--danger-soft)] hover:bg-[rgba(224,90,90,0.24)] border border-[var(--danger-border)] text-[var(--danger-text)] font-medium cursor-pointer transition-colors"
                >
                  Cancel setup
                </button>
              </div>
            </div>
          )}

          {phase === "done" && summary && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[var(--spruce-soft)] border border-[var(--spruce-border)] flex items-start gap-3">
                <CheckCircle
                  size={22}
                  weight="fill"
                  className="text-[var(--spruce)] shrink-0"
                />
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-[var(--spruce-text)]">
                    Setup complete
                  </div>
                  <p className="text-[var(--text-primary)] leading-relaxed">
                    Everything is installed inside{" "}
                    <span className="font-mono font-semibold">
                      {setupStatus.portable_root}
                    </span>
                    . Your portable AI drive is ready.
                  </p>
                </div>
              </div>

              <div className="bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl p-3.5 space-y-1.5 text-xs">
                {summary.cpu && (
                  <div className="flex items-center gap-2 text-[var(--spruce-text)]">
                    <CheckCircle size={14} weight="fill" />
                    <span>Standard CPU Engine ready</span>
                  </div>
                )}
                {summary.cuda && (
                  <div className="flex items-center gap-2 text-[var(--spruce-text)]">
                    <CheckCircle size={14} weight="fill" />
                    <span>NVIDIA GPU Engine ready</span>
                  </div>
                )}
                {summary.sd && (
                  <div className="flex items-center gap-2 text-[var(--spruce-text)]">
                    <CheckCircle size={14} weight="fill" />
                    <span>Image Creator Engine ready</span>
                  </div>
                )}
                {summary.model && (
                  <div className="flex items-center gap-2 text-[var(--spruce-text)]">
                    <CheckCircle size={14} weight="fill" />
                    <span>Starter AI model downloaded</span>
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => setOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] font-semibold cursor-pointer transition-colors"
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
