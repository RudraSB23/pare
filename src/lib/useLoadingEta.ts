import { useEffect, useState } from "react";
import { formatEta } from "./format";
import { usePareStore } from "../store/usePareStore";

export function useLoadingEta() {
  const runtime = usePareStore((s) => s.runtime);
  const runtimeLoading = usePareStore((s) => s.runtimeLoading);
  const startedAt = usePareStore((s) => s.loadingStartedAt);
  const estimatedSecs = usePareStore((s) => s.loadingEstimatedSecs);
  const loadingModelName = usePareStore((s) => s.loadingModelName);
  const loadingReadMbps = usePareStore((s) => s.loadingReadMbps);

  const isLoading = runtimeLoading || (runtime.running && !runtime.ready);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isLoading) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [isLoading, startedAt]);

  if (!isLoading || !startedAt || !estimatedSecs) {
    return {
      isLoading,
      modelName: loadingModelName ?? runtime.model_name,
      readMbps: loadingReadMbps,
      elapsedSecs: 0,
      remainingSecs: null as number | null,
      progressPct: null as number | null,
      etaLabel: null as string | null,
    };
  }

  const elapsedSecs = Math.max(0, (now - startedAt) / 1000);
  const remainingSecs = Math.max(0, Math.ceil(estimatedSecs - elapsedSecs));
  const progressPct = Math.min(94, Math.max(4, Math.round((elapsedSecs / estimatedSecs) * 92)));
  const etaLabel = remainingSecs > 0 ? `ETA ~${formatEta(remainingSecs)}` : "Finalizing...";

  return {
    isLoading,
    modelName: loadingModelName ?? runtime.model_name,
    readMbps: loadingReadMbps,
    elapsedSecs: Math.floor(elapsedSecs),
    remainingSecs,
    progressPct,
    etaLabel,
  };
}
