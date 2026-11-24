"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, FileCheck2, Upload } from "lucide-react";
import { isPortalUnlocked, projektProgress, type KundeProjekt } from "@d4d/shared";
import { cn, formatDate, formatDateTime, formatDecimal } from "@/lib/utils";
import { useActiveProjekt } from "@/components/active-projekt";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ProgressMeter } from "@/components/progress-meter";
import { StatusBadge } from "@/components/status-badge";
import { PageHeader } from "@/components/page-state";
import { ProjektPage } from "./projekt-page";

const panel = "glass-inner rounded-lg";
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
  const unlocked = isPortalUnlocked(projekt.vertragsstatus);
  return (
    <div className="grid gap-5 sm:grid-cols-3">
      <Stat label="Wohneinheiten" value={projekt.mieter.length} href={unlocked ? "/wohneinheiten" : undefined} />
      <Stat label="Zähler" value={zaehlerCount(projekt)} href={unlocked ? "/zaehler" : undefined} />
      {progress.open.length === 0 ? (
        <Stat label="Ihre Angaben" href="/meine-daten/basisdaten">
          <p className="mt-1 flex items-center gap-2 text-[20px] font-bold leading-10">
            <Check className="size-6 text-success" aria-hidden /> Vollständig
          </p>
        </Stat>
      ) : (
        <Stat label="Ihre Angaben" href="/meine-daten/basisdaten">
          <ProgressMeter className="mt-3" done={progress.complete} total={progress.required} label="Bereiche" />
        </Stat>
      )}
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

export function WohneinheitenView() {
  return (
    <ProjektPage title="Wohneinheiten">
      {(p) => (
        <div className="space-y-4">
          <div className={cn(panel, "overflow-x-auto")}>
            {p.mieter.length === 0 ? (
              <p className="px-6 py-12 text-center text-[15px] text-ink-soft">Noch keine Wohneinheiten erfasst.</p>
            ) : (
              <table className="w-full text-left">
                <thead className="bg-white/50">
                  <tr>
                    <th scope="col" className={th}>Wohnung</th>
                    <th scope="col" className={th}>Mieter</th>
                    <th scope="col" className={th}>Zählernummer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/70">
                  {p.mieter.map((m) => {
                    const nummer = meterNumber(m.zaehler.nummerNeu, m.zaehler.nummerAlt);
                    return (
                      <tr key={m.id}>
                        <td className={cn(td, "font-semibold")}>{m.wohnung}</td>
                        <td className={td}>{`${m.vorname} ${m.name}`}</td>
                        <td className={cn(td, "tabular-nums")}>{nummer || <Badge tone="muted">Fehlt noch</Badge>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <EditLink href="/meine-daten/mieter">Mieter & Zähler bearbeiten</EditLink>
        </div>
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
        <div className="space-y-6">
          <div className="grid gap-5 sm:grid-cols-3">
            <Stat label="Abschlag" value={p.preise.abschlag === null ? "–" : `${formatDecimal(p.preise.abschlag)} €`}>
              <p className="text-[13px] text-ink-soft">pro Monat</p>
            </Stat>
            <Stat label="Grundgebühr" value={p.preise.grundgebuehr === null ? "–" : `${formatDecimal(p.preise.grundgebuehr)} €`}>
              <p className="text-[13px] text-ink-soft">pro Monat</p>
            </Stat>
            <Stat label="Startdatum" value={p.preise.startdatum ? formatDate(p.preise.startdatum) : "–"} />
          </div>
          <section className={cn(panel, "flex items-start gap-4 p-6")} aria-labelledby="abr-h">
            <FileCheck2 className="mt-0.5 size-6 shrink-0" aria-hidden />
            <div>
              <h2 id="abr-h" className="text-[18px] font-bold leading-6">Jahresabrechnung</h2>
              <p className="mt-1 text-[15px] leading-6 text-ink-soft">
                Die Jahresabrechnung erhalten Sie zu Beginn des folgenden Jahres. Sie erscheint dann hier.
              </p>
            </div>
          </section>
          <EditLink href="/meine-daten/preise">Preise & Abschläge bearbeiten</EditLink>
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
