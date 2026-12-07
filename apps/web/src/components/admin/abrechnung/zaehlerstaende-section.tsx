"use client";

import { useRef, useState } from "react";
import { Download, Trash2, Upload } from "lucide-react";
import type { AbrechnungDetail } from "@d4d/shared";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { parseZaehlerstandCsv, ZAEHLERSTAND_VORLAGE } from "@/lib/zaehlerstand-csv";
import { Button } from "@/components/ui/button";
import { Table, TBody, TCell, TH, THead, TRow } from "@/components/ui/data-table";
import { NumberField, SelectField, TextField } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";

interface Props {
  projektId: string;
  jahr: number;
  detail: AbrechnungDetail;
  onChanged: () => void;
}

type ZaehlerInfo = AbrechnungDetail["zaehler"][number];
const zaehlerLabel = (z: ZaehlerInfo) => `${z.bezeichnung} (${z.zaehlernummerD4d ?? z.zaehlernummerAlt ?? "ohne Nummer"})`;

/** All readings of the year with manual entry and the CSV import; the sheet edits the ones on period boundaries. */
export function ZaehlerstaendeSection({ projektId, jahr, detail, onChanged }: Props) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <p className="max-w-[80ch] text-[14px] text-ink-muted">
          Ein Stand je Zähler und Tag. Als Anfangsstand zählt der letzte Stand bis zu 31 Tage vor Beginn, als Endstand der erste bis zu 31 Tage
          nach Ende des Zeitraums {jahr}.
        </p>
        <CsvImport projektId={projektId} onChanged={onChanged} />
      </div>
      <StandErfassen projektId={projektId} jahr={jahr} zaehler={detail.zaehler} onChanged={onChanged} />
      <StandListe projektId={projektId} detail={detail} onChanged={onChanged} />
    </div>
  );
}

function StandErfassen({ projektId, jahr, zaehler, onChanged }: { projektId: string; jahr: number; zaehler: ZaehlerInfo[]; onChanged: () => void }) {
  const toast = useToast();
  const [zaehlerId, setZaehlerId] = useState("");
  const [datum, setDatum] = useState(`${jahr}-12-31`);
  const [stand, setStand] = useState<number | null>(null);
  const [speichert, setSpeichert] = useState(false);
  const gewaehlt = zaehler.find((z) => z.id === zaehlerId);

  async function speichern(e: React.FormEvent) {
    e.preventDefault();
    if (!zaehlerId || !datum || stand === null) return;
    setSpeichert(true);
    try {
      await api.abrechnung.saveStand(projektId, { zaehlerId, datum, stand });
      toast.push({ tone: "success", title: "Zählerstand gespeichert" });
      setStand(null);
      onChanged();
    } catch (err) {
      toast.push({ tone: "danger", title: "Nicht gespeichert", description: err instanceof Error ? err.message : undefined });
    }
    setSpeichert(false);
  }

  return (
    <form onSubmit={speichern} className="grid items-end gap-4 @container md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
      <SelectField
        label="Zähler"
        placeholder="Zähler wählen"
        value={gewaehlt ? zaehlerLabel(gewaehlt) : ""}
        options={zaehler.map(zaehlerLabel)}
        onChange={(label) => setZaehlerId(zaehler.find((z) => zaehlerLabel(z) === label)?.id ?? "")}
      />
      <TextField label="Datum" type="date" value={datum} onChange={setDatum} />
      <NumberField label="Stand" suffix="kWh" step="0.001" value={stand} onChange={setStand} />
      <Button type="submit" variant="dark" loading={speichert} disabled={!zaehlerId || !datum || stand === null}>
        Speichern
      </Button>
    </form>
  );
}

