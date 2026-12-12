import { CheckCircle, Eject, ShieldCheck, Trash, X } from "@phosphor-icons/react";
import { useState } from "react";
import { formatBytes } from "../lib/format";
import { api } from "../lib/tauri";
import { usePareStore } from "../store/usePareStore";
import type { SafeEjectReport } from "../types/pare";

export function SafeEjectModal() {
  const open = usePareStore((s) => s.ejectModalOpen);
  const setOpen = usePareStore((s) => s.setEjectModalOpen);
  const isolation = usePareStore((s) => s.isolation);
  const refreshTelemetry = usePareStore((s) => s.refreshTelemetry);

  const [wipeCaches, setWipeCaches] = useState(true);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<SafeEjectReport | null>(null);

  if (!open) return null;

  const handlePrepare = async () => {
    setBusy(true);
    try {
      const res = await api.safeEjectPrepare(wipeCaches);
      setReport(res);
      await refreshTelemetry();
      setTimeout(() => {
        api.quitApp();
      }, 1200);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#111317] border border-[#282D38] rounded-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#232730] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Eject size={18} className="text-emerald-400" weight="bold" />
            <h2 className="text-sm font-semibold text-[#F3F4F6]">
              Safe Unplug & Privacy Check
            </h2>
          </div>
          <button
            onClick={() => {
              setReport(null);
              setOpen(false);
            }}
            className="text-[#8A94A6] hover:text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {!report ? (
            <>
              <p className="text-[#9CA3AF] leading-relaxed">
                This safely stops the AI so nothing is locked, clears temporary
                scratch files, and makes sure nothing was saved on this PC.
              </p>

              <div className="bg-[#161920] border border-[#232730] rounded-lg p-3 space-y-2 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span className="text-[#8A94A6]">USB / App Folder</span>
                  <span className="text-[#E4E7EC] truncate max-w-[230px]">
                    {isolation?.portable_root}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8A94A6]">Temp Scratch Files</span>
                  <span className="text-[#E4E7EC]">
                    {formatBytes(isolation?.ephemeral_cache_bytes ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8A94A6]">Saved Chats (kept on USB)</span>
                  <span className="text-emerald-400">
                    {formatBytes(isolation?.db_bytes ?? 0)}
                  </span>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-[#D1D5DB] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={wipeCaches}
                  onChange={(e) => setWipeCaches(e.target.checked)}
                  className="accent-emerald-500 rounded"
                />
                <Trash size={14} className="text-[#8A94A6]" />
                <span>Delete temporary scratch files before unplugging</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setOpen(false)}
                  className="px-3 py-1.5 rounded-md border border-[#2B313E] text-[#D1D5DB] hover:bg-[#1A1E26] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handlePrepare}
                  disabled={busy}
                  className="px-4 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-[#07100C] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {busy ? "Stopping..." : "Stop AI & Prepare to Unplug"}
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3">
                <CheckCircle size={22} weight="fill" className="text-emerald-400 shrink-0" />
                <div className="space-y-1">
                  <div className="font-semibold text-emerald-300 text-sm">
                    Safe to Unplug! Closing PARE...
                  </div>
                  <p className="text-[#B8C4BB] leading-relaxed">
                    The AI has stopped cleanly and cleared{" "}
                    <span className="font-mono text-white">
                      {formatBytes(report.bytes_freed)}
                    </span>{" "}
                    of temporary files. App will close automatically.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-[11px] font-mono text-emerald-400">
                <ShieldCheck size={15} weight="fill" />
                <span>
                  Nothing Left on This PC:{" "}
                  {report.zero_trace_verified ? "VERIFIED" : "CHECK"}
                </span>
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => api.quitApp()}
                  className="px-4 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-[#07100C] font-semibold cursor-pointer"
                >
                  Close App Now
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
