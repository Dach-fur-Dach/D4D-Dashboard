"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, FileCheck2, Upload } from "lucide-react";
import { projektProgress, type KundeProjekt } from "@d4d/shared";
import { cn, formatDate, formatDateTime, formatDecimal } from "@/lib/utils";
import { useActiveProjekt } from "@/components/active-projekt";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ProgressMeter } from "@/components/progress-meter";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";
import { AbschlaegeListe } from "@/components/vertraege/abschlaege-liste";
import { useVertragsdaten } from "@/components/vertraege/use-vertragsdaten";
import type { Vertragsdaten } from "@/components/vertraege/vertragsdaten";
import { WohneinheitenListe } from "@/components/vertraege/wohneinheiten-liste";
import { ProjektPage } from "./projekt-page";

const panel = "glass-inner rounded-lg";
/** One white surface with rows and dividers inside, no boxes in boxes. Frameless on phones. */
const flat = "bg-surface sm:rounded-xl sm:p-7 sm:shadow-[inset_0_0_0_1px_var(--line)] xl:p-9";
const th = "px-5 py-3 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-soft";
const td = "px-5 py-3.5 text-[14px] leading-5";

function Stat({ label, value, href, children }: { label: string; value?: React.ReactNode; href?: string; children?: React.ReactNode }) {
  const body = (
    <>
      <p className="text-[13px] font-semibold leading-[18px] text-ink-soft">{label}</p>
      {value !== undefined && <p className="mt-1 text-[27px] font-bold leading-10 tabular-nums">{value}</p>}
      {children}
    </>
  );
  const cls = cn(panel, "block p-5", href && "transition-colors hover:bg-white/90");
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function EditLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1.5 text-[14px] font-semibold hover:underline">
      {children} <ArrowRight className="size-4" aria-hidden />
    </Link>
  );
}

const meterNumber = (nummerNeu: string, nummerAlt: string) => nummerNeu || nummerAlt || "";
const zaehlerCount = (p: KundeProjekt) => p.mieter.filter((m) => meterNumber(m.zaehler.nummerNeu, m.zaehler.nummerAlt)).length + p.weitereZaehler.length;

/* ---------------- Dashboard stats (shown on the merged Dashboard page) ---------------- */

export function OverviewStats({ projekt }: { projekt: KundeProjekt }) {
  const progress = projektProgress(projekt);
  const unlocked = projekt.portalFreigeschaltet;
  return (
    <div className="grid gap-5 sm:grid-cols-3">
      <Stat label="Wohneinheiten" value={projekt.mieter.length} href={unlocked ? "/wohneinheiten" : undefined} />
      <Stat label="Zähler" value={zaehlerCount(projekt)} href={unlocked ? "/zaehler" : undefined} />
      <Stat label="Angaben" href="/meine-daten/basisdaten">
        <ProgressMeter className="mt-3" done={progress.complete} total={progress.required} label="Bereiche" />
      </Stat>
    </div>
  );
}

/* ---------------- Immobilien ---------------- */