function CsvImport({ projektId, onChanged }: { projektId: string; onChanged: () => void }) {
  const toast = useToast();
  const datei = useRef<HTMLInputElement>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string[]>([]);

  function vorlageLaden() {
    const url = URL.createObjectURL(new Blob([ZAEHLERSTAND_VORLAGE], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "zaehlerstaende-vorlage.csv" });
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importieren(file: File) {
    const { zeilen, fehler: zeilenFehler } = parseZaehlerstandCsv(await file.text());
    setFehler(zeilenFehler);
    if (zeilenFehler.length > 0 || zeilen.length === 0) {
      if (zeilen.length === 0 && zeilenFehler.length === 0) setFehler(["Die Datei enthält keine Zeilen."]);
      return;
    }
    setLaeuft(true);
    try {
      const r = await api.abrechnung.importStaende(projektId, { zeilen });
      toast.push({
        tone: r.nichtGefunden.length ? "info" : "success",
        title: `${r.gespeichert} Zählerstände importiert`,
        description: r.nichtGefunden.length ? `Nicht in diesem Projekt: ${r.nichtGefunden.join(", ")}` : undefined,
      });
      onChanged();
    } catch (err) {
      toast.push({ tone: "danger", title: "Import fehlgeschlagen", description: err instanceof Error ? err.message : undefined });
    }
    setLaeuft(false);
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" onClick={vorlageLaden}>
          <Download className="size-4" aria-hidden /> Vorlage
        </Button>
        <Button variant="ghost" size="sm" loading={laeuft} onClick={() => datei.current?.click()}>
          <Upload className="size-4" aria-hidden /> CSV importieren
        </Button>
        <input
          ref={datei}
          type="file"
          accept=".csv,text/csv,text/plain"
          className="sr-only"
          aria-label="CSV-Datei mit Zählerständen"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void importieren(f);
          }}
        />
      </div>
      {fehler.length > 0 && (
        <ul role="alert" className="max-w-[48ch] text-right text-[13px] text-danger">
          <li>Nichts importiert. Bitte die Datei korrigieren:</li>
          {fehler.slice(0, 5).map((f) => (
            <li key={f}>{f}</li>
          ))}
          {fehler.length > 5 && <li>und {fehler.length - 5} weitere</li>}
        </ul>
      )}
    </div>
  );
}

function StandListe({ projektId, detail, onChanged }: { projektId: string; detail: AbrechnungDetail; onChanged: () => void }) {
  const toast = useToast();
  const namen = new Map(detail.zaehler.map((z) => [z.id, zaehlerLabel(z)]));
  const staende = [...detail.zaehlerstaende].sort(
    (a, b) => (namen.get(a.zaehlerId) ?? "").localeCompare(namen.get(b.zaehlerId) ?? "", "de", { numeric: true }) || a.datum.localeCompare(b.datum),
  );

  async function loeschen(id: string) {
    try {
      await api.abrechnung.deleteStand(projektId, id);
      toast.push({ tone: "success", title: "Zählerstand gelöscht" });
      onChanged();
    } catch (err) {
      toast.push({ tone: "danger", title: "Nicht gelöscht", description: err instanceof Error ? err.message : undefined });
    }
  }

  if (staende.length === 0) return <p className="mt-6 text-[15px] text-ink-muted">Für dieses Jahr sind noch keine Zählerstände erfasst.</p>;
  return (
    <div className="mt-6">
      <Table caption="Erfasste Zählerstände">
        <THead>
          <TH>Zähler</TH>
          <TH>Datum</TH>
          <TH align="right">Stand</TH>
          <TH>Quelle</TH>
          <TH className="md:w-12">
            <span className="sr-only">Löschen</span>
          </TH>
        </THead>
        <TBody>
          {staende.map((s) => (
            <TRow key={s.id}>
              <TCell className="[&>span]:flex-1 [&>span]:text-left">{namen.get(s.zaehlerId) ?? "Zähler"}</TCell>
              <TCell label="Datum">{formatDate(s.datum)}</TCell>
              <TCell label="Stand" align="right" className="tabular-nums">
                {s.stand.toLocaleString("de-DE", { maximumFractionDigits: 3 })} kWh
              </TCell>
              <TCell label="Quelle" className="text-ink-muted">
                {s.quelle === "import" ? "CSV-Import" : "Von Hand"}
              </TCell>
              <TCell>
                <Button
                  variant="quiet"
                  size="icon"
                  aria-label={`Stand vom ${formatDate(s.datum)} löschen`}
                  onClick={() => {
                    if (window.confirm("Diesen Zählerstand löschen?")) void loeschen(s.id);
                  }}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </TCell>
            </TRow>
          ))}
        </TBody>
      </Table>
    </div>
  );
}
