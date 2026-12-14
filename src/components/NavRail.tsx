import {
  ChatCircleText,
  Cpu,
  GearSix,
  ImageSquare,
  Package,
  TerminalWindow,
} from "@phosphor-icons/react";
import pareLogo from "../assets/pare-logo.png";
import { usePareStore } from "../store/usePareStore";
import type { AppTab } from "../types/pare";

const NAV_ITEMS: { id: AppTab; label: string; short: string; icon: typeof ChatCircleText }[] = [
  { id: "chat", label: "Chat with AI", short: "Chat", icon: ChatCircleText },
  { id: "image", label: "Create images", short: "Images", icon: ImageSquare },
  { id: "models", label: "Manage & download models", short: "Models", icon: Package },
  { id: "hardware", label: "Your computer & hardware", short: "Device", icon: Cpu },
  { id: "logs", label: "Activity & local link", short: "Activity", icon: TerminalWindow },
  { id: "settings", label: "App settings & updates", short: "Settings", icon: GearSix },
];

export function NavRail() {
  const tab = usePareStore((s) => s.tab);
  const setTab = usePareStore((s) => s.setTab);
  const downloads = usePareStore((s) => s.downloads);
  const appVersion = usePareStore((s) => s.appVersion);
  const updateInfo = usePareStore((s) => s.updateInfo);
  const appSettings = usePareStore((s) => s.appSettings);

  const activeDownloads = Object.values(downloads).filter(
    (d) => d.status === "downloading"
  ).length;
  const hasVisibleUpdate = Boolean(
    updateInfo?.update_available &&
      appSettings.skipped_version !== updateInfo.latest_version
  );

  return (
    <aside
      aria-label="Primary Navigation"
      className="w-[74px] shrink-0 bg-[var(--bg-rail)] border-r border-[var(--border-subtle)] flex flex-col items-center py-3.5 justify-between select-none"
    >
      <div className="flex flex-col items-center gap-1.5 w-full px-2">
        <div
          title="PARE — Pendrive AI Runtime Engine"
          className="w-10 h-10 rounded-xl overflow-hidden mb-2 shadow-[0_6px_16px_-8px_rgba(0,0,0,0.65)]"
        >
          <img
            src={pareLogo}
            alt="PARE logo"
            className="w-full h-full object-cover"
            draggable={false}
          />
        </div>

        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          const showDot =
            (item.id === "models" && activeDownloads > 0) ||
            (item.id === "settings" && hasVisibleUpdate);
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              title={item.label}
              aria-current={active ? "page" : undefined}
              className={`relative w-full py-2.5 rounded-xl flex flex-col items-center justify-center gap-1.5 transition-all duration-150 cursor-pointer border ${
                active
                  ? "bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--accent-border)] shadow-[0_6px_14px_-8px_rgba(0,0,0,0.6)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel)] border-transparent"
              }`}
            >
              <Icon
                size={19}
                weight={active ? "fill" : "regular"}
                className={active ? "text-[var(--accent)]" : ""}
              />
              <span className="text-[11px] font-medium tracking-tight leading-none">
                {item.short}
              </span>
              {showDot && (
                <span
                  aria-label={
                    item.id === "settings"
                      ? "App update available"
                      : "Active model downloads"
                  }
                  className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
        v{appVersion}
      </div>
    </aside>
  );
}
