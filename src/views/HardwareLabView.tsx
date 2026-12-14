import {
  Check,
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
      <div className="p-6 text-xs text-[var(--text-secondary)]">
        Probing host hardware...
      </div>
    );
  }

  const det = hardware.detected;
  const eff = hardware.effective;
  const gpu = det.gpus[0];
  const isDirty = JSON.stringify(draft) !== JSON.stringify(hardware.config);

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

  const activePreset = !draft.override_enabled
    ? "native"
    : draft.backend === "cpu" && draft.custom_vram_mb === 0
    ? "cpu"
    : draft.backend === "cuda" && draft.custom_vram_mb === 4096
    ? "vram4"
    : draft.backend === "cuda" && draft.custom_vram_mb === 8192
    ? "vram8"
    : draft.backend === "cuda" && draft.custom_vram_mb === 12288
    ? "vram12"
    : null;

  const handleBench = async () => {
    setBenching(true);
    try {
      await benchmarkDrive();
    } finally {
      setBenching(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)] p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Detected Telemetry Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                Graphics card (GPU)
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                  det.cuda_runtime_available
                    ? "bg-[var(--spruce-soft)] border-[var(--spruce-border)] text-[var(--spruce-text)]"
                    : "bg-[var(--danger-soft)] border-[var(--danger-border)] text-[var(--danger-text)]"
                }`}
              >
                {det.cuda_runtime_available ? "GPU ready" : "No GPU engine"}
              </span>
            </div>
            {gpu ? (
              <>
                <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                  {gpu.name}
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                    <span>
                      {formatMb(gpu.vram_used_mb)} / {formatMb(gpu.vram_total_mb)}
                    </span>
                    <span>
                      {gpu.temperature_c !== null ? `${gpu.temperature_c}°C · ` : ""}
                      {gpu.utilization_pct}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--spruce)] transition-all duration-300"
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
              <div className="text-xs text-[var(--text-secondary)]">
                No NVIDIA GPU detected via nvidia-smi. CPU fallback active.
              </div>
            )}
          </div>

          <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                Processor & memory (RAM)
              </span>
              <Cpu size={15} className="text-[var(--sky)]" />
            </div>
            <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
              {det.cpu_brand}
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                <span>
                  {formatMb(det.ram_used_mb)} / {formatMb(det.ram_total_mb)}
                </span>
                <span>
                  {det.cpu_physical_cores}C / {det.cpu_logical_cores}T
                </span>
              </div>
              <div className="h-2 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                <div
                  className="h-full bg-[var(--sky)] transition-all duration-300"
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

          <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                USB drive read speed
              </span>
              <HardDrive size={15} className="text-[var(--accent)]" />
            </div>
            <div className="text-base font-semibold font-mono tabular-nums text-[var(--text-primary)]">
              {det.drive_read_mbps !== null
                ? `${det.drive_read_mbps.toFixed(1)} MB/s`
                : "Not tested yet"}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--text-secondary)]">
                {det.drive_read_mbps !== null && det.drive_read_mbps < 120
                  ? "Slower USB — try turning on USB safe loading"
                  : "Measures how fast models load from this drive"}
              </span>
              <button
                onClick={handleBench}
                disabled={benching}
                className="shrink-0 h-8 px-3 rounded-lg bg-[var(--bg-control)] hover:bg-[var(--bg-control-hover)] border border-[var(--border-default)] disabled:text-[var(--text-muted)] text-xs font-medium text-[var(--accent-text)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Gauge size={14} />
                {benching ? "Testing..." : "Test speed"}
              </button>
            </div>
            {benching && (
              <div className="h-1.5 w-full rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                <div className="h-full bg-[var(--accent)] pare-progress-indeterminate" />
              </div>
            )}
          </div>
        </div>

        {/* Installed AI Engines & Setup Card */}
        <div className="bg-[var(--bg-panel)] border border-[var(--border-default)] rounded-2xl p-4 px-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Installed AI engines{" "}
              <span className="font-mono font-normal text-[var(--text-muted)]">
                (.pare/runtimes/)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {[
                { label: "CPU engine", ok: det.cpu_runtime_available },
                { label: "NVIDIA GPU engine", ok: det.cuda_runtime_available },
                { label: "Image engine", ok: det.sd_runtime_available },
              ].map((eng) => (
                <span
                  key={eng.label}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-medium ${
                    eng.ok
                      ? "bg-[var(--spruce-soft)] border-[var(--spruce-border)] text-[var(--spruce-text)]"
                      : "bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-muted)]"
                  }`}
                >
                  {eng.ok ? (
                    <Check size={12} weight="bold" />
                  ) : (
                    <span className="w-2 h-2 rounded-full border border-current opacity-60" />
                  )}
                  {eng.label}
                </span>
              ))}
              {setupStatus?.needs_setup && (
                <span className="text-[var(--ochre-text)] font-medium">
                  Setup needed
                </span>
              )}
            </div>
          </div>

          <button
            onClick={() => setSetupWizardOpen(true)}
            className="h-9 px-4 rounded-xl bg-[var(--bg-card)] hover:bg-[var(--bg-control-hover)] border border-[var(--border-default)] text-xs font-semibold text-[var(--accent-text)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <DownloadSimple size={15} weight="bold" />
            Install / update engines
          </button>
        </div>

        {/* Custom Hardware Config & Live Fit Preview (no nested bordered boxes) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-[var(--bg-panel)] border border-[var(--border-default)] rounded-2xl p-6 space-y-6">
            <div className="flex items-center justify-between flex-wrap gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
                  <Sliders size={17} className="text-[var(--accent)]" />
                  Custom device settings
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Cap how much GPU or RAM memory PARE uses, or simulate another PC.
                </p>
              </div>

              {savedNotice && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--spruce-soft)] border border-[var(--spruce-border)] text-xs font-medium text-[var(--spruce-text)]">
                  <CheckCircle size={14} weight="fill" /> Saved to USB
                </span>
              )}
            </div>

            {/* Quick Spec Presets */}
            <div className="space-y-2.5">
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                Quick presets
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: "native", label: "This computer (Auto)" },
                  { id: "vram4", label: "4 GB laptop GPU" },
                  { id: "vram8", label: "8 GB mid GPU" },
                  { id: "vram12", label: "12 GB workstation" },
                  { id: "cpu", label: "No GPU (CPU only)" },
                ].map((p) => {
                  const selected = activePreset === p.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() =>
                        applyPreset(
                          p.id as "native" | "vram4" | "vram8" | "vram12" | "cpu"
                        )
                      }
                      className={`px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer border transition-colors ${
                        selected
                          ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-text)] font-semibold"
                          : "bg-[var(--bg-card)] hover:bg-[var(--bg-control-hover)] border-[var(--border-default)] text-[var(--text-primary)]"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Override Toggles & Sliders (flush section divider) */}
            <div className="pt-5 border-t border-[var(--border-subtle)] space-y-4">
              <label
                htmlFor="hw-override-toggle"
                className="flex items-center justify-between gap-4 cursor-pointer"
              >
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Use custom GPU / RAM limits
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Caps maximum memory usage or previews how models run on target
                    hardware.
                  </div>
                </div>
                <input
                  id="hw-override-toggle"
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
                  className="w-4 h-4 accent-[var(--accent)]"
                />
              </label>

              {draft.override_enabled && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[var(--border-subtle)]">
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs">
                      <label
                        htmlFor="hw-custom-vram"
                        className="text-[var(--text-secondary)]"
                      >
                        Custom VRAM budget
                      </label>
                      <span className="font-mono tabular-nums text-[var(--ochre-text)]">
                        {formatMb(draft.custom_vram_mb ?? 0)}
                      </span>
                    </div>
                    <input
                      id="hw-custom-vram"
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
                      className="w-full accent-[var(--ochre)]"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between text-xs">
                      <label
                        htmlFor="hw-custom-ram"
                        className="text-[var(--text-secondary)]"
                      >
                        Custom RAM budget
                      </label>
                      <span className="font-mono tabular-nums text-[var(--ochre-text)]">
                        {formatMb(draft.custom_ram_mb ?? det.ram_total_mb)}
                      </span>
                    </div>
                    <input
                      id="hw-custom-ram"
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
                      className="w-full accent-[var(--ochre)]"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Runtime Engine Flags */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-5 border-t border-[var(--border-subtle)] text-xs">
              <div className="space-y-1.5">
                <label
                  htmlFor="hw-backend"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Run AI on
                </label>
                <select
                  id="hw-backend"
                  value={draft.backend}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      backend: e.target.value as HardwareConfig["backend"],
                    })
                  }
                  className="w-full h-9 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl px-3 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                >
                  <option value="auto">Automatic (use GPU if available)</option>
                  <option value="cuda">Always use GPU (NVIDIA)</option>
                  <option value="cpu">Always use CPU (processor only)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hw-ctx"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Conversation memory
                </label>
                <select
                  id="hw-ctx"
                  value={draft.ctx_size}
                  onChange={(e) =>
                    setDraft({ ...draft, ctx_size: parseInt(e.target.value, 10) })
                  }
                  className="w-full h-9 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl px-3 font-mono tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                >
                  {[2048, 4096, 8192, 16384, 32768].map((c) => (
                    <option key={c} value={c}>
                      {c.toLocaleString()} words/tokens
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hw-offload"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Graphics card offload
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="hw-offload"
                    value={draft.gpu_layers_mode}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        gpu_layers_mode: e.target.value as "auto" | "manual",
                      })
                    }
                    className="flex-1 h-9 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl px-3 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                  >
                    <option value="auto">Automatic (recommended)</option>
                    <option value="manual">Manual layer count</option>
                  </select>
                  {draft.gpu_layers_mode === "manual" && (
                    <input
                      aria-label="Manual GPU layer count"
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
                      className="w-20 h-9 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl px-2.5 font-mono tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                    />
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hw-kv"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Memory compression
                </label>
                <select
                  id="hw-kv"
                  value={draft.kv_cache_type}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      kv_cache_type: e.target.value as HardwareConfig["kv_cache_type"],
                    })
                  }
                  className="w-full h-9 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl px-3 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                >
                  <option value="q8_0">Balanced (saves 45% GPU memory)</option>
                  <option value="q4_0">High savings (smallest GPU memory)</option>
                  <option value="f16">Uncompressed (highest quality)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hw-threads"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  CPU cores to use (0 = Auto)
                </label>
                <input
                  id="hw-threads"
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
                  className="w-full h-9 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl px-3 font-mono tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hw-flash"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Speed boost (Flash Attention)
                </label>
                <select
                  id="hw-flash"
                  value={draft.flash_attn}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      flash_attn: e.target.value as HardwareConfig["flash_attn"],
                    })
                  }
                  className="w-full h-9 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl px-3 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                >
                  <option value="auto">Automatic</option>
                  <option value="on">Always on</option>
                  <option value="off">Off</option>
                </select>
              </div>
            </div>

            {/* Portability & SD Checkboxes (flush grid, no nested border) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-[var(--border-subtle)] text-xs">
              <label className="flex items-center gap-2.5 py-1.5 cursor-pointer text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={draft.no_mmap}
                  onChange={(e) => setDraft({ ...draft, no_mmap: e.target.checked })}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                <span>USB safe loading</span>
              </label>

              <label className="flex items-center gap-2.5 py-1.5 cursor-pointer text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={draft.sd_offload_to_cpu}
                  onChange={(e) =>
                    setDraft({ ...draft, sd_offload_to_cpu: e.target.checked })
                  }
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                <span>Low-VRAM image mode</span>
              </label>

              <label className="flex items-center gap-2.5 py-1.5 cursor-pointer text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={draft.clear_cache_on_exit}
                  onChange={(e) =>
                    setDraft({ ...draft, clear_cache_on_exit: e.target.checked })
                  }
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                <span>Clear temp files on close</span>
              </label>
            </div>

            <div className="flex items-center justify-between flex-wrap gap-3 pt-4 border-t border-[var(--border-subtle)]">
              <div className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                Active: {eff.active_backend.toUpperCase()} ·{" "}
                {formatMb(eff.vram_total_mb)} GPU · {formatMb(eff.ram_available_mb)}{" "}
                Free RAM · {eff.cpu_threads} cores
              </div>
              <button
                onClick={() => applyAndSave(draft)}
                className="h-9 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <FloppyDisk size={15} weight="bold" />
                Save settings
              </button>
            </div>
          </div>

          {/* Live Impact Preview on Local Models (flush list directly inside panel) */}
          <div className="bg-[var(--bg-panel)] border border-[var(--border-default)] rounded-2xl p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                How your models will run
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Preview of how each model on your USB drive fits these settings.
              </p>
            </div>

            {isDirty ? (
              <div className="p-3 rounded-xl bg-[var(--ochre-soft)] border border-[var(--ochre-border)] text-xs text-[var(--ochre-text)] flex items-start gap-2">
                <Warning size={15} className="shrink-0 mt-0.5" />
                <span>
                  Unsaved changes — click Save settings to recalculate model fit
                  and launch flags.
                </span>
              </div>
            ) : (
              eff.is_overridden && (
                <div className="p-3 rounded-xl bg-[var(--ochre-soft)] border border-[var(--ochre-border)] text-xs text-[var(--ochre-text)] flex items-start gap-2">
                  <Warning size={15} className="shrink-0 mt-0.5" />
                  <span>Custom hardware limits are active.</span>
                </div>
              )
            )}

            <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
              {localModels.length === 0 ? (
                <div className="py-4 text-xs text-[var(--text-muted)]">
                  No local models found yet.
                </div>
              ) : (
                localModels.map((m) => (
                  <div key={m.path} className="py-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {m.name}
                      </span>
                      <FitBadge fit={m.fit} compact />
                    </div>
                    <div className="text-[11.5px] text-[var(--text-secondary)]">
                      {m.fit.reason}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
