"use client";

import { useState } from "react";
import { FileSignature, Plus } from "lucide-react";
import {
  STROMVERTRAG_STATUS,
  STROMVERTRAG_STATUS_LABEL,
  abschlagSpanne,
  type Belegung,
  type Stromvertrag,
  type StromvertragStatus,
  type ZaehlerDaten,
} from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { formatDate } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ExpandableRow, Table, TBody, TCell, TH, THead } from "@/components/ui/data-table";
import { StatusSelect } from "@/components/ui/status-select";
import { useToast } from "@/components/ui/toast";
import { VertragEditor } from "@/components/vertraege/vertrag-editor";
import { baueZeilen, formatCent, formatEuro, formatLaufzeit, mieterName } from "@/components/vertraege/vertragsdaten";
import { AdminPanel } from "./admin-panel";

interface Props {
  projektId: string;
  zaehler: ZaehlerDaten[];
  belegungen: Belegung[];
  vertraege: Stromvertrag[];
  onChanged: () => void;
}

const offenerVertrag = (vertraege: Stromvertrag[], zaehlerId: string) => vertraege.find((v) => v.zaehlerId === zaehlerId && v.bis === null);

/** Running contracts first, then the history; within each group in meter order. */
function sortiert(vertraege: Stromvertrag[], zaehler: ZaehlerDaten[]) {
  const rang = new Map(zaehler.map((z, i) => [z.id, i]));
  return [...vertraege].sort(
    (a, b) => Number(a.bis !== null) - Number(b.bis !== null) || (rang.get(a.zaehlerId) ?? 0) - (rang.get(b.zaehlerId) ?? 0) || (b.von ?? "").localeCompare(a.von ?? ""),
  );
}

