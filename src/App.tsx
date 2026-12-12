import { useEffect } from "react";
import { NavRail } from "./components/NavRail";
import { SafeEjectModal } from "./components/SafeEjectModal";
import { SetupWizardModal } from "./components/SetupWizardModal";
import { StatusBar } from "./components/StatusBar";
import { TopBar } from "./components/TopBar";
import { usePareStore } from "./store/usePareStore";
import { ChatView } from "./views/ChatView";
import { HardwareLabView } from "./views/HardwareLabView";
import { ImageStudioView } from "./views/ImageStudioView";
import { LogsView } from "./views/LogsView";
import { ModelsView } from "./views/ModelsView";

export function App() {
  const tab = usePareStore((s) => s.tab);
  const bootstrap = usePareStore((s) => s.bootstrap);
  const refreshTelemetry = usePareStore((s) => s.refreshTelemetry);

  useEffect(() => {
    bootstrap();
    const timer = setInterval(() => {
      refreshTelemetry();
    }, 4000);
    return () => clearInterval(timer);
  }, [bootstrap, refreshTelemetry]);

  return (
    <div className="h-[100dvh] w-screen flex overflow-hidden bg-[#0A0B0D] text-[#E4E7EC]">
      <NavRail />

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <TopBar />

        <main className="flex-1 min-h-0 overflow-hidden">
          {tab === "chat" && <ChatView />}
          {tab === "image" && <ImageStudioView />}
          {tab === "models" && <ModelsView />}
          {tab === "hardware" && <HardwareLabView />}
          {tab === "logs" && <LogsView />}
        </main>

        <StatusBar />
      </div>

      <SafeEjectModal />
      <SetupWizardModal />
    </div>
  );
}

export default App;
