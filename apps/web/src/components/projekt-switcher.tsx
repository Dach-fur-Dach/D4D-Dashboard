"use client";

import { useId } from "react";
import { Building2, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useActiveProjekt } from "@/components/active-projekt";

const percent = (done: number, total: number) => Math.round((done / total) * 100);

/** Only shown for landlords with more than one building. */
export function ProjektSwitcher({ className }: { className?: string }) {
  const id = useId();
  const { projekte, activeId, select } = useActiveProjekt();
  if (projekte.length < 2) return null;
  return (
    <div className={className}>
      <label htmlFor={id} className="px-3 pb-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-soft">
        Ihr Objekt
      </label>
      <div className="relative">
        <Building2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" aria-hidden />
        <select
          id={id}
          value={activeId}
          onChange={(e) => select(e.target.value)}
          className={cn("glass-field w-full appearance-none truncate rounded-md py-2 pl-9 pr-9 text-[14px] font-medium leading-5 text-ink")}
        >
          {projekte.map((p) => (
            <option key={p.id} value={p.id}>
              {p.objekt} ({percent(p.progress.complete, p.progress.required)} %)
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" aria-hidden />
      </div>
    </div>
  );
}
