import {
  CheckCircle,
  DownloadSimple,
  FloppyDisk,
  Gauge,
  Warning,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { FitBadge } from "../components/FitBadge";
import { Select } from "../components/Select";
import { formatMb } from "../lib/format";
import { usePareStore } from "../store/usePareStore";
import type { HardwareConfig } from "../types/pare";

export function HardwareLabView() {
  const hardware = usePareStore((s) => s.hardware);
  const setupStatus = usePareStore((s) => s.setupStatus);
  const setSetupWizardOpen = usePareStore((s) => s.setSetupWizardOpen);
  const refreshEnginesAndHardware = usePareStore((s) => s.refreshEnginesAndHardware);
  const localModels = usePareStore((s) => s.localModels);
  const saveHardwareConfig = usePareStore((s) => s.saveHardwareConfig);
  const benchmarkDrive = usePareStore((s) => s.benchmarkDrive);
  const driveBenchmarking = usePareStore((s) => s.driveBenchmarking);

  const [draft, setDraft] = useState<HardwareConfig | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    void refreshEnginesAndHardware();
  }, [refreshEnginesAndHardware]);

  useEffect(() => {
    if (hardware?.config) {
      setDraft(hardware.config);
    }
  }, [hardware?.config]);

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
        backend: "auto",
        gpu_layers_mode: "auto",
      });
    } else if (preset === "vram8") {
      await applyAndSave({
        ...draft,
        override_enabled: true,
        custom_vram_mb: 8192,
        backend: "auto",
        gpu_layers_mode: "auto",
      });
    } else if (preset === "vram12") {
      await applyAndSave({
        ...draft,
        override_enabled: true,
        custom_vram_mb: 12288,
        backend: "auto",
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
    : draft.backend !== "cpu" && draft.custom_vram_mb === 4096
    ? "vram4"
    : draft.backend !== "cpu" && draft.custom_vram_mb === 8192
    ? "vram8"
    : draft.backend !== "cpu" && draft.custom_vram_mb === 12288
    ? "vram12"
    : null;

  const handleBench = async () => {
    await benchmarkDrive();
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)] p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-[22px] font-normal tracking-[-0.015em] text-[var(--text-primary)]">
            Device & hardware limits
          </h1>
          <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
            {eff.active_backend.toUpperCase()} · {formatMb(eff.vram_total_mb)} GPU ·{" "}
            {formatMb(eff.ram_available_mb)} Free RAM · {eff.cpu_threads}T
          </span>
        </div>

        {/* Unified 3-Column Spec Sheet */}
        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--border-default)] overflow-hidden">
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-muted)] font-medium">
                Graphics card (GPU)
              </span>
              <span
                className={`text-[11px] font-medium ${
                  eff.active_backend === "cuda" || eff.active_backend === "vulkan"
                    ? "text-[var(--status-ok-text)]"
                    : det.cuda_runtime_available || det.vulkan_runtime_available
                    ? "text-[var(--text-secondary)]"
                    : "text-[var(--status-err-text)]"
                }`}
              >
                {eff.active_backend === "cuda"
                  ? "CUDA ready"
                  : eff.active_backend === "vulkan"
                  ? "Vulkan ready"
                  : det.cuda_runtime_available || det.vulkan_runtime_available
                  ? "GPU engine installed"
                  : "No GPU engine"}
              </span>
            </div>
            {gpu ? (
              <>
                <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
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
                  <div className="h-[3px] rounded-full bg-[var(--bg-strong)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--status-ok)] transition-all duration-150"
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
                No dedicated GPU detected. CPU fallback active.
              </div>
            )}
          </div>

          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-muted)] font-medium">
                Processor & memory (RAM)
              </span>
              <span className="font-mono tabular-nums text-[11px] text-[var(--text-secondary)]">
                {det.cpu_physical_cores}C / {det.cpu_logical_cores}T
              </span>
            </div>
            <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
              {det.cpu_brand}
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                <span>
                  {formatMb(det.ram_used_mb)} / {formatMb(det.ram_total_mb)}
                </span>
                <span>{formatMb(det.ram_available_mb)} free</span>
              </div>
              <div className="h-[3px] rounded-full bg-[var(--bg-strong)] overflow-hidden">
                <div
                  className="h-full bg-[var(--text-primary)] transition-all duration-150"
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

          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-muted)] font-medium">
                USB average read
              </span>
              <button
                onClick={handleBench}
                disabled={driveBenchmarking}
                className="text-xs font-medium text-[var(--accent-text)] hover:underline disabled:text-[var(--text-disabled)] inline-flex items-center gap-1 cursor-pointer"
              >
                <Gauge size={13} />
                {driveBenchmarking ? "Measuring..." : "Benchmark"}
              </button>
            </div>
            <div className="text-[22px] font-normal tracking-[-0.015em] font-mono tabular-nums text-[var(--text-primary)]">
              {det.drive_read_mbps !== null
                ? `${det.drive_read_mbps.toFixed(1)} MB/s`
                : driveBenchmarking
                ? "Measuring..."
                : "Not measured"}
            </div>
            {driveBenchmarking ? (
              <div className="h-[3px] w-full rounded-full bg-[var(--bg-strong)] overflow-hidden">
                <div className="h-full bg-[var(--accent)] pare-progress-indeterminate" />
              </div>
            ) : (
              <div className="text-xs text-[var(--text-secondary)]">
                {det.drive_read_mbps !== null && det.drive_read_mbps < 120
                  ? "Slower USB: enable USB safe loading below."
                  : "3-pass average read throughput."}
              </div>
            )}
          </div>
        </div>

        {/* Installed AI Engines Strip */}
        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="font-medium text-[var(--text-primary)]">
              Engines{" "}
              <span className="font-mono font-normal text-[var(--text-muted)]">
                (.pare/runtimes/)
              </span>
            </span>

            {[
              { label: "CPU", ok: det.cpu_runtime_available },
              { label: "Vulkan GPU", ok: det.vulkan_runtime_available },
              { label: "CUDA GPU", ok: det.cuda_runtime_available },
              { label: "Image Vulkan", ok: det.sd_vulkan_runtime_available },
              { label: "Image CUDA", ok: det.sd_cuda_runtime_available },
            ].map((eng) => (
              <span
                key={eng.label}
                className={`inline-flex items-center gap-1.5 font-medium ${
                  eng.ok ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    eng.ok ? "bg-[var(--status-ok)]" : "bg-[var(--border-strong)]"
                  }`}
                />
                {eng.label}
              </span>
            ))}

            {setupStatus?.needs_setup && (
              <span className="text-[var(--status-warn-text)] font-medium">
                Setup needed
              </span>
            )}
          </div>

          <button
            onClick={() => setSetupWizardOpen(true)}
            className="h-8 px-3 rounded-lg bg-[var(--bg-panel)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
          >
            <DownloadSimple size={13} weight="bold" className="text-[var(--accent)]" />
            Manage engines
          </button>
        </div>

        {/* Lower Split: Custom Device Settings + Model Fit Preview */}
        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-default)] overflow-hidden">
          <div className="lg:col-span-2 p-6 space-y-6">
            <div className="flex items-center justify-between flex-wrap gap-3 pb-4 border-b border-[var(--border-soft)]">
              <div>
                <h2 className="text-[16px] font-medium text-[var(--text-primary)]">
                  Custom device settings
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Cap how much GPU or RAM memory PARE uses, or simulate another PC.
                </p>
              </div>

              {savedNotice && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--status-ok-text)]">
                  <CheckCircle size={14} weight="fill" /> Saved
                </span>
              )}
            </div>

            {/* Quick Presets */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                Quick presets
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "native", label: "This PC (Auto)" },
                  { id: "vram4", label: "4 GB laptop GPU" },
                  { id: "vram8", label: "8 GB mid GPU" },
                  { id: "vram12", label: "12 GB GPU" },
                  { id: "cpu", label: "CPU only" },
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
                      className={`px-3 py-1.5 rounded-lg text-xs cursor-pointer border transition-colors duration-150 ${
                        selected
                          ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-text)] font-medium"
                          : "bg-[var(--bg-panel)] hover:bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-primary)]"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Override Limits */}
            <div className="pt-5 border-t border-[var(--border-soft)] space-y-4">
              <label
                htmlFor="hw-override-toggle"
                className="flex items-center justify-between gap-4 cursor-pointer"
              >
                <div>
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    Use custom GPU / RAM limits
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Caps maximum memory usage or simulates another machine.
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[var(--border-soft)]">
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs">
                      <label
                        htmlFor="hw-custom-vram"
                        className="text-[var(--text-secondary)]"
                      >
                        Custom VRAM budget
                      </label>
                      <span className="font-mono tabular-nums text-[var(--text-primary)]">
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
                      className="pare-range"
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
                      <span className="font-mono tabular-nums text-[var(--text-primary)]">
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
                      className="pare-range"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Engine Controls with Custom Selects */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-5 border-t border-[var(--border-soft)] text-xs">
              <div className="space-y-1.5">
                <label
                  htmlFor="hw-backend"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Chat engine
                </label>
                <Select
                  id="hw-backend"
                  value={draft.backend}
                  onChange={(v) =>
                    setDraft({
                      ...draft,
                      backend: v as HardwareConfig["backend"],
                    })
                  }
                  options={[
                    { value: "auto", label: "Automatic (CUDA, then Vulkan, then CPU)" },
                    { value: "cuda", label: "NVIDIA GPU (CUDA)" },
                    { value: "vulkan", label: "Universal GPU (Vulkan)" },
                    { value: "cpu", label: "Always CPU (processor only)" },
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hw-sd-backend"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Image engine
                </label>
                <Select
                  id="hw-sd-backend"
                  value={draft.sd_backend ?? "auto"}
                  onChange={(v) =>
                    setDraft({
                      ...draft,
                      sd_backend: v as HardwareConfig["sd_backend"],
                    })
                  }
                  options={[
                    { value: "auto", label: "Automatic (best available)" },
                    { value: "cuda", label: "NVIDIA GPU (CUDA)" },
                    { value: "vulkan", label: "Universal GPU (Vulkan)" },
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hw-ctx"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Conversation memory
                </label>
                <Select
                  id="hw-ctx"
                  value={String(draft.ctx_size)}
                  onChange={(v) =>
                    setDraft({ ...draft, ctx_size: parseInt(v, 10) })
                  }
                  options={[2048, 4096, 8192, 16384, 32768].map((c) => ({
                    value: String(c),
                    label: `${c.toLocaleString()} tokens`,
                  }))}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hw-offload"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Graphics card offload
                </label>
                <div className="flex items-center gap-2">
                  <Select
                    id="hw-offload"
                    value={draft.gpu_layers_mode}
                    onChange={(v) =>
                      setDraft({
                        ...draft,
                        gpu_layers_mode: v as "auto" | "manual",
                      })
                    }
                    className="flex-1"
                    options={[
                      { value: "auto", label: "Automatic (recommended)" },
                      { value: "manual", label: "Manual layer count" },
                    ]}
                  />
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
                      className="w-20 h-9 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg px-2.5 font-mono tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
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
                <Select
                  id="hw-kv"
                  value={draft.kv_cache_type}
                  onChange={(v) =>
                    setDraft({
                      ...draft,
                      kv_cache_type: v as HardwareConfig["kv_cache_type"],
                    })
                  }
                  options={[
                    { value: "q8_0", label: "Balanced (q8_0, saves 45% VRAM)" },
                    { value: "q4_0", label: "Compact (q4_0, smallest VRAM)" },
                    { value: "f16", label: "Uncompressed (f16, max quality)" },
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hw-threads"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  CPU threads (0 = Auto)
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
                  className="w-full h-9 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg px-3 font-mono tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hw-flash"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Flash Attention
                </label>
                <Select
                  id="hw-flash"
                  value={draft.flash_attn}
                  onChange={(v) =>
                    setDraft({
                      ...draft,
                      flash_attn: v as HardwareConfig["flash_attn"],
                    })
                  }
                  options={[
                    { value: "auto", label: "Automatic" },
                    { value: "on", label: "Always on" },
                    { value: "off", label: "Off" },
                  ]}
                />
              </div>
            </div>

            {/* Portability Checkboxes */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-[var(--border-soft)] text-xs">
              <label className="flex items-center gap-2 py-1 cursor-pointer text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={draft.no_mmap}
                  onChange={(e) => setDraft({ ...draft, no_mmap: e.target.checked })}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                <span>USB safe loading</span>
              </label>

              <label className="flex items-center gap-2 py-1 cursor-pointer text-[var(--text-primary)]">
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

              <label className="flex items-center gap-2 py-1 cursor-pointer text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={draft.clear_cache_on_exit}
                  onChange={(e) =>
                    setDraft({ ...draft, clear_cache_on_exit: e.target.checked })
                  }
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                <span>Clear temp on close</span>
              </label>
            </div>

            <div className="flex items-center justify-end pt-4 border-t border-[var(--border-soft)]">
              <button
                onClick={() => applyAndSave(draft)}
                className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
              >
                <FloppyDisk size={14} weight="bold" />
                Save settings
              </button>
            </div>
          </div>

          {/* Right Column: Live Model Fit Preview */}
          <div className="bg-[var(--bg-panel)] p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-[16px] font-medium text-[var(--text-primary)]">
                Model fit preview
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                How local models run under these settings.
              </p>
            </div>

            {isDirty ? (
              <div className="p-3 rounded-lg bg-[var(--status-warn-soft)] border border-[var(--status-warn-border)] text-xs text-[var(--status-warn-text)] flex items-start gap-2">
                <Warning size={14} className="shrink-0 mt-0.5" />
                <span>
                  Unsaved changes: click Save settings to recalculate model fit.
                </span>
              </div>
            ) : (
              eff.is_overridden && (
                <div className="p-3 rounded-lg bg-[var(--status-warn-soft)] border border-[var(--status-warn-border)] text-xs text-[var(--status-warn-text)] flex items-start gap-2">
                  <Warning size={14} className="shrink-0 mt-0.5" />
                  <span>Custom hardware limits are active.</span>
                </div>
              )
            )}

            <div className="divide-y divide-[var(--border-soft)] border-t border-[var(--border-soft)]">
              {localModels.length === 0 ? (
                <div className="py-4 text-xs text-[var(--text-muted)]">
                  No local models found yet.
                </div>
              ) : (
                localModels.map((m) => (
                  <div key={m.path} className="py-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--text-primary)] truncate">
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
