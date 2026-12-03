import { cn } from "@/lib/utils";

/** Text plus bar, so progress never relies on color alone. One solid brand colour, no gradient. */
export function ProgressMeter({ done, total, label, className }: { done: number; total: number; label: string; className?: string }) {
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <div className={cn("min-w-[120px]", className)}>
      <p className="text-[13px] font-medium leading-[18px] tabular-nums">
        {done} von {total} <span className="font-normal text-ink-muted">{label}</span>
      </p>
      <div role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={label} className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-brand" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