export function ImmobilienView() {
  const router = useRouter();
  const { projekte, activeId, select } = useActiveProjekt();
  return (
    <>
      <PageHeader title="Immobilien" subtitle="Alle Ihre Objekte mit Stand und Fortschritt." />
      <ul className="grid gap-5 md:grid-cols-2">
        {projekte.map((p) => (
          <li key={p.id} className={cn(panel, "flex flex-col gap-4 p-5", p.id === activeId && "ring-2 ring-brand")}>
            <div>
              <h2 className="text-[18px] font-bold leading-6">{p.objekt}</h2>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <StatusBadge status={p.vertragsstatus} />
                {p.id === activeId && <Badge tone="muted">Ausgewählt</Badge>}
              </div>
            </div>
            <ProgressMeter done={p.progress.complete} total={p.progress.required} label="Bereiche vollständig" />
            <button
              type="button"
              onClick={() => {
                select(p.id);
                router.push("/uebersicht");
              }}
              className={cn(buttonVariants({ variant: "glass", size: "sm" }), "mt-auto self-start")}
            >
              Öffnen <ArrowRight className="size-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/* ---------------- Wohneinheiten ---------------- */

/** Loads the contract data of the Projekt and hands it to `children` once it is there. */
function MitVertragsdaten({ projektId, children }: { projektId: string; children: (daten: Vertragsdaten, reload: () => void) => React.ReactNode }) {
  const { data, error, loading, reload } = useVertragsdaten(projektId);
  if (data) return <>{children(data, reload)}</>;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  return loading ? <LoadingBlocks rows={2} /> : null;
}

export function WohneinheitenView() {
  return (
    <ProjektPage title="Wohneinheiten">
      {(p) => (
        <section className={flat} aria-label="Zähler, Mieter und Verträge">
          <p className="mb-6 max-w-[80ch] text-[15px] leading-6 text-ink-muted">
            Pro Zähler sehen Sie den aktuellen Mieter und Vertrag. In der Zeile finden Sie den Verlauf, bearbeiten den Vertrag oder erfassen einen
            Mieterwechsel.
          </p>
          <MitVertragsdaten projektId={p.id}>{(daten, reload) => <WohneinheitenListe projektId={p.id} daten={daten} onGeaendert={reload} />}</MitVertragsdaten>
        </section>
      )}
    </ProjektPage>
  );
}

/* ---------------- Zähler ---------------- */

interface ZaehlerRow {
  key: string;
  zuordnung: string;
  art: string;
  nummer: string;
  einbau: string;
}

function zaehlerRows(p: KundeProjekt): ZaehlerRow[] {
  const proWohnung = p.mieter.map((m) => ({
    key: m.id,
    zuordnung: m.wohnung,
    art: m.zaehler.zaehlertyp,
    nummer: meterNumber(m.zaehler.nummerNeu, m.zaehler.nummerAlt),
    einbau: m.zaehler.einbaudatum,
  }));
  const weitere = p.weitereZaehler.map((z) => ({ key: z.id, zuordnung: "Gebäude", art: z.art, nummer: z.nummer, einbau: z.einbaudatum }));
  return [...proWohnung, ...weitere];
}

export function ZaehlerView() {
  return (
    <ProjektPage title="Zähler">
      {(p) => {
        const rows = zaehlerRows(p);
        return (
          <div className="space-y-4">
            <div className={cn(panel, "overflow-x-auto")}>
              {rows.length === 0 ? (
                <p className="px-6 py-12 text-center text-[15px] text-ink-soft">Noch keine Zähler erfasst.</p>
              ) : (
                <table className="w-full text-left">
                  <thead className="bg-white/50">
                    <tr>
                      <th scope="col" className={th}>Zuordnung</th>
                      <th scope="col" className={th}>Art</th>
                      <th scope="col" className={th}>Nummer</th>
                      <th scope="col" className={th}>Einbau</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/70">
                    {rows.map((r) => (
                      <tr key={r.key}>
                        <td className={cn(td, "font-semibold")}>{r.zuordnung}</td>
                        <td className={td}>{r.art || "–"}</td>
                        <td className={cn(td, "tabular-nums")}>{r.nummer || "–"}</td>
                        <td className={td}>{r.einbau ? formatDate(r.einbau) : "Offen"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <EditLink href="/meine-daten/mieter">Zähler der Wohnungen bearbeiten</EditLink>
              <EditLink href="/meine-daten/weitere-zaehler">Weitere Zähler bearbeiten</EditLink>
            </div>
          </div>
        );
      }}
    </ProjektPage>
  );
}

/* ---------------- Abrechnung ---------------- */

export function AbrechnungView() {
  return (
    <ProjektPage title="Abrechnung">
      {(p) => (
        <div className={cn(flat, "space-y-10")}>
          <section aria-labelledby="vertraege-h">
            <h2 id="vertraege-h" className="text-[20px] font-medium leading-7 tracking-[-0.01em]">
              Preise und Abschläge je Vertrag
            </h2>
            <p className="mb-6 mt-1 max-w-[80ch] text-[15px] leading-6 text-ink-muted">
              Jeder Zähler wird über seinen eigenen Vertrag abgerechnet, auch Allgemeinstrom und Wärmepumpe. Öffnen Sie eine Zeile, um Preise und Abschlag
              des Vertrags zu bearbeiten.
            </p>
            <MitVertragsdaten projektId={p.id}>{(daten, reload) => <AbschlaegeListe projektId={p.id} daten={daten} onGeaendert={reload} />}</MitVertragsdaten>
          </section>
          <section className="flex items-start gap-4 border-t border-line pt-8" aria-labelledby="abr-h">
            <FileCheck2 className="mt-0.5 size-6 shrink-0" aria-hidden />
            <div>
              <h2 id="abr-h" className="text-[18px] font-medium leading-6">Jahresabrechnung</h2>
              <p className="mt-1 text-[15px] leading-6 text-ink-muted">
                Die Jahresabrechnung erhalten Sie zu Beginn des folgenden Jahres, eine je Vertrag. Sie erscheint dann hier.
              </p>
            </div>
          </section>
        </div>
      )}
    </ProjektPage>
  );
}

/* ---------------- Reststrom ---------------- */

export function ReststromView() {
  return (
    <ProjektPage title="Reststrom">
      {(p) => {
        const tarif = p.steuer.reststromtarif;
        return (
          <div className="space-y-6">
            <div className="grid gap-5 sm:grid-cols-2">
              <Stat label="Arbeitspreis Reststrom" value={p.preise.arbeitspreisReststrom === null ? "–" : `${formatDecimal(p.preise.arbeitspreisReststrom)} ct/kWh`} />
              <Stat label="Arbeitspreis PV-Strom" value={p.preise.arbeitspreisPv === null ? "–" : `${formatDecimal(p.preise.arbeitspreisPv)} ct/kWh`} />
            </div>
            <section className={cn(panel, "flex items-start gap-4 p-6")} aria-labelledby="tarif-h">
              <Upload className="mt-0.5 size-6 shrink-0" aria-hidden />
              <div>
                <h2 id="tarif-h" className="text-[18px] font-bold leading-6">Reststromtarif</h2>
                <p className="mt-1 text-[15px] leading-6 text-ink-soft">
                  {tarif ? `${tarif.name}, hochgeladen am ${formatDateTime(tarif.uploadedAt)}` : "Noch kein Tarif hinterlegt."}
                </p>
              </div>
            </section>
            <EditLink href="/meine-daten/steuer">Reststromtarif verwalten</EditLink>
          </div>
        );
      }}
    </ProjektPage>
  );
}
