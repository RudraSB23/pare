import { Check, Copy, ShieldCheck, TerminalWindow } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { usePareStore } from "../store/usePareStore";

export function LogsView() {
  const logs = usePareStore((s) => s.logs);
  const runtime = usePareStore((s) => s.runtime);
  const isolation = usePareStore((s) => s.isolation);

  const [filter, setFilter] = useState("");
  const [copiedApi, setCopiedApi] = useState(false);
  const tailRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (tailRef.current) {
      tailRef.current.scrollTop = tailRef.current.scrollHeight;
    }
  }, [logs]);

  const filtered = filter.trim()
    ? logs.filter((l) => l.toLowerCase().includes(filter.toLowerCase()))
    : logs;

  const copyApi = async () => {
    if (!runtime.api_base_url) return;
    await navigator.clipboard.writeText(runtime.api_base_url);
    setCopiedApi(true);
    setTimeout(() => setCopiedApi(false), 1500);
  };

  return (
    <div className="h-full flex flex-col min-h-0 bg-[#0A0B0D] p-6 gap-4">
      {/* Top Endpoint & Zero-Trace Telemetry */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 shrink-0">
        <div className="bg-[#111317] border border-[#232730] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono text-[#8A94A6]">
            <span>LOCAL APP LINK (OPENAI API)</span>
            <span className={runtime.running ? "text-emerald-400" : "text-[#6B7280]"}>
              {runtime.running ? "ACTIVE ON THIS PC" : "OFFLINE"}
            </span>
          </div>

          {runtime.running && runtime.api_base_url ? (
            <div className="flex items-center justify-between gap-2 bg-[#0D0F13] border border-[#222732] rounded-lg px-3 py-2 font-mono text-xs">
              <span className="text-emerald-300 truncate">
                {runtime.api_base_url}
              </span>
              <button
                onClick={copyApi}
                className="inline-flex items-center gap-1 text-[#9CA3AF] hover:text-white cursor-pointer shrink-0"
              >
                {copiedApi ? (
                  <Check size={14} className="text-emerald-400" />
                ) : (
                  <Copy size={14} />
                )}
              </button>
            </div>
          ) : (
            <div className="text-xs text-[#6B7280]">
              Start a model to connect other apps (like VS Code or scripts)
              locally.
            </div>
          )}
        </div>

        <div className="bg-[#111317] border border-[#232730] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono text-[#8A94A6]">
            <span>PRIVATE FOLDER PATHS (NO PC TRACE)</span>
            <ShieldCheck size={15} className="text-emerald-400" />
          </div>
          <div className="grid grid-cols-1 gap-1 text-[11px] font-mono max-h-20 overflow-y-auto">
            {isolation &&
              Object.entries(isolation.redirected_env_vars).map(([k, v]) => (
                <div key={k} className="flex items-center gap-2 truncate">
                  <span className="text-emerald-400 shrink-0">{k}=</span>
                  <span className="text-[#9CA3AF] truncate">{v}</span>
                </div>
              ))}
          </div>
        </div>
      </div>

      {/* Console Log Stream */}
      <div className="flex-1 min-h-0 bg-[#111317] border border-[#232730] rounded-xl flex flex-col overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#20242E] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-mono text-[#D1D5DB]">
            <TerminalWindow size={15} className="text-emerald-400" />
            <span>LIVE ACTIVITY LOG ({filtered.length} lines)</span>
          </div>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter logs..."
            className="h-7 w-56 bg-[#0D0F13] border border-[#282D38] rounded px-2.5 text-xs font-mono text-[#E4E7EC] focus:outline-none focus:border-emerald-500/50"
          />
        </div>

        <div
          ref={tailRef}
          className="flex-1 overflow-y-auto p-4 font-mono text-[11.5px] leading-relaxed space-y-0.5 bg-[#08090B]"
        >
          {filtered.length === 0 ? (
            <div className="text-[#6B7280]">
              No runtime logs yet. Load an LLM or Image model to inspect child
              process telemetry.
            </div>
          ) : (
            filtered.map((line, i) => (
              <div
                key={i}
                className={
                  line.startsWith("[PARE]")
                    ? "text-emerald-400"
                    : line.toLowerCase().includes("error")
                    ? "text-red-400"
                    : "text-[#A3ACB9]"
                }
              >
                {line}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
