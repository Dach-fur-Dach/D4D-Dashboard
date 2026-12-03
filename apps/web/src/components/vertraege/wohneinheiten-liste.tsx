"use client";

import * as React from "react";
import type { StandardKonditionen, Stromvertrag } from "@d4d/shared";
import { formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ExpandableRow, TBody, TCell, TH, THead, Table } from "@/components/ui/data-table";
import { MieterwechselForm } from "./mieterwechsel-form";
import { VertragEditor } from "./vertrag-editor";
import { VertragStatusBadge } from "./vertrag-status-badge";
import { Vertragspartner } from "./vertraege-tabelle";
import { formatEuro, formatLaufzeit, mieterName, type Vertragsdaten, type ZaehlerZeile } from "./vertragsdaten";

type Ansicht = "verlauf" | "vertrag" | "wechsel";

/** Wohneinheiten: per meter the current tenant and contract, the tenant history, and the tenant change. */
export function WohneinheitenListe({ projektId, daten, onGeaendert }: { projektId: string; daten: Vertragsdaten; onGeaendert: () => void }) {
  const [offen, setOffen] = React.useState<{ id: string; ansicht: Ansicht } | null>(null);

  if (daten.zeilen.length === 0) {
    return <p className="text-[15px] leading-6 text-ink-muted">Noch keine Zähler erfasst.</p>;
  }

  return (
    <Table caption="Zähler mit Mieter und Stromvertrag">
      <THead>
        <TH>Zähler / Wohnung</TH>
        <TH>Vertragspartner</TH>
        <TH>Seit</TH>
        <TH>Vertrag</TH>
        <TH align="right">Abschlag</TH>
        <TH />
      </THead>
      <TBody>
        {daten.zeilen.map((z) => {
          const ansicht = offen?.id === z.zaehler.id ? offen.ansicht : null;
          return (
            <ExpandableRow
              key={z.zaehler.id}
              open={ansicht !== null}
              onOpenChange={(o) => setOffen(o ? { id: z.zaehler.id, ansicht: "verlauf" } : null)}
              toggleLabel={`Verlauf ${z.zaehler.bezeichnung}`}
              colSpan={6}
              summary={<ZeilenZellen zeile={z} />}
            >
              {ansicht && (
                <Detail
                  projektId={projektId}
                  zeile={z}
                  konditionen={daten.konditionen}
                  ansicht={ansicht}
                  onAnsicht={(a) => setOffen({ id: z.zaehler.id, ansicht: a })}
                  onGeaendert={onGeaendert}
                />
              )}
            </ExpandableRow>
          );
        })}
      </TBody>
    </Table>
  );
}

function ZeilenZellen({ zeile }: { zeile: ZaehlerZeile }) {
  const seit = zeile.belegung?.von ?? zeile.vertrag?.von ?? null;
  return (
    <>
      <TCell label="Zähler / Wohnung" className="font-medium">
        {zeile.zaehler.bezeichnung}
      </TCell>
      <TCell label="Vertragspartner">
        <Vertragspartner zeile={zeile} />
      </TCell>
      <TCell label="Seit" className="tabular-nums">
        {seit ? formatDate(seit) : "–"}
      </TCell>
      <TCell label="Vertrag">{zeile.vertrag ? <VertragStatusBadge status={zeile.vertrag.status} /> : <span className="text-ink-muted">Kein laufender Vertrag</span>}</TCell>
      <TCell label="Abschlag" align="right" className="tabular-nums">
        {formatEuro(zeile.vertrag?.monatlicherAbschlag ?? null)}
      </TCell>
    </>
  );
}

interface DetailProps {
  projektId: string;
  zeile: ZaehlerZeile;
  konditionen: StandardKonditionen;
  ansicht: Ansicht;
  onAnsicht: (a: Ansicht) => void;
  onGeaendert: () => void;
}

function Detail({ projektId, zeile, konditionen, ansicht, onAnsicht, onGeaendert }: DetailProps) {
  if (ansicht === "vertrag") {
    // Remount once a reload brings a new tenancy or contract, so the form never edits the one that just ended.
    return <VertragEditor key={`${zeile.belegung?.id}-${zeile.vertrag?.id}`} projektId={projektId} zeile={zeile} konditionen={konditionen} onGeaendert={onGeaendert} onSchliessen={() => onAnsicht("verlauf")} />;
  }
  if (ansicht === "wechsel" && zeile.belegung) {
    return (
      <MieterwechselForm
        projektId={projektId}
        zaehlerId={zeile.zaehler.id}
        bisherig={zeile.belegung}
        onGewechselt={() => {
          onGeaendert();
          onAnsicht("vertrag");
        }}
        onAbbrechen={() => onAnsicht("verlauf")}
      />
    );
  }
  return (
    <div className="space-y-5">
      <Verlauf zeile={zeile} />
      <div className="flex flex-wrap gap-3 border-t border-line pt-5">
        <Button variant="dark" size="sm" onClick={() => onAnsicht("vertrag")}>
          {zeile.vertrag ? "Vertrag bearbeiten" : "Vertrag anlegen"}
        </Button>
        {zeile.belegung && (
          <Button variant="ghost" size="sm" onClick={() => onAnsicht("wechsel")}>
            Mieterwechsel
          </Button>
        )}
      </div>
    </div>
  );
}

interface VerlaufEintrag {
  key: string;
  partner: string;
  zeitraum: string;
  vertraege: Stromvertrag[];
}

/** Tenancies and owner contracts of one meter, newest first. Ended entries stay visible. */
function verlaufEintraege(zeile: ZaehlerZeile): VerlaufEintrag[] {
  const mieter = zeile.belegungen.map((b) => ({
    key: b.id,
    partner: mieterName(b),
    zeitraum: formatLaufzeit(b.von, b.bis),
    vertraege: zeile.vertraege.filter((v) => v.belegungId === b.id),
  }));
  const eigentuemer = zeile.vertraege
    .filter((v) => v.belegungId === null)
    .map((v) => ({ key: v.id, partner: "Eigentümer", zeitraum: formatLaufzeit(v.von, v.bis), vertraege: [v] }));
  return [...mieter, ...eigentuemer];
}

function Verlauf({ zeile }: { zeile: ZaehlerZeile }) {
  const eintraege = verlaufEintraege(zeile);
  if (eintraege.length === 0) return <p className="text-[14px] leading-5 text-ink-muted">Für diesen Zähler ist noch kein Mieter und kein Vertrag erfasst.</p>;
  return (
    <div>
      <p className="mb-3 text-[13px] font-medium uppercase tracking-[0.06em] text-ink-muted">Verlauf</p>
      <ol className="divide-y divide-line">
        {eintraege.map((e) => (
          <li key={e.key} className="grid gap-1 py-3 first:pt-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)] md:gap-6">
            <span className="font-medium">{e.partner}</span>
            <span className="tabular-nums text-ink-muted">{e.zeitraum}</span>
            <span className="flex flex-col gap-1.5">
              {e.vertraege.length === 0 ? (
                <span className="text-ink-muted">Kein Vertrag</span>
              ) : (
                e.vertraege.map((v) => (
                  <span key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <VertragStatusBadge status={v.status} />
                    <span className="tabular-nums">Vertrag: {formatLaufzeit(v.von, v.bis)}</span>
                    <span className="tabular-nums text-ink-muted">Abschlag {formatEuro(v.monatlicherAbschlag)}</span>
                  </span>
                ))
              )}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
