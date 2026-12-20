import { CaretDown, Check } from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState } from "react";

export interface SelectOption {
  value: string;
  label: string;
  meta?: string;
  tag?: string;
  disabled?: boolean;
}

interface SelectProps {
  id?: string;
  ariaLabel?: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  buttonClassName?: string;
  menuWidthClass?: string;
  align?: "left" | "right";
}

export function Select({
  id,
  ariaLabel,
  value,
  onChange,
  options,
  placeholder = "Select...",
  disabled = false,
  className = "",
  buttonClassName = "",
  menuWidthClass = "min-w-full",
  align = "left",
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const idx = Math.max(
      0,
      options.findIndex((o) => o.value === value && !o.disabled)
    );
    setHighlighted(idx);

    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, options, value]);

  const moveHighlight = (delta: number) => {
    if (options.length === 0) return;
    let next = highlighted;
    for (let i = 0; i < options.length; i++) {
      next = (next + delta + options.length) % options.length;
      if (!options[next].disabled) {
        setHighlighted(next);
        break;
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        moveHighlight(1);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        moveHighlight(-1);
      }
    } else if (e.key === "Enter" || e.key === " ") {
      if (open) {
        e.preventDefault();
        const opt = options[highlighted];
        if (opt && !opt.disabled) {
          onChange(opt.value);
          setOpen(false);
        }
      }
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={`w-full h-9 px-3 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] hover:border-[var(--border-strong)] disabled:bg-[var(--bg-panel)] disabled:text-[var(--text-disabled)] disabled:pointer-events-none text-[13px] text-[var(--text-primary)] flex items-center justify-between gap-2 cursor-pointer transition-colors duration-150 ${buttonClassName}`}
      >
        <span className="truncate text-left">
          {selected ? selected.label : placeholder}
        </span>
        <CaretDown
          size={13}
          className={`shrink-0 text-[var(--text-muted)] transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          className={`absolute z-50 mt-1.5 ${
            align === "right" ? "right-0" : "left-0"
          } ${menuWidthClass} max-h-72 overflow-y-auto rounded-lg bg-[var(--bg-card)] border border-[var(--border-strong)] p-1`}
        >
          {options.length === 0 ? (
            <div className="px-2.5 py-2 text-xs text-[var(--text-muted)]">
              No options available
            </div>
          ) : (
            options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === highlighted;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onMouseEnter={() => setHighlighted(idx)}
                  onClick={() => {
                    if (opt.disabled) return;
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full px-2.5 py-2 rounded-md text-left text-xs flex items-center justify-between gap-2.5 cursor-pointer disabled:text-[var(--text-disabled)] disabled:pointer-events-none transition-colors duration-100 ${
                    isSelected
                      ? "bg-[var(--bg-subtle)] text-[var(--text-primary)] font-medium"
                      : isHighlighted
                      ? "bg-[var(--bg-panel)] text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-2 flex-1">
                    <Check
                      size={12}
                      weight="bold"
                      className={`shrink-0 ${
                        isSelected
                          ? "text-[var(--accent)] opacity-100"
                          : "opacity-0"
                      }`}
                    />
                    <span className="truncate">{opt.label}</span>
                  </div>

                  {(opt.tag || opt.meta) && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {opt.tag && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--bg-strong)] text-[10.5px] font-medium text-[var(--text-secondary)]">
                          {opt.tag}
                        </span>
                      )}
                      {opt.meta && (
                        <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)]">
                          {opt.meta}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
