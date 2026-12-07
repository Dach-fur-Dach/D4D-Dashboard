"use client";

import * as React from "react";
import type { StandardKonditionen, StromvertragStatus } from "@d4d/shared";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ExpandableRow, TBody, TCell, TH, THead, Table } from "@/components/ui/data-table";
import { StatusSelect } from "@/components/ui/status-select";
import { useToast } from "@/components/ui/toast";
import { VertragEditor } from "./vertrag-editor";
import { hatMieter, mieterName, vertragStatus, zaehleStatus, type ZaehlerZeile } from "./vertragsdaten";

interface VertraegeTabelleProps {
  projektId: string;
  /** Only the Mieterstrom meters; each gets a row, also without a tenant. */
  zeilen: ZaehlerZeile[];
  konditionen: StandardKonditionen;
  onGeaendert: () => void;
}

/** Onboarding step 3: one row per Mieterstrom meter with tenant, contract status and the contract editor underneath. */
export function VertraegeTabelle({ projektId, zeilen, konditionen, onGeaendert }: VertraegeTabelleProps) {
  const [offen, setOffen] = React.useState<{ id: string; startStatus?: StromvertragStatus } | null>(null);
  const anzahl = zaehleStatus(zeilen);

  if (zeilen.length === 0) {
    return <p className="text-[15px] leading-6 text-ink-muted">Noch keine Zähler für den Mieterstrom markiert. Erfassen Sie Ihre Zähler in Schritt 2.</p>;
  }

  return (
    <>
      <p className="mb-4 text-[14px] font-medium leading-5 tabular-nums" aria-live="polite">
        {anzahl.unterschrieben} unterschrieben · {anzahl.wartet_auf_unterschrift} wartet auf Unterschrift · {anzahl.nicht_erstellt} noch nicht erstellt
      </p>
      <Table caption="Mieterstromverträge je Zähler">
        <THead>
          <TH className="w-[24%]">Zähler / Wohnung</TH>
          <TH className="w-[32%]">Mieter</TH>
          <TH className="w-px">Status</TH>
          <TH align="right" className="w-px">
            Aktion
          </TH>
          <TH />
        </THead>
        <TBody>
          {zeilen.map((z) => (
            <VertragZeile
              key={z.zaehler.id}
              projektId={projektId}
              zeile={z}
              konditionen={konditionen}
              offen={offen?.id === z.zaehler.id}
              startStatus={offen?.id === z.zaehler.id ? offen.startStatus : undefined}
              onOeffnen={(startStatus) => setOffen({ id: z.zaehler.id, startStatus })}
              onSchliessen={() => setOffen(null)}
              onGeaendert={onGeaendert}
            />
          ))}
        </TBody>
      </Table>
    </>
  );
}

interface VertragZeileProps {
  projektId: string;
  zeile: ZaehlerZeile;
  konditionen: StandardKonditionen;
  offen: boolean;
  startStatus?: StromvertragStatus;
  onOeffnen: (startStatus?: StromvertragStatus) => void;
  onSchliessen: () => void;
  onGeaendert: () => void;
}

function VertragZeile({ projektId, zeile, konditionen, offen, startStatus, onOeffnen, onSchliessen, onGeaendert }: VertragZeileProps) {
  const { push } = useToast();
  /** A status picked in the row stays a draft until "Speichern", so a slip of the select changes nothing. */
  const [entwurf, setEntwurf] = React.useState<StromvertragStatus | null>(null);
  const [speichert, setSpeichert] = React.useState(false);
  const name = zeile.zaehler.bezeichnung;
  const gespeichert = vertragStatus(zeile);
  const geaendert = entwurf !== null && entwurf !== gespeichert;

  const statusWaehlen = (neu: StromvertragStatus) => {
    if (zeile.vertrag) setEntwurf(neu);
    else onOeffnen(neu);
  };

  const statusSpeichern = async () => {
    if (!zeile.vertrag || entwurf === null) return;
    setSpeichert(true);
    try {
      await api.stromvertraege.update(projektId, zeile.vertrag.id, { status: entwurf });
      push({ tone: "success", title: "Status gespeichert" });
      setEntwurf(null);
      onGeaendert();
    } catch (err) {
      push({ tone: "danger", title: "Status nicht gespeichert", description: err instanceof Error ? err.message : undefined });
    } finally {
      setSpeichert(false);
    }
  };

  return (
    <ExpandableRow
      open={offen}
      onOpenChange={(o) => (o ? onOeffnen() : onSchliessen())}
      toggleLabel={`Vertrag ${name}`}
      colSpan={5}
      summary={
        <>
          <TCell label="Zähler / Wohnung" className="font-medium">
            {name}
          </TCell>
          <TCell label="Mieter">
            <Vertragspartner zeile={zeile} />
          </TCell>
          <TCell label="Status">
            <StatusSelect
              label={`Vertragsstatus ${name}`}
              value={offen && !zeile.vertrag && startStatus ? startStatus : (entwurf ?? gespeichert)}
              onChange={statusWaehlen}
              disabled={speichert || zeile.vertrag?.status === "unterschrieben"}
              className="md:min-w-[240px]"
            />
          </TCell>
          <TCell label="Aktion" align="right">
            {geaendert ? (
              <div className="flex justify-end gap-2">
                <Button variant="dark" size="sm" loading={speichert} onClick={() => void statusSpeichern()}>
                  Speichern
                </Button>
                <Button variant="quiet" size="sm" onClick={() => setEntwurf(null)} disabled={speichert}>
                  Abbrechen
                </Button>
              </div>
            ) : zeile.vertrag ? (
              <Button variant="ghost" size="sm" onClick={() => (offen ? onSchliessen() : onOeffnen())}>
                Details
              </Button>
            ) : (
              <Button variant="dark" size="sm" onClick={() => onOeffnen()} disabled={offen}>
                Vertrag anlegen
              </Button>
            )}
          </TCell>
        </>
      }
    >
      <VertragEditor
        projektId={projektId}
        zeile={zeile}
        konditionen={konditionen}
        startStatus={startStatus}
        onGeaendert={onGeaendert}
        onSchliessen={onSchliessen}
      />
    </ExpandableRow>
  );
}

/** The tenant's name, or "Eigentümer" for a meter whose contract is with the owner. */
export function Vertragspartner({ zeile }: { zeile: ZaehlerZeile }) {
  if (zeile.belegung) return <>{mieterName(zeile.belegung)}</>;
  if (!hatMieter(zeile)) return <span className="text-ink-muted">Eigentümer</span>;
  return <span className="text-ink-muted">Kein Mieter erfasst</span>;
}