/** Admin view of every Stromvertrag of the Projekt, one per Zähler at a time, with its tenant history. */
export function VertraegeSection({ projektId, zaehler, belegungen, vertraege, onChanged }: Props) {
  const toast = useToast();
  const [offen, setOffen] = useState<string | null>(null);
  const konditionen = useAsync(() => api.konditionen.get(projektId), [projektId]);
  const zeilen = baueZeilen(zaehler, belegungen, vertraege);
  const zaehlerById = new Map(zaehler.map((z) => [z.id, z]));
  const belegungById = new Map(belegungen.map((b) => [b.id, b]));
  const ohneVertrag = zaehler.filter((z) => z.mieterstrom && !offenerVertrag(vertraege, z.id));

  async function setStatus(v: Stromvertrag, status: StromvertragStatus) {
    try {
      await api.stromvertraege.update(projektId, v.id, { status });
      toast.push({ tone: "success", title: "Vertragsstatus gespeichert", description: STROMVERTRAG_STATUS_LABEL[status] });
      onChanged();
      return true;
    } catch (e) {
      toast.push({ tone: "danger", title: "Status nicht gespeichert", description: e instanceof Error ? e.message : undefined });
      return false;
    }
  }

  return (
    <AdminPanel
      id="vertraege"
      icon={FileSignature}
      title="Stromverträge"
      description="Ein Vertrag pro Zähler mit eigenen Preisen und eigenem Abschlag. Zähler ohne Mieter (Allgemeinstrom, Wärmepumpe) rechnen mit dem Eigentümer ab. Beendete Verträge bleiben als Verlauf sichtbar."
    >
      <VertragsKennzahlen vertraege={vertraege} />

      {ohneVertrag.length > 0 && (
        <OhneVertrag projektId={projektId} zaehler={ohneVertrag} belegungen={belegungen} onChanged={onChanged} />
      )}

      {vertraege.length === 0 ? (
        <p className="py-6 text-center text-[15px] text-ink-muted">Noch keine Stromverträge angelegt.</p>
      ) : (
        <Table caption="Stromverträge des Projekts">
          <THead>
            <TH>Zähler</TH>
            <TH>Vertragspartner</TH>
            <TH>Status</TH>
            <TH className="@max-4xl:md:hidden">PV / Reststrom</TH>
            <TH align="right" className="@max-4xl:md:hidden">Grundgebühr</TH>
            <TH align="right">Abschlag</TH>
            <TH className="@max-4xl:md:hidden">Laufzeit</TH>
            <TH />
          </THead>
          <TBody>
            {sortiert(vertraege, zaehler).map((v) => {
              const z = zaehlerById.get(v.zaehlerId);
              const mieter = v.belegungId ? belegungById.get(v.belegungId) : undefined;
              const beendet = v.bis !== null;
              const zeile = zeilen.find((r) => r.zaehler.id === v.zaehlerId);
              return (
                <ExpandableRow
                  key={v.id}
                  open={offen === v.id}
                  onOpenChange={(o) => setOffen(o ? v.id : null)}
                  toggleLabel={`Details zum Vertrag ${z?.bezeichnung ?? ""}`}
                  colSpan={8}
                  summary={
                    <>
                      <TCell className="font-medium">
                        {z?.bezeichnung ?? "Unbekannter Zähler"}
                        {beendet && (
                          <Badge tone="muted" className="ml-2 align-middle">
                            Beendet
                          </Badge>
                        )}
                      </TCell>
                      <TCell label="Vertragspartner">{v.belegungId === null ? "Eigentümer (Vermieter)" : mieter ? mieterName(mieter) : "Mieter"}</TCell>
                      <TCell label="Status">
                        <StatusZelle
                          status={v.status}
                          onSpeichern={(s) => setStatus(v, s)}
                          label={`Vertragsstatus ${z?.bezeichnung ?? ""}`}
                          disabled={beendet}
                        />
                      </TCell>
                      <TCell label="PV / Reststrom" className="tabular-nums @max-4xl:md:hidden">
                        <span className="block">{formatCent(v.pvArbeitspreis)}</span>
                        <span className="block text-[13px] text-ink-muted">{formatCent(v.reststrompreis)}</span>
                      </TCell>
                      <TCell label="Grundgebühr" align="right" className="tabular-nums @max-4xl:md:hidden">
                        {formatEuro(v.grundgebuehr)}
                      </TCell>
                      <TCell label="Abschlag" align="right" className="font-medium tabular-nums">
                        {formatEuro(v.monatlicherAbschlag)}
                      </TCell>
                      <TCell label="Laufzeit" className="text-[14px] @max-4xl:md:hidden">
                        {formatLaufzeit(v.von, v.bis)}
                      </TCell>
                    </>
                  }
                >
                  {!beendet && konditionen.data && zeile ? (
                    <VertragEditor
                      projektId={projektId}
                      zeile={zeile}
                      konditionen={konditionen.data}
                      onGeaendert={onChanged}
                      onSchliessen={() => setOffen(null)}
                      unterschriebeneLoeschbar
                    />
                  ) : (
                    <VertragDetails vertrag={v} mieter={mieter} />
                  )}
                </ExpandableRow>
              );
            })}
          </TBody>
        </Table>
      )}
    </AdminPanel>
  );
}

function VertragsKennzahlen({ vertraege }: { vertraege: Stromvertrag[] }) {
  const laufend = vertraege.filter((v) => v.bis === null);
  const spanne = abschlagSpanne(vertraege);
  const anzahl = (s: StromvertragStatus) => laufend.filter((v) => v.status === s).length;
  return (
    <dl className="mb-6 grid gap-x-8 gap-y-4 border-b border-line pb-6 sm:grid-cols-2 xl:grid-cols-4">
      <Kennzahl label="Abschläge gesamt" wert={`${formatEuro(spanne.summe)} / Monat`} zusatz={`${spanne.anzahl} laufende Verträge mit Abschlag`} />
      <Kennzahl
        label="Spanne"
        wert={spanne.min === null || spanne.max === null ? "–" : `${formatEuro(spanne.min)} bis ${formatEuro(spanne.max)}`}
        zusatz="Abschlag pro Vertrag und Monat"
      />
      <div className="sm:col-span-2">
        <dt className="text-[12px] font-medium uppercase tracking-[0.08em] text-brand-ink">Status der laufenden Verträge</dt>
        <dd className="mt-2 flex flex-wrap gap-2">
          {STROMVERTRAG_STATUS.map((s) => (
            <Badge key={s} tone={s === "unterschrieben" ? "success" : s === "wartet_auf_unterschrift" ? "secondary" : "muted"}>
              <span className="tabular-nums">{anzahl(s)}</span> {STROMVERTRAG_STATUS_LABEL[s]}
            </Badge>
          ))}
        </dd>
      </div>
    </dl>
  );
}

