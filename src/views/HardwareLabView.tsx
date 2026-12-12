import {
  CheckCircle,
  Cpu,
  DownloadSimple,
  FloppyDisk,
  Gauge,
  HardDrive,
  Sliders,
  Warning,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { FitBadge } from "../components/FitBadge";
import { formatMb } from "../lib/format";
import { usePareStore } from "../store/usePareStore";
import type { HardwareConfig } from "../types/pare";

export function HardwareLabView() {
  const hardware = usePareStore((s) => s.hardware);
  const setupStatus = usePareStore((s) => s.setupStatus);
  const setSetupWizardOpen = usePareStore((s) => s.setSetupWizardOpen);
  const localModels = usePareStore((s) => s.localModels);
  const saveHardwareConfig = usePareStore((s) => s.saveHardwareConfig);
  const benchmarkDrive = usePareStore((s) => s.benchmarkDrive);

  const [draft, setDraft] = useState<HardwareConfig | null>(null);
  const [benching, setBenching] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (hardware?.config && !draft) {
      setDraft(hardware.config);
    }
  }, [hardware, draft]);

  if (!hardware || !draft) {
    return (
      <div className="p-6 text-xs font-mono text-[#8A94A6]">
        Probing host hardware...
      </div>
    );
  }

  const det = hardware.detected;
  const eff = hardware.effective;
  const gpu = det.gpus[0];

  const applyAndSave = async (next: HardwareConfig) => {
    setDraft(next);
    await saveHardwareConfig(next);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1600);
  };

  const applyPreset = async (
    preset: "native" | "vram4" | "vram8" | "vram12" | "cpu"
  ) => {
    if (preset === "native") {
      await applyAndSave({
        ...draft,
        override_enabled: false,
        custom_vram_mb: null,
        custom_ram_mb: null,
        backend: "auto",
        gpu_layers_mode: "auto",
      });
    } else if (preset === "vram4") {
      await applyAndSave({
        ...draft,
        override_enabled: true,
        custom_vram_mb: 4096,
        backend: "cuda",
        gpu_layers_mode: "auto",
      });
    } else if (preset === "vram8") {
      await applyAndSave({
        ...draft,
        override_enabled: true,
        custom_vram_mb: 8192,
        backend: "cuda",
        gpu_layers_mode: "auto",
      });
    } else if (preset === "vram12") {
      await applyAndSave({
        ...draft,
        override_enabled: true,
        custom_vram_mb: 12288,
        backend: "cuda",
        gpu_layers_mode: "auto",
      });
    } else if (preset === "cpu") {
      await applyAndSave({
        ...draft,
        override_enabled: true,
        custom_vram_mb: 0,
        backend: "cpu",
        gpu_layers_mode: "auto",
      });
    }
  };

  const handleBench = async () => {
    setBenching(true);
    try {
      await benchmarkDrive();
    } finally {
      setBenching(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#0A0B0D] p-6 space-y-6">
      {/* Top Detected Telemetry Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#111317] border border-[#232730] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-mono text-[#8A94A6]">
            <span>GRAPHICS CARD (GPU)</span>
            <span
              className={
                det.cuda_runtime_available ? "text-emerald-400" : "text-red-400"
              }
            >
              {det.cuda_runtime_available ? "GPU READY" : "NO GPU ENGINE"}
            </span>
          </div>
          {gpu ? (
            <>
              <div className="text-sm font-semibold text-[#F3F4F6] truncate">
                {gpu.name}
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono text-[#9CA3AF]">
                  <span>
                    VRAM: {formatMb(gpu.vram_used_mb)} / {formatMb(gpu.vram_total_mb)}
                  </span>
                  <span>
                    {gpu.temperature_c !== null ? `${gpu.temperature_c}°C · ` : ""}
                    {gpu.utilization_pct}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#1C2029] overflow-hidden">
                  <div
                    className="h-full bg-emerald-500"
                    style={{
                      width: `${Math.min(
                        100,
                        (gpu.vram_used_mb / Math.max(1, gpu.vram_total_mb)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="text-xs text-[#9CA3AF]">
              No NVIDIA GPU detected via nvidia-smi. CPU fallback active.
            </div>
          )}
        </div>

        <div className="bg-[#111317] border border-[#232730] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-mono text-[#8A94A6]">
            <span>PROCESSOR & MEMORY (RAM)</span>
            <Cpu size={14} className="text-emerald-400" />
          </div>
          <div className="text-sm font-semibold text-[#F3F4F6] truncate">
            {det.cpu_brand}
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono text-[#9CA3AF]">
              <span>
                RAM: {formatMb(det.ram_used_mb)} / {formatMb(det.ram_total_mb)}
              </span>
              <span>
                {det.cpu_physical_cores}C / {det.cpu_logical_cores}T
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[#1C2029] overflow-hidden">
              <div
                className="h-full bg-sky-500"
                style={{
                  width: `${Math.min(
                    100,
                    (det.ram_used_mb / Math.max(1, det.ram_total_mb)) * 100
                  )}%`,
                }}
              />
            </div>
          </div>
        </div>

        <div className="bg-[#111317] border border-[#232730] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-mono text-[#8A94A6]">
            <span>USB DRIVE READ SPEED</span>
            <HardDrive size={14} className="text-emerald-400" />
          </div>
          <div className="text-sm font-semibold font-mono text-[#F3F4F6]">
            {det.drive_read_mbps !== null
              ? `${det.drive_read_mbps.toFixed(1)} MB/s`
              : "Not tested yet"}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#8A94A6]">
              {det.drive_read_mbps !== null && det.drive_read_mbps < 120
                ? "Slower USB — try turning on USB Safe Loading"
                : "Checks how fast models load from your drive"}
            </span>
            <button
              onClick={handleBench}
              disabled={benching}
              className="shrink-0 h-7 px-2.5 rounded bg-[#181B21] hover:bg-[#232732] border border-[#2B313E] text-[11px] font-mono text-emerald-300 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Gauge size={13} />
              {benching ? "Testing..." : "Test Speed"}
            </button>
          </div>
          {benching && (
            <div className="h-1 w-full rounded-full bg-[#1C2029] overflow-hidden">
              <div className="h-full bg-emerald-400 pare-progress-indeterminate" />
            </div>
          )}
        </div>
      </div>

      {/* Installed AI Engines & Setup Card */}
      <div className="bg-[#111317] border border-[#232730] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-mono text-emerald-400">
            INSTALLED AI ENGINES (runtimes/)
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            {[
              { label: "CPU Engine", ok: det.cpu_runtime_available },
              { label: "NVIDIA GPU Engine", ok: det.cuda_runtime_available },
              { label: "Image Engine", ok: det.sd_runtime_available },
            ].map((eng) => (
              <span
                key={eng.label}
                className={`px-2 py-0.5 rounded border ${
                  eng.ok
                    ? "bg-emerald-500/12 border-emerald-500/30 text-emerald-300"
                    : "bg-[#181B21] border-[#282D38] text-[#6B7280]"
                }`}
              >
                {eng.ok ? "✓ " : "○ "}
                {eng.label}
              </span>
            ))}
            {setupStatus?.needs_setup && (
              <span className="text-amber-300">Setup needed</span>
            )}
          </div>
        </div>

        <button
          onClick={() => setSetupWizardOpen(true)}
          className="h-9 px-3.5 rounded-lg bg-[#181B21] hover:bg-[#222732] border border-[#2C3444] text-xs font-semibold text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <DownloadSimple size={15} weight="bold" />
          Install / Update Engines
        </button>
      </div>

      {/* Custom Hardware Config & Overrides */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#111317] border border-[#232730] rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-3 pb-3 border-b border-[#20242E]">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F3F4F6]">
                <Sliders size={16} className="text-emerald-400" />
                Custom Device Settings
              </div>
              <p className="text-xs text-[#8A94A6]">
                Change how much GPU/RAM memory PARE uses or test how models fit
                on another computer.
              </p>
            </div>

            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-mono text-emerald-400">
                <CheckCircle size={14} weight="fill" /> Saved to USB
              </span>
            )}
          </div>

          {/* Quick Spec Presets */}
          <div className="space-y-2">
            <div className="text-[11px] font-mono text-[#8A94A6]">
              QUICK PRESETS
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                { id: "native", label: "This Computer (Auto)" },
                { id: "vram4", label: "4 GB Laptop GPU" },
                { id: "vram8", label: "8 GB Mid GPU" },
                { id: "vram12", label: "12 GB Workstation" },
                { id: "cpu", label: "No GPU (CPU Only)" },
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() =>
                    applyPreset(
                      p.id as "native" | "vram4" | "vram8" | "vram12" | "cpu"
                    )
                  }
                  className="px-3 py-1.5 rounded-md bg-[#181B21] hover:bg-[#222732] border border-[#2B313E] text-xs font-mono text-[#D1D5DB] cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Override Toggles & Sliders */}
          <div className="p-4 rounded-lg bg-[#0D0F13] border border-[#20242E] space-y-4">
            <label className="flex items-center justify-between cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-[#E4E7EC]">
                  Use Custom GPU / RAM Limits
                </div>
                <div className="text-[11px] text-[#8A94A6]">
                  Lets you cap how much memory the AI can use or preview other
                  PCs.
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.override_enabled}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    override_enabled: e.target.checked,
                    custom_vram_mb:
                      e.target.checked && draft.custom_vram_mb === null
                        ? gpu?.vram_total_mb ?? 6144
                        : draft.custom_vram_mb,
                    custom_ram_mb:
                      e.target.checked && draft.custom_ram_mb === null
                        ? det.ram_total_mb
                        : draft.custom_ram_mb,
                  })
                }
                className="w-4 h-4 accent-emerald-500"
              />
            </label>

            {draft.override_enabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#1C2029]">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-[#8A94A6]">CUSTOM VRAM BUDGET</span>
                    <span className="text-amber-300">
                      {formatMb(draft.custom_vram_mb ?? 0)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24576}
                    step={512}
                    value={draft.custom_vram_mb ?? 0}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        custom_vram_mb: parseInt(e.target.value, 10),
                      })
                    }
                    className="w-full accent-amber-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-[#8A94A6]">CUSTOM RAM BUDGET</span>
                    <span className="text-amber-300">
                      {formatMb(draft.custom_ram_mb ?? det.ram_total_mb)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2048}
                    max={65536}
                    step={1024}
                    value={draft.custom_ram_mb ?? det.ram_total_mb}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        custom_ram_mb: parseInt(e.target.value, 10),
                      })
                    }
                    className="w-full accent-amber-400"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Runtime Engine Flags */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-mono text-[#8A94A6]">
                RUN AI ON
              </label>
              <select
                value={draft.backend}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    backend: e.target.value as HardwareConfig["backend"],
                  })
                }
                className="w-full h-9 bg-[#161920] border border-[#282D38] rounded-md px-2.5 font-mono text-[#E4E7EC]"
              >
                <option value="auto">Automatic (Use GPU if available)</option>
                <option value="cuda">Always Use GPU (NVIDIA)</option>
                <option value="cpu">Always Use CPU (Processor Only)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-mono text-[#8A94A6]">
                CONVERSATION MEMORY
              </label>
              <select
                value={draft.ctx_size}
                onChange={(e) =>
                  setDraft({ ...draft, ctx_size: parseInt(e.target.value, 10) })
                }
                className="w-full h-9 bg-[#161920] border border-[#282D38] rounded-md px-2.5 font-mono text-[#E4E7EC]"
              >
                {[2048, 4096, 8192, 16384, 32768].map((c) => (
                  <option key={c} value={c}>
                    {c.toLocaleString()} words/tokens
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-mono text-[#8A94A6]">
                GRAPHICS CARD OFFLOAD
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={draft.gpu_layers_mode}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      gpu_layers_mode: e.target.value as "auto" | "manual",
                    })
                  }
                  className="flex-1 h-9 bg-[#161920] border border-[#282D38] rounded-md px-2.5 font-mono text-[#E4E7EC]"
                >
                  <option value="auto">Automatic (Recommended)</option>
                  <option value="manual">Manual Layer Count</option>
                </select>
                {draft.gpu_layers_mode === "manual" && (
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={draft.gpu_layers_manual}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        gpu_layers_manual: parseInt(e.target.value || "0", 10),
                      })
                    }
                    className="w-20 h-9 bg-[#161920] border border-[#282D38] rounded-md px-2 font-mono text-[#E4E7EC]"
                  />
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-mono text-[#8A94A6]">
                MEMORY COMPRESSION
              </label>
              <select
                value={draft.kv_cache_type}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    kv_cache_type: e.target.value as HardwareConfig["kv_cache_type"],
                  })
                }
                className="w-full h-9 bg-[#161920] border border-[#282D38] rounded-md px-2.5 font-mono text-[#E4E7EC]"
              >
                <option value="q8_0">Balanced (Saves 45% GPU memory)</option>
                <option value="q4_0">High Savings (Smallest GPU memory)</option>
                <option value="f16">Uncompressed (Highest quality)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-mono text-[#8A94A6]">
                CPU CORES TO USE (0 = AUTO)
              </label>
              <input
                type="number"
                min={0}
                max={128}
                value={draft.cpu_threads}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    cpu_threads: parseInt(e.target.value || "0", 10),
                  })
                }
                className="w-full h-9 bg-[#161920] border border-[#282D38] rounded-md px-2.5 font-mono text-[#E4E7EC]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-mono text-[#8A94A6]">
                SPEED BOOST (FLASH ATTENTION)
              </label>
              <select
                value={draft.flash_attn}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    flash_attn: e.target.value as HardwareConfig["flash_attn"],
                  })
                }
                className="w-full h-9 bg-[#161920] border border-[#282D38] rounded-md px-2.5 font-mono text-[#E4E7EC]"
              >
                <option value="auto">Automatic</option>
                <option value="on">Always On</option>
                <option value="off">Off</option>
              </select>
            </div>
          </div>

          {/* Portability & SD Checkboxes */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
            <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#0D0F13] border border-[#20242E] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.no_mmap}
                onChange={(e) => setDraft({ ...draft, no_mmap: e.target.checked })}
                className="accent-emerald-500"
              />
              <span>USB Safe Loading</span>
            </label>

            <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#0D0F13] border border-[#20242E] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.sd_offload_to_cpu}
                onChange={(e) =>
                  setDraft({ ...draft, sd_offload_to_cpu: e.target.checked })
                }
                className="accent-emerald-500"
              />
              <span>Low-VRAM Image Mode</span>
            </label>

            <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#0D0F13] border border-[#20242E] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.clear_cache_on_exit}
                onChange={(e) =>
                  setDraft({ ...draft, clear_cache_on_exit: e.target.checked })
                }
                className="accent-emerald-500"
              />
              <span>Clear Temp Files on Close</span>
            </label>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#20242E]">
            <div className="text-[11px] font-mono text-[#8A94A6]">
              Active: {eff.active_backend.toUpperCase()} ·{" "}
              {formatMb(eff.vram_total_mb)} GPU · {formatMb(eff.ram_available_mb)}{" "}
              Free RAM · {eff.cpu_threads} cores
            </div>
            <button
              onClick={() => applyAndSave(draft)}
              className="h-9 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#07100C] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FloppyDisk size={15} weight="bold" />
              Save Settings
            </button>
          </div>
        </div>

        {/* Live Impact Preview on Local Models */}
        <div className="bg-[#111317] border border-[#232730] rounded-xl p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#F3F4F6]">
              How Your Models Will Run
            </h3>
            <p className="text-xs text-[#8A94A6]">
              Preview of how each model on your USB drive fits these settings.
            </p>
          </div>

          {eff.is_overridden && (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-2">
              <Warning size={14} className="text-amber-400 shrink-0 mt-0.5" />
              <span>
                Hardware override is active. Click Apply to recalculate catalog
                and launch flags.
              </span>
            </div>
          )}

          <div className="space-y-2.5">
            {localModels.length === 0 ? (
              <div className="text-xs text-[#6B7280]">No local models yet.</div>
            ) : (
              localModels.map((m) => (
                <div
                  key={m.path}
                  className="p-3 rounded-lg bg-[#0D0F13] border border-[#1E222B] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#E4E7EC] truncate">
                      {m.name}
                    </span>
                    <FitBadge fit={m.fit} compact />
                  </div>
                  <div className="text-[11px] font-mono text-[#8A94A6]">
                    {m.fit.reason}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
