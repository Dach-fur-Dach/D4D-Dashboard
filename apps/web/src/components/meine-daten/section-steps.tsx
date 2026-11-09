import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Circle, Minus } from "lucide-react";
import { SECTION_KEYS, SECTION_LABEL, sectionState, type KundeProjekt, type Projekt, type SectionKey } from "@d4d/shared";
import { buttonVariants } from "@/components/ui/button";
import { sectionHref } from "@/lib/sections";
import { cn } from "@/lib/utils";

/** Step bar for the sections of "Meine Daten": every section is its own page. */
export function SectionSteps({ projekt, current }: { projekt: Projekt | KundeProjekt; current: SectionKey }) {
  return (
    <nav aria-label="Abschnitte" className="mb-5">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {SECTION_KEYS.map((k, i) => {
          const state = sectionState(projekt, k);
          return (
            <li key={k}>
              <Link
                href={sectionHref(k)}
                aria-current={k === current ? "step" : undefined}
                className={cn(
                  "flex h-full items-center gap-2.5 rounded-md px-3 py-2.5 text-[13px] font-semibold leading-[18px] transition-colors",
                  k === current ? "bg-white/90 shadow-soft" : "bg-white/40 hover:bg-white/70",
                )}
              >
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full text-[12px]",
                    state === "complete" ? "bg-brand text-on-brand" : "bg-white/80 text-ink-soft shadow-[inset_0_0_0_1px_rgba(86,96,105,0.4)]",
                  )}
                  aria-hidden
                >
                  {state === "complete" ? <Check className="size-3.5" /> : state === "optional" ? <Minus className="size-3.5" /> : <Circle className="size-3" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-[11px] font-medium text-ink-soft">Schritt {i + 1}</span>
                  {SECTION_LABEL[k]}
                  <span className="sr-only"> ({state === "complete" ? "vollständig" : state === "optional" ? "optional" : "offen"})</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function SectionPager({ current }: { current: SectionKey }) {
  const i = SECTION_KEYS.indexOf(current);
  const prev = SECTION_KEYS[i - 1];
  const next = SECTION_KEYS[i + 1];
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      {prev ? (
        <Link href={sectionHref(prev)} className={buttonVariants({ variant: "glass", size: "sm" })}>
          <ArrowLeft className="size-4" aria-hidden /> {SECTION_LABEL[prev]}
        </Link>
      ) : (
        <span />
      )}
      {next ? (
        <Link href={sectionHref(next)} className={buttonVariants({ size: "sm" })}>
          Weiter: {SECTION_LABEL[next]} <ArrowRight className="size-4" aria-hidden />
        </Link>
      ) : (
        <Link href="/uebersicht" className={buttonVariants({ size: "sm" })}>
          Zum Dashboard <ArrowRight className="size-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}
