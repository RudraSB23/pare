import type { FitAssessment } from "../types/pare";

interface Props {
  fit: FitAssessment;
  compact?: boolean;
}

export function FitBadge({ fit, compact = false }: Props) {
  const styles: Record<FitAssessment["tier"], { wrap: string; dot: string }> = {
    full_gpu: {
      wrap: "bg-[var(--status-ok-soft)] text-[var(--status-ok-text)]",
      dot: "bg-[var(--status-ok)]",
    },
    hybrid: {
      wrap: "bg-[var(--status-warn-soft)] text-[var(--status-warn-text)]",
      dot: "bg-[var(--status-warn)]",
    },
    cpu_only: {
      wrap: "bg-[var(--bg-subtle)] text-[var(--text-secondary)]",
      dot: "bg-[var(--text-muted)]",
    },
    wont_fit: {
      wrap: "bg-[var(--status-err-soft)] text-[var(--status-err-text)]",
      dot: "bg-[var(--status-err)]",
    },
  };

  const label: Record<FitAssessment["tier"], string> = {
    full_gpu: compact
      ? `Full GPU ${fit.recommended_ngl}/${fit.total_layers}L`
      : `Full GPU (${fit.recommended_ngl}/${fit.total_layers}L)`,
    hybrid: compact
      ? `Hybrid ${fit.recommended_ngl}/${fit.total_layers}L`
      : `Hybrid GPU+RAM (${fit.recommended_ngl}/${fit.total_layers}L)`,
    cpu_only: "CPU only",
    wont_fit: "Too large",
  };

  const tone = styles[fit.tier];

  return (
    <span
      title={fit.reason}
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums shrink-0 ${tone.wrap}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${tone.dot}`} />
      {label[fit.tier]}
    </span>
  );
}
