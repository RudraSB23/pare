import { Detective, Eject, HardDrive, ShieldCheck } from "@phosphor-icons/react";
import { formatBytes, formatMb } from "../lib/format";
import { usePareStore } from "../store/usePareStore";

export function StatusBar() {
  const isolation = usePareStore((s) => s.isolation);
  const hardware = usePareStore((s) => s.hardware);
  const liveTps = usePareStore((s) => s.liveTps);
  const runtime = usePareStore((s) => s.runtime);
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
    <footer className="h-9 shrink-0 bg-[var(--bg-rail)] border-t border-[var(--border-subtle)] px-4 flex items-center justify-between gap-4 text-[11px] leading-none text-[var(--text-secondary)] select-none">
      {/* Live Drive & Zero-Trace Seal */}
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          title={isolation?.portable_root}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-mono truncate max-w-[260px]"
        >
          <HardDrive size={13} className="text-[var(--accent)] shrink-0" />
          <span className="truncate">
            {isolation ? isolation.portable_root : "Locating portable drive..."}
          </span>
        </span>

        <span
          title="Everything stays inside this folder — nothing is stored on the host computer"
          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border font-medium ${
            isolation?.zero_trace_verified
              ? "bg-[var(--spruce-soft)] border-[var(--spruce-border)] text-[var(--spruce-text)]"
              : "bg-[var(--ochre-soft)] border-[var(--ochre-border)] text-[var(--ochre-text)]"
          }`}
        >
          <ShieldCheck size={12} weight="fill" />
          {isolation?.zero_trace_verified ? "Zero trace" : "Check folder"}
        </span>

        {incognito && (
          <span
            title="Private Mode active: nothing is saved to disk"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--ochre-soft)] border border-[var(--ochre-border)] text-[var(--ochre-text)] font-medium"
          >
            <Detective size={12} weight="fill" />
            RAM only
          </span>
        )}

        {isolation && (
          <span className="hidden lg:inline font-mono tabular-nums text-[var(--text-muted)]">
            Temp {formatBytes(isolation.ephemeral_cache_bytes)}
          </span>
        )}
      </div>

      {/* Live Proportional Memory Gauges + Safe Unplug */}
      <div className="flex items-center gap-4 shrink-0">
        {eff && (
          <div className="hidden sm:flex items-center gap-2">
            {eff.active_backend === "cuda" ? (
              <>
                <span className="text-[var(--text-muted)] font-medium">GPU</span>
                <div className="w-11 h-1.5 rounded-full bg-[var(--bg-control)] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      vramPct >= 88 ? "bg-[var(--ochre)]" : "bg-[var(--spruce)]"
                    }`}
                    style={{ width: `${vramPct}%` }}
                  />
                </div>
                <span className="font-mono tabular-nums text-[var(--text-primary)]">
                  {gpu
                    ? `${formatMb(gpu.vram_used_mb)} / ${formatMb(eff.vram_total_mb)}`
                    : formatMb(eff.vram_total_mb)}
                </span>
                {eff.is_overridden && (
                  <span className="text-[var(--ochre-text)] font-medium">Custom</span>
                )}
              </>
            ) : (
              <span className="font-mono tabular-nums text-[var(--text-primary)]">
                CPU · {eff.cpu_threads} cores
              </span>
            )}
          </div>
        )}

        {hardware && (
          <div className="hidden md:flex items-center gap-2">
            <span className="text-[var(--text-muted)] font-medium">RAM</span>
            <div className="w-11 h-1.5 rounded-full bg-[var(--bg-control)] overflow-hidden">
              <div
                className="h-full bg-[var(--sky)] transition-all duration-300"
                style={{ width: `${ramPct}%` }}
              />
            </div>
            <span className="font-mono tabular-nums text-[var(--text-primary)]">
              {formatMb(hardware.detected.ram_used_mb)} /{" "}
              {formatMb(hardware.effective.ram_total_mb)}
            </span>
          </div>
        )}

        {runtime.running && liveTps !== null && liveTps > 0 && (
          <span className="px-2 py-1 rounded-md bg-[var(--spruce-soft)] border border-[var(--spruce-border)] text-[var(--spruce-text)] font-mono tabular-nums font-medium">
            {liveTps.toFixed(1)} tok/s
          </span>
        )}

        <button
          onClick={() => setEjectModalOpen(true)}
          className="h-6 px-2.5 rounded-md bg-[var(--bg-card)] hover:bg-[var(--bg-control-hover)] border border-[var(--border-default)] text-[var(--text-primary)] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Eject size={12} weight="bold" className="text-[var(--accent)]" />
          Safe unplug
        </button>
      </div>
    </footer>
  );
}
