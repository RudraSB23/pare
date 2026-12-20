import { Detective, Eject, HardDrive, ShieldCheck } from "@phosphor-icons/react";
import { formatBytes, formatMb } from "../lib/format";
import { usePareStore } from "../store/usePareStore";

export function StatusBar() {
  const isolation = usePareStore((s) => s.isolation);
  const hardware = usePareStore((s) => s.hardware);
  const incognito = usePareStore((s) => s.incognito);
  const setEjectModalOpen = usePareStore((s) => s.setEjectModalOpen);

  const gpu = hardware?.detected.gpus[0];
  const eff = hardware?.effective;

  const vramPct =
    gpu && eff && eff.vram_total_mb > 0
      ? Math.min(100, Math.round((gpu.vram_used_mb / eff.vram_total_mb) * 100))
      : 0;
  const ramPct =
    hardware && hardware.effective.ram_total_mb > 0
      ? Math.min(
          100,
          Math.round(
            (hardware.detected.ram_used_mb / hardware.effective.ram_total_mb) * 100
          )
        )
      : 0;

  return (
    <footer className="h-8 shrink-0 bg-[var(--bg-rail)] border-t border-[var(--border-default)] px-4 flex items-center justify-between gap-4 text-[11px] leading-none text-[var(--text-secondary)] select-none">
      {/* Drive Root & Zero-Trace Seal */}
      <div className="flex items-center gap-3 min-w-0">
        <span
          title={isolation?.portable_root}
          className="inline-flex items-center gap-1.5 text-[var(--text-primary)] font-mono truncate max-w-[240px]"
        >
          <HardDrive size={12} className="text-[var(--text-muted)] shrink-0" />
          <span className="truncate">
            {isolation ? isolation.portable_root : "Locating drive..."}
          </span>
        </span>

        <span className="h-3 w-px bg-[var(--border-default)] shrink-0" />

        <span
          title="All models, chats, and temporary files stay inside this folder"
          className={`inline-flex items-center gap-1 font-medium shrink-0 ${
            isolation?.zero_trace_verified
              ? "text-[var(--status-ok-text)]"
              : "text-[var(--status-warn-text)]"
          }`}
        >
          <ShieldCheck size={12} weight="fill" />
          {isolation?.zero_trace_verified ? "No PC trace" : "Check folder"}
        </span>

        {incognito && (
          <>
            <span className="h-3 w-px bg-[var(--border-default)] shrink-0" />
            <span
              title="Private mode active: nothing is saved to disk"
              className="inline-flex items-center gap-1 text-[var(--status-warn-text)] font-medium shrink-0"
            >
              <Detective size={12} weight="fill" />
              RAM only
            </span>
          </>
        )}

        {isolation && (
          <span className="hidden lg:inline font-mono tabular-nums text-[var(--text-muted)]">
            · Temp {formatBytes(isolation.ephemeral_cache_bytes)}
          </span>
        )}
      </div>

      {/* Hardware Telemetry & Safe Unplug */}
      <div className="flex items-center gap-3.5 shrink-0">
        {eff && (
          <div className="hidden sm:flex items-center gap-2">
            {eff.active_backend === "cuda" || eff.active_backend === "vulkan" ? (
              <>
                <span className="text-[var(--text-muted)] font-medium">GPU</span>
                {gpu && gpu.vram_used_mb > 0 && (
                  <div className="w-10 h-[3px] rounded-full bg-[var(--bg-strong)] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-150 ${
                        vramPct >= 88 ? "bg-[var(--status-warn)]" : "bg-[var(--status-ok)]"
                      }`}
                      style={{ width: `${vramPct}%` }}
                    />
                  </div>
                )}
                <span className="font-mono tabular-nums text-[var(--text-primary)]">
                  {gpu && gpu.vram_used_mb > 0
                    ? `${formatMb(gpu.vram_used_mb)} / ${formatMb(eff.vram_total_mb)}`
                    : `${formatMb(eff.vram_total_mb)} · ${
                        eff.active_backend === "cuda" ? "CUDA" : "Vulkan"
                      }`}
                </span>
              </>
            ) : (
              <span className="font-mono tabular-nums text-[var(--text-primary)]">
                CPU · {eff.cpu_threads}T
              </span>
            )}
          </div>
        )}

        {hardware && (
          <div className="hidden md:flex items-center gap-2">
            <span className="text-[var(--text-muted)] font-medium">RAM</span>
            <div className="w-10 h-[3px] rounded-full bg-[var(--bg-strong)] overflow-hidden">
              <div
                className="h-full bg-[var(--text-secondary)] transition-all duration-150"
                style={{ width: `${ramPct}%` }}
              />
            </div>
            <span className="font-mono tabular-nums text-[var(--text-primary)]">
              {formatMb(hardware.detected.ram_used_mb)} /{" "}
              {formatMb(hardware.effective.ram_total_mb)}
            </span>
          </div>
        )}

        <span className="h-3 w-px bg-[var(--border-default)] hidden sm:inline-block" />

        <button
          onClick={() => setEjectModalOpen(true)}
          className="h-5.5 px-2 rounded-md bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--text-primary)] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors duration-150"
        >
          <Eject size={11} weight="bold" className="text-[var(--accent)]" />
          Safe unplug
        </button>
      </div>
    </footer>
  );
}
