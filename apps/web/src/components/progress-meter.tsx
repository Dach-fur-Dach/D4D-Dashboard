import { cn } from "@/lib/utils";

/** Text plus bar, so progress never relies on color alone. */
export function ProgressMeter({ done, total, label, className }: { done: number; total: number; label: string; className?: string }) {
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <div className={cn("min-w-[120px]", className)}>
      <p className="text-[13px] font-semibold leading-[18px] tabular-nums">
        {done} von {total} <span className="font-normal text-ink-soft">{label}</span>
      </p>
      <div role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={label} className="mt-1 h-2 overflow-hidden rounded-full bg-white/80 shadow-[inset_0_0_0_1px_rgba(86,96,105,0.25)]">
        <div className="h-full rounded-full bg-gradient-to-r from-brand to-brand-secondary" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