function Kennzahl({ label, wert, zusatz }: { label: string; wert: string; zusatz: string }) {
  return (
    <div>
      <dt className="text-[12px] font-medium uppercase tracking-[0.08em] text-brand-ink">{label}</dt>
      <dd className="mt-1 text-[22px] font-medium leading-8 tracking-[-0.01em] tabular-nums">{wert}</dd>
      <dd className="text-[13px] text-ink-muted">{zusatz}</dd>
    </div>
  );
}

function OhneVertrag({ projektId, zaehler, belegungen, onChanged }: { projektId: string; zaehler: ZaehlerDaten[]; belegungen: Belegung[]; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  async function anlegen(z: ZaehlerDaten) {
    setBusy(z.id);
    try {
      const mieter = belegungen.find((b) => b.zaehlerId === z.id && b.bis === null);
      await api.stromvertraege.create(projektId, { zaehlerId: z.id, belegungId: mieter?.id ?? null });
      toast.push({ tone: "success", title: "Vertrag angelegt", description: `${z.bezeichnung}: Preise aus den Standardkonditionen übernommen.` });
      onChanged();
    } catch (e) {
      toast.push({ tone: "danger", title: "Vertrag nicht angelegt", description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mb-6 border-b border-line pb-6">
      <h3 className="text-[15px] font-medium">Mieterstrom-Zähler ohne laufenden Vertrag</h3>
      <p className="mt-0.5 text-[14px] text-ink-muted">Ein neuer Vertrag übernimmt die aktuellen Standardkonditionen als Kopie.</p>
      <ul className="mt-3 divide-y divide-line">
        {zaehler.map((z) => (
          <li key={z.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
            <span className="text-[15px]">{z.bezeichnung}</span>
            <Button variant="ghost" size="sm" loading={busy === z.id} disabled={busy !== null} onClick={() => void anlegen(z)}>
              {busy !== z.id && <Plus className="size-4" aria-hidden />} Vertrag anlegen
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function VertragDetails({ vertrag: v, mieter }: { vertrag: Stromvertrag; mieter?: Belegung }) {
  const items: [string, React.ReactNode][] = [
    ["Geschätzter Verbrauch", v.verbrauchGeschaetztKwh === null ? "Nicht angegeben" : `${v.verbrauchGeschaetztKwh.toLocaleString("de-DE")} kWh/Jahr`],
    ["Abschlag", v.abschlagManuell ? "Von Hand angepasst" : "Aus Verbrauch und Preisen berechnet"],
    ["Preise", v.preiseAbweichend ? "Weichen von den Standardkonditionen ab" : "Wie Standardkonditionen bei Anlage"],
  ];
  if (mieter) {
    items.push(
      ["Mieter seit", mieter.von ? formatDate(mieter.von) : "Nicht angegeben"],
      ["E-Mail", mieter.email ?? "Nicht angegeben"],
      ["Rechnungsadresse", mieter.rechnungsadresse ?? "Nicht angegeben"],
    );
  }
  return (
    <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.map(([label, wert]) => (
        <div key={label}>
          <dt className="text-[13px] text-ink-muted">{label}</dt>
          <dd className="text-[15px] leading-6 break-words">{wert}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The status select keeps a draft; "Speichern" writes it, so a slip of the select changes nothing. */
function StatusZelle({
  status,
  onSpeichern,
  label,
  disabled,
}: {
  status: StromvertragStatus;
  onSpeichern: (s: StromvertragStatus) => Promise<boolean>;
  label: string;
  disabled: boolean;
}) {
  const [entwurf, setEntwurf] = useState<StromvertragStatus | null>(null);
  const [speichert, setSpeichert] = useState(false);
  const geaendert = entwurf !== null && entwurf !== status;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusSelect value={entwurf ?? status} onChange={setEntwurf} label={label} disabled={disabled || speichert} className="min-w-[190px] @4xl:min-w-[220px]" />
      {geaendert && (
        <>
          <Button
            variant="dark"
            size="sm"
            loading={speichert}
            onClick={async () => {
              setSpeichert(true);
              if (await onSpeichern(entwurf)) setEntwurf(null);
              setSpeichert(false);
            }}
          >
            Speichern
          </Button>
          <Button variant="quiet" size="sm" onClick={() => setEntwurf(null)} disabled={speichert}>
            Abbrechen
          </Button>
        </>
      )}
    </div>
  );
}
