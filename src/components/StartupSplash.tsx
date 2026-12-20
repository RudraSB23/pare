import { useEffect, useState } from "react";
import pareLogo from "../assets/pare-logo.png";
import { usePareStore } from "../store/usePareStore";

export function StartupSplash() {
  const isolationDone = usePareStore((s) => s.bootstrapStatus.isolation);
  const [minElapsed, setMinElapsed] = useState(false);
  const [maxElapsed, setMaxElapsed] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [mounted, setMounted] = useState(true);

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const minMs = reduced ? 120 : 620;
    const maxMs = reduced ? 240 : 1000;

    const minTimer = setTimeout(() => setMinElapsed(true), minMs);
    const maxTimer = setTimeout(() => setMaxElapsed(true), maxMs);
    return () => {
      clearTimeout(minTimer);
      clearTimeout(maxTimer);
    };
  }, []);

  useEffect(() => {
    if ((minElapsed && isolationDone) || maxElapsed) {
      setExiting(true);
      const unmountTimer = setTimeout(() => setMounted(false), 220);
      return () => clearTimeout(unmountTimer);
    }
  }, [minElapsed, isolationDone, maxElapsed]);

  if (!mounted) return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[90] bg-[var(--bg-canvas)] flex flex-col items-center justify-center gap-4 select-none transition-opacity duration-200 ${
        exiting ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <div className="pare-splash-logo w-[52px] h-[52px] rounded-xl overflow-hidden border border-[var(--border-default)] bg-[var(--bg-card)]">
        <img
          src={pareLogo}
          alt=""
          className="w-full h-full object-cover"
          draggable={false}
        />
      </div>

      <div className="pare-splash-text text-center space-y-1">
        <div className="text-[22px] font-medium tracking-[-0.02em] leading-none text-[var(--text-primary)]">
          PARE
        </div>
        <div className="text-[11px] font-mono text-[var(--text-muted)]">
          Pendrive AI Runtime Engine
        </div>
      </div>

      <div className="w-[132px] h-[2px] rounded-full bg-[var(--bg-strong)] overflow-hidden mt-1">
        <div className="h-full w-full bg-[var(--accent)] pare-splash-bar" />
      </div>
    </div>
  );
}
