"use client";

import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Mirrors the stromvertrag status enum of the data model. */
export const VERTRAG_STATUS = ["nicht_erstellt", "wartet_auf_unterschrift", "unterschrieben"] as const;
export type VertragStatus = (typeof VERTRAG_STATUS)[number];

export const VERTRAG_STATUS_LABEL: Record<VertragStatus, string> = {
  nicht_erstellt: "Vertrag noch nicht erstellt",
  wartet_auf_unterschrift: "Wartet auf Unterschrift",
  unterschrieben: "Unterschrieben",
};

const DOT: Record<VertragStatus, string> = {
  nicht_erstellt: "bg-line-strong",
  wartet_auf_unterschrift: "bg-brand-secondary",
  unterschrieben: "bg-success",
};

interface StatusSelectProps {
  value: VertragStatus;
  onChange: (v: VertragStatus) => void;
  /** Accessible name, for example "Vertragsstatus Whg 1". */
  label?: string;
  disabled?: boolean;
  className?: string;
}

/** Compact select for a contract's status inside a table row. The dot only repeats what the text says. */
export function StatusSelect({ value, onChange, label = "Vertragsstatus", disabled, className }: StatusSelectProps) {
  return (
    <div className={cn("relative inline-flex w-full max-w-[260px]", className)}>
      <span aria-hidden className={cn("pointer-events-none absolute left-3 top-1/2 size-2 -translate-y-1/2 rounded-full", DOT[value])} />
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as VertragStatus)}
        className="glass-field w-full cursor-pointer appearance-none rounded-sm py-2 pl-7 pr-9 text-[14px] leading-5 text-ink disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        {VERTRAG_STATUS.map((s) => (
          <option key={s} value={s}>
            {VERTRAG_STATUS_LABEL[s]}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
    </div>
  );
}
