import {
  ChatCircleText,
  Cpu,
  HardDrive,
  ImageSquare,
  Package,
  TerminalWindow,
} from "@phosphor-icons/react";
import { usePareStore } from "../store/usePareStore";
import type { AppTab } from "../types/pare";

const NAV_ITEMS: { id: AppTab; label: string; short: string; icon: typeof ChatCircleText }[] = [
  { id: "chat", label: "Chat with AI", short: "Chat", icon: ChatCircleText },
  { id: "image", label: "Create Images", short: "Images", icon: ImageSquare },
  { id: "models", label: "Manage & Download Models", short: "Models", icon: Package },
  { id: "hardware", label: "Your Computer & Settings", short: "Device", icon: Cpu },
  { id: "logs", label: "Activity & Local Link", short: "Activity", icon: TerminalWindow },
];

export function NavRail() {
  const tab = usePareStore((s) => s.tab);
  const setTab = usePareStore((s) => s.setTab);
  const downloads = usePareStore((s) => s.downloads);
  const activeDownloads = Object.values(downloads).filter(
    (d) => d.status === "downloading"
  ).length;

  return (
    <aside className="w-[68px] shrink-0 bg-[#0D0F13] border-r border-[#232730] flex flex-col items-center py-3 justify-between select-none">
      <div className="flex flex-col items-center gap-2 w-full px-2">
        <div
          title="PARE — Pendrive AI Runtime Engine"
          className="w-10 h-10 rounded-lg bg-[#141820] border border-emerald-500/30 flex items-center justify-center mb-2 shadow-[0_0_20px_-6px_rgba(16,185,129,0.45)]"
        >
          <HardDrive size={20} weight="duotone" className="text-emerald-400" />
        </div>

        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              title={item.label}
              className={`relative w-full py-2.5 rounded-lg flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                active
                  ? "bg-emerald-500/12 text-emerald-400 border border-emerald-500/30"
                  : "text-[#8A94A6] hover:text-[#E4E7EC] hover:bg-[#161920] border border-transparent"
              }`}
            >
              <Icon size={19} weight={active ? "fill" : "regular"} />
              <span className="text-[10px] font-medium tracking-tight leading-none">
                {item.short}
              </span>
              {item.id === "models" && activeDownloads > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              )}
            </button>
          );
        })}
      </div>

      <div className="text-[10px] font-mono text-[#5B6475] tracking-wider">
        v1.0
      </div>
    </aside>
  );
}
