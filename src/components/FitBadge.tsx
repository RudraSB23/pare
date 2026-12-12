import type { FitAssessment } from "../types/pare";

interface Props {
  fit: FitAssessment;
  compact?: boolean;
}

export function FitBadge({ fit, compact = false }: Props) {
  const styles: Record<FitAssessment["tier"], string> = {
    full_gpu: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    hybrid: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    cpu_only: "bg-sky-500/15 text-sky-400 border-sky-500/30",
    wont_fit: "bg-red-500/15 text-red-400 border-red-500/30",
  };

  const label: Record<FitAssessment["tier"], string> = {
    full_gpu: compact ? "FAST (GPU)" : `FAST · FULL GPU (${fit.recommended_ngl}/${fit.total_layers}L)`,
    hybrid: compact
      ? `BALANCED (${fit.recommended_ngl}/${fit.total_layers}L)`
      : `BALANCED · GPU + RAM (${fit.recommended_ngl}/${fit.total_layers}L)`,
    cpu_only: "STANDARD (CPU)",
    wont_fit: "TOO LARGE",
  };

  return (
    <span
      title={fit.reason}
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-medium border ${styles[fit.tier]}`}
    >
      {label[fit.tier]}
    </span>
  );
}
