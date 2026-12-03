"use client";

import * as React from "react";
import { abschlagSpanne, type Belegung, type Stromvertrag } from "@d4d/shared";
import { ExpandableRow, TBody, TCell, TH, THead, Table } from "@/components/ui/data-table";
import { Kennzahl } from "./kennzahl";
import { VertragEditor } from "./vertrag-editor";
import { VertragStatusBadge } from "./vertrag-status-badge";
import { formatCent, formatEuro, formatLaufzeit, mieterName, type Vertragsdaten, type ZaehlerZeile } from "./vertragsdaten";

/** Abrechnung: every contract with its own prices and Abschlag. The project level shows only the sum and the range. */
export function AbschlaegeListe({ projektId, daten, onGeaendert }: { projektId: string; daten: Vertragsdaten; onGeaendert: () => void }) {
  const [offen, setOffen] = React.useState<string | null>(null);
  const belegungen = new Map(daten.belegungen.map((b) => [b.id, b]));
  const vertraege = daten.zeilen.flatMap((z) => z.vertraege.map((v) => ({ v, zeile: z })));

  if (vertraege.length === 0) {
    return <p className="text-[15px] leading-6 text-ink-muted">Noch keine Stromverträge angelegt. Sie legen sie im Onboarding in Schritt 3 an.</p>;
  }

  return (
    <div className="space-y-10">
      <AbschlagUebersicht vertraege={daten.vertraege} />
      <Table caption="Stromverträge mit Preisen und Abschlag">
        <THead>
          <TH>Zähler</TH>
          <TH>Vertragspartner</TH>
          <TH align="right">PV-Preis</TH>
          <TH align="right">Reststrompreis</TH>
          <TH align="right">Grundgebühr</TH>
          <TH align="right">Abschlag</TH>
          <TH>Laufzeit</TH>
          <TH>Status</TH>
          <TH />
        </THead>
        <TBody>
          {vertraege.map(({ v, zeile }) => (
            <ExpandableRow
              key={v.id}
              open={offen === v.id}
              onOpenChange={(o) => setOffen(o ? v.id : null)}
              toggleLabel={`Vertrag ${zeile.zaehler.bezeichnung} bearbeiten`}
              colSpan={9}
              summary={<VertragZellen v={v} zeile={zeile} belegung={v.belegungId ? belegungen.get(v.belegungId) : undefined} />}
            >
              {v.id === zeile.vertrag?.id ? (
                <VertragEditor projektId={projektId} zeile={zeile} konditionen={daten.konditionen} onGeaendert={onGeaendert} onSchliessen={() => setOffen(null)} />
              ) : (
                <p className="text-[14px] leading-5 text-ink-muted">Dieser Vertrag ist beendet und bleibt zur Nachvollziehbarkeit unverändert.</p>
              )}
            </ExpandableRow>
          ))}
        </TBody>
      </Table>
    </div>
  );
}

function VertragZellen({ v, zeile, belegung }: { v: Stromvertrag; zeile: ZaehlerZeile; belegung?: Belegung }) {
  const beendet = Boolean(v.bis);
  return (
    <>
      <TCell label="Zähler" className={beendet ? "text-ink-muted" : "font-medium"}>
        {zeile.zaehler.bezeichnung}
      </TCell>
      <TCell label="Vertragspartner">{v.belegungId ? mieterName(belegung) : <span className="text-ink-muted">Eigentümer</span>}</TCell>
      <TCell label="PV-Preis" align="right" className="tabular-nums">
        {formatCent(v.pvArbeitspreis)}
      </TCell>
      <TCell label="Reststrompreis" align="right" className="tabular-nums">
        {formatCent(v.reststrompreis)}
      </TCell>
      <TCell label="Grundgebühr" align="right" className="tabular-nums">
        {formatEuro(v.grundgebuehr)}
      </TCell>
      <TCell label="Abschlag" align="right" className="font-medium tabular-nums">
        {formatEuro(v.monatlicherAbschlag)}
      </TCell>
      <TCell label="Laufzeit" className="tabular-nums">
        {formatLaufzeit(v.von, v.bis)}
      </TCell>
      <TCell label="Status">
        <VertragStatusBadge status={v.status} />
      </TCell>
    </>
  );
}

function AbschlagUebersicht({ vertraege }: { vertraege: Stromvertrag[] }) {
  const s = abschlagSpanne(vertraege);
  const spanne = s.min === null || s.max === null ? "–" : s.min === s.max ? formatEuro(s.min) : `${formatEuro(s.min)} bis ${formatEuro(s.max)}`;
  return (
    <dl className="grid divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0 xl:max-w-[1100px]">
      <Kennzahl label="Summe der monatlichen Abschläge" wert={formatEuro(s.anzahl ? s.summe : null)} />
      <Kennzahl label="Spanne je Vertrag" wert={spanne} />
      <Kennzahl label="Laufende Verträge mit Abschlag" wert={s.anzahl} />
    </dl>
  );
}
