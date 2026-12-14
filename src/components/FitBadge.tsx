import type { FitAssessment } from "../types/pare";

interface Props {
  fit: FitAssessment;
  compact?: boolean;
}

export function FitBadge({ fit, compact = false }: Props) {
  const styles: Record<FitAssessment["tier"], string> = {
    full_gpu:
      "bg-[var(--spruce-soft)] text-[var(--spruce-text)] border-[var(--spruce-border)]",
    hybrid:
      "bg-[var(--ochre-soft)] text-[var(--ochre-text)] border-[var(--ochre-border)]",
    cpu_only:
      "bg-[var(--sky-soft)] text-[var(--sky-text)] border-[var(--sky-border)]",
    wont_fit:
      "bg-[var(--danger-soft)] text-[var(--danger-text)] border-[var(--danger-border)]",
  };

  const label: Record<FitAssessment["tier"], string> = {
    full_gpu: compact
      ? "Fast · GPU"
      : `Fast · Full GPU (${fit.recommended_ngl}/${fit.total_layers}L)`,
    hybrid: compact
      ? `Balanced (${fit.recommended_ngl}/${fit.total_layers}L)`
      : `Balanced · GPU + RAM (${fit.recommended_ngl}/${fit.total_layers}L)`,
    cpu_only: "Standard · CPU",
    wont_fit: "Too large",
  };

  return (
    <span
      title={fit.reason}
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium tabular-nums border shrink-0 ${styles[fit.tier]}`}
    >
      {label[fit.tier]}
    </span>
  );
}
