import {
  ChatCircleText,
  Cpu,
  GearSix,
  ImageSquare,
  Monitor,
  Moon,
  Package,
  Sun,
  TerminalWindow,
} from "@phosphor-icons/react";
import pareLogo from "../assets/pare-logo.png";
import { usePareStore } from "../store/usePareStore";
import type { AppTab } from "../types/pare";

const NAV_ITEMS: { id: AppTab; label: string; short: string; icon: typeof ChatCircleText }[] = [
  { id: "chat", label: "Chat with AI", short: "Chat", icon: ChatCircleText },
  { id: "image", label: "Create images", short: "Images", icon: ImageSquare },
  { id: "models", label: "Manage and download models", short: "Models", icon: Package },
  { id: "hardware", label: "Computer and hardware", short: "Device", icon: Cpu },
  { id: "logs", label: "Activity and local API", short: "Activity", icon: TerminalWindow },
  { id: "settings", label: "App settings and updates", short: "Settings", icon: GearSix },
];

export function NavRail() {
  const tab = usePareStore((s) => s.tab);
  const setTab = usePareStore((s) => s.setTab);
  const theme = usePareStore((s) => s.theme);
  const toggleTheme = usePareStore((s) => s.toggleTheme);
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
      className="w-16 shrink-0 bg-[var(--bg-rail)] border-r border-[var(--border-default)] flex flex-col items-center py-3 justify-between select-none"
    >
      <div className="flex flex-col items-center gap-1 w-full px-1.5">
        <div
          title="PARE: Pendrive AI Runtime Engine"
          className="w-9 h-9 rounded-lg overflow-hidden mb-2.5 border border-[var(--border-default)] bg-[var(--bg-card)]"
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
              className={`relative w-full py-2 rounded-lg flex flex-col items-center justify-center gap-1 transition-colors duration-150 cursor-pointer border ${
                active
                  ? "bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--border-default)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border-transparent"
              }`}
            >
              <Icon
                size={18}
                weight={active ? "fill" : "regular"}
                className={active ? "text-[var(--accent)]" : ""}
              />
              <span className="text-[10.5px] font-medium tracking-tight leading-none">
                {item.short}
              </span>
              {showDot && (
                <span
                  aria-label={
                    item.id === "settings"
                      ? "App update available"
                      : "Active model downloads"
                  }
                  className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[var(--accent)]"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col items-center gap-2 w-full px-1.5">
        <button
          onClick={toggleTheme}
          title={
            theme === "light"
              ? "Theme: Light (click for Dark)"
              : theme === "dark"
              ? "Theme: Dark (click for System)"
              : "Theme: System (click for Light)"
          }
          aria-label={
            theme === "light"
              ? "Theme: Light, switch to Dark"
              : theme === "dark"
              ? "Theme: Dark, switch to System"
              : "Theme: System, switch to Light"
          }
          className="w-9 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-transparent hover:border-[var(--border-default)] cursor-pointer transition-colors duration-150"
        >
          {theme === "light" ? (
            <Sun size={15} />
          ) : theme === "dark" ? (
            <Moon size={15} />
          ) : (
            <Monitor size={15} />
          )}
        </button>
        <div className="text-[10.5px] font-mono tabular-nums text-[var(--text-muted)]">
          v{appVersion}
        </div>
      </div>
    </aside>
  );
}
