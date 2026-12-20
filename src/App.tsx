import { useEffect } from "react";
import { ImageLightboxModal } from "./components/ImageLightboxModal";
import { NavRail } from "./components/NavRail";
import { SafeEjectModal } from "./components/SafeEjectModal";
import { SetupWizardModal } from "./components/SetupWizardModal";
import { StartupSplash } from "./components/StartupSplash";
import { StatusBar } from "./components/StatusBar";
import { TopBar } from "./components/TopBar";
import { UpdateModal } from "./components/UpdateModal";
import { resolveAppliedTheme, usePareStore } from "./store/usePareStore";
import { ChatView } from "./views/ChatView";
import { HardwareLabView } from "./views/HardwareLabView";
import { ImageStudioView } from "./views/ImageStudioView";
import { LogsView } from "./views/LogsView";
import { ModelsView } from "./views/ModelsView";
import { SettingsView } from "./views/SettingsView";

export function App() {
  const tab = usePareStore((s) => s.tab);
  const theme = usePareStore((s) => s.theme);
  const bootstrap = usePareStore((s) => s.bootstrap);
  const refreshTelemetry = usePareStore((s) => s.refreshTelemetry);

  useEffect(() => {
    document.documentElement.dataset.theme = resolveAppliedTheme(theme);
    if (theme !== "system" || typeof window === "undefined") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      document.documentElement.dataset.theme = media.matches ? "dark" : "light";
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme]);

  useEffect(() => {
    bootstrap();
    const timer = setInterval(() => {
      refreshTelemetry();
    }, 4000);
    return () => clearInterval(timer);
  }, [bootstrap, refreshTelemetry]);

  return (
    <div className="h-[100dvh] w-screen flex overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] pare-app-reveal">
      <NavRail />

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <TopBar />

        <main key={tab} className="flex-1 min-h-0 overflow-hidden pare-view-enter">
          {tab === "chat" && <ChatView />}
          {tab === "image" && <ImageStudioView />}
          {tab === "models" && <ModelsView />}
          {tab === "hardware" && <HardwareLabView />}
          {tab === "logs" && <LogsView />}
          {tab === "settings" && <SettingsView />}
        </main>

        <StatusBar />
      </div>

      <SafeEjectModal />
      <SetupWizardModal />
      <UpdateModal />
      <ImageLightboxModal />
      <StartupSplash />
    </div>
  );
}

export default App;
