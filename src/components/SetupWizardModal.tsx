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
      .filter(
        (m) => m.category !== "image" && m.fit.tier !== "wont_fit"
      )
      .slice(0, 5);
  }, [recommendations]);

  useEffect(() => {
    if (!open || !setupStatus) return;
    setInstallCpu(!setupStatus.has_llama_cpu);
    setInstallCuda(setupStatus.has_nvidia_gpu && !setupStatus.has_llama_cuda);
    setInstallSd(false);
    setSetupError(null);
    if (setupStatus.local_model_count === 0 && starterChoices.length > 0) {
      // Pick a compact fast starter (~2-3 GB) by default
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
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-[#111317] border border-[#282D38] rounded-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#232730] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <HardDrive size={18} className="text-emerald-400" weight="duotone" />
            <div>
              <h2 className="text-sm font-semibold text-[#F3F4F6]">
                {setupStatus.needs_setup
                  ? "Welcome to PARE — First-Time Setup"
                  : "Setup & AI Engines"}
              </h2>
              <p className="text-[11px] font-mono text-[#8A94A6]">
                Installing directly into {setupStatus.portable_root}
              </p>
            </div>
          </div>

          {phase !== "running" && (
            <button
              onClick={() => setOpen(false)}
              className="text-[#8A94A6] hover:text-white cursor-pointer"
              title="Close"
            >
              <X size={17} />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4 text-xs">
          {setupError && (
            <div className="p-3 rounded-lg bg-red-950/60 border border-red-500/35 text-red-200 flex items-start gap-2">
              <WarningCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
              <span className="font-mono text-[11px] break-all">{setupError}</span>
            </div>
          )}

          {phase === "config" && (
            <>
              <p className="text-[#9CA3AF] leading-relaxed">
                {setupStatus.needs_setup
                  ? "It looks like this folder only has PARE.exe so far. PARE can automatically download the AI engines onto your drive so you’re ready to run locally."
                  : "Check or install missing AI runtime engines onto this drive."}
              </p>

              {/* Detected Hardware Summary */}
              <div className="px-3 py-2 rounded-lg bg-[#0D0F13] border border-[#20242E] flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                <span className="text-[#9CA3AF]">
                  GPU:{" "}
                  <span className="text-[#E4E7EC]">
                    {setupStatus.gpu_name ?? "No NVIDIA GPU detected"}
                  </span>
                </span>
                {hardware && (
                  <span className="text-[#9CA3AF]">
                    RAM:{" "}
                    <span className="text-[#E4E7EC]">
                      {Math.round(hardware.detected.ram_total_mb / 1024)} GB
                    </span>
                  </span>
                )}
              </div>

              {/* Engine Checkboxes */}
              <div className="space-y-2">
                <div className="text-[11px] font-mono text-[#8A94A6]">
                  1. CHOOSE AI ENGINES TO INSTALL
                </div>

                <label className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[#161920] border border-[#252B36] cursor-pointer">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={installCpu}
                      onChange={(e) => setInstallCpu(e.target.checked)}
                      className="mt-0.5 accent-emerald-500"
                    />
                    <div>
                      <div className="font-semibold text-[#F3F4F6] flex items-center gap-2">
                        <Cpu size={14} className="text-sky-400" />
                        Standard CPU Engine (works on any PC)
                      </div>
                      <div className="text-[11px] text-[#8A94A6]">
                        Fallback engine (~40 MB). Lets your USB stick run even on
                        laptops without an NVIDIA graphics card.
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-mono ${
                      setupStatus.has_llama_cpu
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-sky-500/15 text-sky-300"
                    }`}
                  >
                    {setupStatus.has_llama_cpu ? "INSTALLED" : "RECOMMENDED"}
                  </span>
                </label>

                <label className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[#161920] border border-[#252B36] cursor-pointer">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={installCuda}
                      onChange={(e) => setInstallCuda(e.target.checked)}
                      className="mt-0.5 accent-emerald-500"
                    />
                    <div>
                      <div className="font-semibold text-[#F3F4F6] flex items-center gap-2">
                        <Sparkle size={14} className="text-emerald-400" />
                        NVIDIA GPU Engine + CUDA Libraries
                      </div>
                      <div className="text-[11px] text-[#8A94A6]">
                        Makes AI 5–10x faster on NVIDIA GPUs (~550 MB). Includes
                        portable CUDA DLLs so nothing installs on Windows.
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-mono ${
                      setupStatus.has_llama_cuda
                        ? "bg-emerald-500/15 text-emerald-300"
                        : setupStatus.has_nvidia_gpu
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-[#222630] text-[#8A94A6]"
                    }`}
                  >
                    {setupStatus.has_llama_cuda
                      ? "INSTALLED"
                      : setupStatus.has_nvidia_gpu
                      ? "GPU DETECTED"
                      : "OPTIONAL"}
                  </span>
                </label>

                <label className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[#161920] border border-[#252B36] cursor-pointer">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={installSd}
                      onChange={(e) => setInstallSd(e.target.checked)}
                      className="mt-0.5 accent-emerald-500"
                    />
                    <div>
                      <div className="font-semibold text-[#F3F4F6] flex items-center gap-2">
                        <ImageSquare size={14} className="text-amber-300" />
                        Image Creator Engine (Stable Diffusion)
                      </div>
                      <div className="text-[11px] text-[#8A94A6]">
                        Optional offline AI image generator for NVIDIA GPUs.
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-mono ${
                      setupStatus.has_sd_cuda
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-[#222630] text-[#8A94A6]"
                    }`}
                  >
                    {setupStatus.has_sd_cuda ? "INSTALLED" : "OPTIONAL"}
                  </span>
                </label>
              </div>

              {/* Starter Model Picker */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-mono text-[#8A94A6]">
                  2. OPTIONAL STARTER AI MODEL (HUGGING FACE)
                </label>
                <select
                  value={selectedModelId}
                  onChange={(e) => setSelectedModelId(e.target.value)}
                  className="w-full h-9 bg-[#161920] border border-[#282D38] rounded-md px-2.5 text-xs font-mono text-[#E4E7EC]"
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

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#20242E]">
                <button
                  onClick={() => setOpen(false)}
                  className="px-3 py-2 rounded-md border border-[#2B313E] text-[#D1D5DB] hover:bg-[#1A1E26] cursor-pointer"
                >
                  Skip for now
                </button>
                <button
                  onClick={handleStart}
                  className="px-4 py-2 rounded-md bg-emerald-500 hover:bg-emerald-400 text-[#07100C] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <DownloadSimple size={15} weight="bold" />
                  Start Automatic Setup
                </button>
              </div>
            </>
          )}

          {phase === "running" && (
            <div className="py-3 space-y-4">
              <div className="flex items-center gap-3">
                <CircleNotch
                  size={22}
                  className="animate-spin text-emerald-400 shrink-0"
                />
                <div>
                  <div className="text-[11px] font-mono text-emerald-400 uppercase">
                    Step {stageInfo.step} of {stageInfo.total}
                  </div>
                  <div className="text-sm font-semibold text-[#F3F4F6]">
                    {stageInfo.label}
                  </div>
                  <div className="text-[11px] text-[#8A94A6]">{stageInfo.detail}</div>
                </div>
              </div>

              {dlProgress ? (
                dlProgress.extracting ? (
                  <div className="space-y-2">
                    <div className="text-[11px] font-mono text-amber-300">
                      {dlProgress.label}
                    </div>
                    <div className="h-2 rounded-full bg-[#1C2029] overflow-hidden">
                      <div className="h-full bg-amber-400 pare-progress-indeterminate" />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex justify-between text-[11px] font-mono">
                      <span className="text-[#D1D5DB] truncate max-w-[260px]">
                        {dlProgress.label}
                      </span>
                      <span className="text-emerald-400">
                        {dlProgress.total > 0 ? `${pct.toFixed(0)}% · ` : ""}
                        {formatBytes(dlProgress.downloaded)}
                        {dlProgress.total > 0
                          ? ` / ${formatBytes(dlProgress.total)}`
                          : ""}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#1C2029] overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-200"
                        style={{ width: `${dlProgress.total > 0 ? pct : 35}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] font-mono text-[#6B7280]">
                      <span>{formatSpeed(dlProgress.speed)}</span>
                      <span>ETA: {formatEta(dlProgress.eta)}</span>
                    </div>
                  </div>
                )
              ) : (
                <div className="h-2 rounded-full bg-[#1C2029] overflow-hidden">
                  <div className="h-full bg-emerald-400 pare-progress-indeterminate" />
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  onClick={() => api.cancelSetup()}
                  className="px-3.5 py-1.5 rounded-md bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-200 font-medium cursor-pointer"
                >
                  Cancel Setup
                </button>
              </div>
            </div>
          )}

          {phase === "done" && summary && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3">
                <CheckCircle
                  size={22}
                  weight="fill"
                  className="text-emerald-400 shrink-0"
                />
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-emerald-300">
                    Setup Complete!
                  </div>
                  <p className="text-[#B8C4BB] leading-relaxed">
                    Everything is installed inside{" "}
                    <span className="font-mono text-white">
                      {setupStatus.portable_root}
                    </span>
                    . Your portable AI drive is ready.
                  </p>
                </div>
              </div>

              <div className="bg-[#0D0F13] border border-[#20242E] rounded-lg p-3 space-y-1.5 font-mono text-[11px]">
                {summary.cpu && (
                  <div className="text-emerald-400">✓ Standard CPU Engine ready</div>
                )}
                {summary.cuda && (
                  <div className="text-emerald-400">✓ NVIDIA GPU Engine ready</div>
                )}
                {summary.sd && (
                  <div className="text-emerald-400">✓ Image Creator Engine ready</div>
                )}
                {summary.model && (
                  <div className="text-emerald-400">✓ Starter AI model downloaded</div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => setOpen(false)}
                  className="px-4 py-2 rounded-md bg-emerald-500 hover:bg-emerald-400 text-[#07100C] font-semibold cursor-pointer"
                >
                  Start Using PARE
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
