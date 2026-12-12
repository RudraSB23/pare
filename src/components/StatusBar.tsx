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

  return (
    <footer className="h-8 shrink-0 bg-[#0D0F13] border-t border-[#232730] px-3 flex items-center justify-between text-[11px] font-mono leading-none text-[#8A94A6] select-none">
      <div className="flex items-center gap-3 min-w-0">
        <span
          title={isolation?.portable_root}
          className="inline-flex items-center gap-1.5 text-[#C9D1D9] truncate max-w-[280px]"
        >
          <HardDrive size={13} className="text-emerald-400 shrink-0" />
          {isolation ? isolation.portable_root : "Locating portable root..."}
        </span>

        <span
          title="Everything stays inside this folder — nothing is stored on the host computer"
          className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded ${
            isolation?.zero_trace_verified
              ? "text-emerald-400 bg-emerald-500/10"
              : "text-amber-300 bg-amber-500/10"
          }`}
        >
          <ShieldCheck size={12} weight="fill" />
          {isolation?.zero_trace_verified ? "NO PC TRACE" : "CHECK FOLDER"}
        </span>

        {incognito && (
          <span
            title="Private Mode active: nothing is saved to disk"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-300"
          >
            <Detective size={12} weight="fill" />
            PRIVATE (NOT SAVED)
          </span>
        )}

        {isolation && (
          <span className="hidden lg:inline text-[#6B7280]">
            Temp files: {formatBytes(isolation.ephemeral_cache_bytes)}
          </span>
        )}
      </div>

      <div className="flex items-center gap-4 shrink-0">
        {eff && (
          <span className="hidden sm:inline">
            {eff.active_backend === "cuda" ? (
              <>
                GPU{" "}
                <span className="text-[#E4E7EC]">
                  {gpu
                    ? `${formatMb(gpu.vram_used_mb)} / ${formatMb(eff.vram_total_mb)}`
                    : formatMb(eff.vram_total_mb)}
                </span>
                {eff.is_overridden && (
                  <span className="text-amber-400 ml-1">[CUSTOM]</span>
                )}
              </>
            ) : (
              <>
                CPU MODE · <span className="text-[#E4E7EC]">{eff.cpu_threads} cores</span>
              </>
            )}
          </span>
        )}

        {hardware && (
          <span className="hidden md:inline">
            RAM{" "}
            <span className="text-[#E4E7EC]">
              {formatMb(hardware.detected.ram_used_mb)} /{" "}
              {formatMb(hardware.effective.ram_total_mb)}
            </span>
          </span>
        )}

        {runtime.running && liveTps !== null && liveTps > 0 && (
          <span className="text-emerald-400">{liveTps.toFixed(1)} tok/s</span>
        )}

        <button
          onClick={() => setEjectModalOpen(true)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#181B21] hover:bg-[#222730] border border-[#2B313E] text-[#E4E7EC] cursor-pointer transition-colors"
        >
          <Eject size={12} weight="bold" className="text-emerald-400" />
          Safe Unplug
        </button>
      </div>
    </footer>
  );
}
