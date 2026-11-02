import { cn } from "@/lib/utils";

/**
 * Placeholder wordmark. The official logo file (Logo DfD.svg) was not part of the design system;
 * drop it into /public and swap this component rather than redrawing the mark.
 */
export function Logo({ className, suffix = "Portal" }: { className?: string; suffix?: string | null }) {
  return (
    <span className={cn("inline-flex items-baseline gap-2 text-[20px] font-bold leading-none tracking-tight", className)}>
      Dach für Dach
      {suffix && <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-soft">{suffix}</span>}
    </span>
  );
}
