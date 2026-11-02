"use client";

import { useEffect, useState } from "react";
import { Check, Circle, Minus } from "lucide-react";
import {
  SECTION_KEYS,
  SECTION_LABEL,
  mieterSectionSchema,
  sectionData,
  sectionSchemaFor,
  type KundeProjekt,
  type Projekt,
  type SectionKey,
} from "@d4d/shared";
import { cn } from "@/lib/utils";

type State = "complete" | "incomplete" | "optional";

/** Completeness is judged on the last saved data, not on unsaved edits. */
export function sectionState(p: Projekt | KundeProjekt, key: SectionKey): State {
  if (key === "weitereZaehler" || key === "bemerkung") return "optional";
  if (key === "mieter" && p.mieter.length === 0) return "incomplete";
  const schema = key === "mieter" ? mieterSectionSchema : sectionSchemaFor("kunde", key);
  return schema.safeParse(sectionData(p, key)).success ? "complete" : "incomplete";
}

export function SectionNav({ projekt }: { projekt: Projekt | KundeProjekt }) {
  const [active, setActive] = useState<SectionKey>("basisdaten");

  useEffect(() => {
    const els = SECTION_KEYS.map((k) => document.getElementById(`section-${k}`)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(visible.target.id.replace("section-", "") as SectionKey);
      },
      { rootMargin: "-10% 0px -70% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <nav aria-label="Abschnitte" className="glass-inner rounded-lg p-4">
      <p className="px-2 pb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-soft">Abschnitte</p>
      <ol className="relative flex flex-col gap-0.5">
        {SECTION_KEYS.map((k) => {
          const st = sectionState(projekt, k);
          return (
            <li key={k}>
              <a
                href={`#section-${k}`}
                aria-current={active === k ? "location" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md px-2 py-2 text-[14px] leading-5 transition-colors",
                  active === k ? "bg-white/90 font-semibold shadow-soft" : "hover:bg-white/55",
                )}
              >
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full",
                    st === "complete" ? "bg-brand text-on-brand" : "bg-white/80 text-ink-soft shadow-[inset_0_0_0_1px_rgba(86,96,105,0.4)]",
                  )}
                  aria-hidden
                >
                  {st === "complete" ? <Check className="size-3.5" /> : st === "optional" ? <Minus className="size-3.5" /> : <Circle className="size-3" />}
                </span>
                <span className="flex-1">{SECTION_LABEL[k]}</span>
                <span className="text-[12px] text-ink-soft">{st === "complete" ? "Vollständig" : st === "optional" ? "Optional" : "Offen"}</span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
