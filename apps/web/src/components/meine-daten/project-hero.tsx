import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { VERTRAGSSTATUS, VERTRAGSSTATUS_LABEL, type KundeProjekt, type Projekt } from "@d4d/shared";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ProjectHero({ projekt, cta = true }: { projekt: Projekt | KundeProjekt; cta?: boolean }) {
  const o = projekt.basisdaten.objektadresse;
  const idx = projekt.vertragsstatus ? VERTRAGSSTATUS.indexOf(projekt.vertragsstatus) : -1;
  const address = [`${o.strasse} ${o.hausnummer}`.trim(), `${o.plz} ${o.ort}`.trim()].filter(Boolean).join(", ");

  return (
    <section aria-label="Projektstatus" className="glass-brand relative overflow-hidden rounded-lg p-6 sm:p-8">
      <div
        className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full opacity-90 blur-2xl"
        style={{ background: "radial-gradient(circle at 40% 40%, #fff3cf, #fcd78b 50%, transparent 72%)" }}
        aria-hidden
      />
      <div className="relative">
        <StatusBadge status={projekt.vertragsstatus} />
        <h2 className="mt-4 max-w-2xl text-[30px] font-bold leading-[38px] tracking-tight sm:text-[38px] sm:leading-[46px]">
          Ihr Weg zum Mieterstrom
        </h2>
        <p className="mt-1 text-[15px] leading-6 text-ink-soft">{address || "Objektadresse noch nicht erfasst"}</p>

        <ol className="mt-6 grid grid-cols-6 gap-1.5" aria-label="Fortschritt in sechs Schritten">
          {VERTRAGSSTATUS.map((s, i) => (
            <li key={s} className="min-w-0">
              <div
                className={cn(
                  "h-2 rounded-full",
                  i < idx ? "bg-brand" : i === idx ? "bg-brand-secondary shadow-[0_0_0_3px_rgba(252,215,139,0.45)]" : "bg-white/70",
                )}
              />
              <p className={cn("mt-2 hidden truncate text-[12px] leading-[18px] sm:block", i === idx ? "font-semibold text-ink" : "text-ink-soft")}>
                {i + 1}. {VERTRAGSSTATUS_LABEL[s]}
                <span className="sr-only">{i < idx ? " (abgeschlossen)" : i === idx ? " (aktueller Schritt)" : " (folgt)"}</span>
              </p>
            </li>
          ))}
        </ol>

        {cta && (
          <Link href="/uebersicht" className={cn(buttonVariants({ variant: "primary" }), "mt-6")}>
            Nächste Schritte ansehen <ArrowRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
    </section>
  );
}
