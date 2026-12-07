"use client";

import { useEffect, useState } from "react";
import { FileCheck2 } from "lucide-react";
import {
  ABRECHNUNG_STATUS_LABEL,
  ABRECHNUNGS_MODELL_LABEL,
  erstellbar,
  type AbrechnungDetail,
  type AbrechnungStatus,
  type AbrechnungslaufInput,
} from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { formatDateTime } from "@/lib/utils";
import { Saldo, formatEuro, gesperrt } from "@/components/admin/abrechnung-anzeige";
import { ErrorState, LoadingBlocks } from "@/components/page-state";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { AbrechnungSheet } from "./abrechnung-sheet";
import { leseZahl } from "./zelle";
import { ZaehlerstaendeSection } from "./zaehlerstaende-section";

/** "Erstellt" is reached through "Abrechnungen erstellen" only; "Verschickt" only after it. */
const STATUS_WAHL: Record<AbrechnungStatus, AbrechnungStatus[]> = {
  offen: ["offen", "in_bearbeitung"],
  in_bearbeitung: ["offen", "in_bearbeitung"],
  erstellt: ["erstellt", "in_bearbeitung", "verschickt"],
  verschickt: ["verschickt", "in_bearbeitung"],
};

const steuer = "h-9 rounded-sm bg-surface px-2.5 text-[14px] shadow-[inset_0_0_0_1px_var(--line-strong)] disabled:opacity-60";

/** One building and year: controls, the sheet, readings and written invoices. */
export function JahrPanel({ projektId, jahr, onChanged }: { projektId: string; jahr: number; onChanged: () => void }) {
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(() => api.abrechnung.detail(projektId, jahr), [projektId, jahr]);
  const [detail, setDetail] = useState<AbrechnungDetail>();

  useEffect(() => {
    if (data) setDetail(data);
  }, [data]);

  function neuLaden() {
    reload();
    onChanged();
  }

  async function aendern(titel: string, fn: () => Promise<AbrechnungDetail>) {
    try {
      setDetail(await fn());
      onChanged();
      toast.push({ tone: "success", title: titel });
    } catch (e) {
      toast.push({ tone: "danger", title: "Nicht gespeichert", description: e instanceof Error ? e.message : undefined });
    }
  }

  if (!detail) return loading ? <LoadingBlocks rows={1} /> : error ? <ErrorState message={error.message} onRetry={reload} /> : null;
  const update = (input: AbrechnungslaufInput, titel: string) => aendern(titel, () => api.abrechnung.update(projektId, jahr, input));

  return (
    <div className="space-y-4">
      <Steuerleiste
        key={`${detail.status}-${detail.autarkieProzent}-${detail.notiz}-${detail.todo}`}
        detail={detail}
        onUpdate={update}
        onErstellen={() => aendern("Abrechnungen erstellt", () => api.abrechnung.erstellen(projektId, jahr))}
      />
      <AbrechnungSheet projektId={projektId} jahr={jahr} detail={detail} onChanged={neuLaden} />
      <Legende />
      <details className="group rounded-md shadow-[inset_0_0_0_1px_var(--line)]">
        <summary className="cursor-pointer px-4 py-3 text-[14px] font-medium">Alle Zählerstände und CSV-Import ({detail.zaehlerstaende.length})</summary>
        <div className="border-t border-line p-4">
          <ZaehlerstaendeSection projektId={projektId} jahr={jahr} detail={detail} onChanged={neuLaden} />
        </div>
      </details>
      {detail.erstellt.length > 0 && <Rechnungen detail={detail} />}
    </div>
  );
}

function Steuerleiste({
  detail,
  onUpdate,
  onErstellen,
}: {
  detail: AbrechnungDetail;
  onUpdate: (input: AbrechnungslaufInput, titel: string) => Promise<void>;
  onErstellen: () => Promise<void>;
}) {
  const [autarkie, setAutarkie] = useState(detail.autarkieProzent === null ? "" : String(detail.autarkieProzent).replace(".", ","));
  const [notiz, setNotiz] = useState(detail.notiz);
  const [todo, setTodo] = useState(detail.todo);
  const [laeuft, setLaeuft] = useState(false);
  const aus = gesperrt(detail.status);
  const grund = erstellbar(detail);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <label className="flex flex-col gap-1 text-[12px] font-medium uppercase tracking-[0.05em] text-ink-muted">
          Status
          <select
            className={steuer}
            value={detail.status}
            onChange={(e) => void onUpdate({ status: e.target.value as Exclude<AbrechnungStatus, "erstellt"> }, "Status geändert")}
          >
            {STATUS_WAHL[detail.status].map((s) => (
              <option key={s} value={s} disabled={s === "erstellt"}>
                {ABRECHNUNG_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[12px] font-medium uppercase tracking-[0.05em] text-ink-muted">
          Autarkie Standard %
          <input
            className={`${steuer} w-28 text-right`}
            inputMode="decimal"
            disabled={aus}
            value={autarkie}
            placeholder={detail.modell === "mischpreis" ? "100" : "fehlt"}
            onChange={(e) => setAutarkie(e.target.value)}
            onBlur={() => {
              const wert = leseZahl(autarkie);
              if (wert !== detail.autarkieProzent && !Number.isNaN(wert)) void onUpdate({ autarkieProzent: wert }, "Autarkie gespeichert");
            }}
          />
        </label>
        <dl className="flex gap-6 text-[14px]">
          <div>
            <dt className="text-[12px] font-medium uppercase tracking-[0.05em] text-ink-muted">Modell</dt>
            <dd className="leading-9">{detail.modell ? ABRECHNUNGS_MODELL_LABEL[detail.modell] : "offen"}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-medium uppercase tracking-[0.05em] text-ink-muted">Kosten</dt>
            <dd className="leading-9 tabular-nums">{formatEuro(detail.summe.kostenGesamt)}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-medium uppercase tracking-[0.05em] text-ink-muted">Saldo</dt>
            <dd className="leading-9">
              <Saldo wert={detail.summe.saldo} />
            </dd>
          </div>
        </dl>
        {!aus && (
          <div className="ml-auto flex flex-col items-end gap-1">
            <Button
              variant="dark"
              size="sm"
              loading={laeuft}
              disabled={grund !== null}
              onClick={async () => {
                setLaeuft(true);
                await onErstellen();
                setLaeuft(false);
              }}
            >
              <FileCheck2 className="size-4" aria-hidden /> Abrechnungen erstellen
            </Button>
            {grund && <span className="max-w-[44ch] text-right text-[12.5px] text-ink-muted">{grund}</span>}
          </div>
        )}
      </div>
      {aus && (
        <p className="text-[13px] text-ink-muted">Die Rechnungen sind geschrieben, die Tabelle ist gesperrt. Für eine Korrektur den Status auf „In Bearbeitung“ setzen.</p>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {(
          [
            ["Notiz", notiz, setNotiz, "notiz"],
            ["To-do", todo, setTodo, "todo"],
          ] as const
        ).map(([label, wert, setWert, feld]) => (
          <label key={feld} className="flex flex-col gap-1 text-[12px] font-medium uppercase tracking-[0.05em] text-ink-muted">
            {label}
            <textarea
              rows={2}
              value={wert}
              onChange={(e) => setWert(e.target.value)}
              onBlur={() => {
                if (wert !== detail[feld]) void onUpdate({ [feld]: wert }, `${label} gespeichert`);
              }}
              className="resize-y rounded-sm bg-surface px-2.5 py-1.5 text-[14px] normal-case tracking-normal text-ink shadow-[inset_0_0_0_1px_var(--line-strong)]"
            />
          </label>
        ))}
      </div>
    </div>
  );
}

function Legende() {
  const eintraege: [klasse: string, text: string][] = [
    ["bg-danger-light", "fehlt, die Abrechnung braucht den Wert"],
    ["bg-warning-light", "prüfen: Vertrag nicht unterschrieben, Stand nicht am Stichtag, Anzahl abweichend"],
    ["bg-success-light", "vollständig"],
  ];
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-ink-muted">
      {eintraege.map(([klasse, text]) => (
        <li key={text} className="flex items-center gap-1.5">
          <span className={`size-3 rounded-xs ${klasse} shadow-[inset_0_0_0_1px_var(--line-strong)]`} aria-hidden />
          {text}
        </li>
      ))}
      <li>Klick auf eine Zelle bearbeitet sie, Enter speichert, Esc bricht ab.</li>
    </ul>
  );
}

function Rechnungen({ detail }: { detail: AbrechnungDetail }) {
  const vertraege = new Map(detail.positionen.map((p) => [p.vertragId, p]));
  return (
    <details className="rounded-md shadow-[inset_0_0_0_1px_var(--line)]">
      <summary className="cursor-pointer px-4 py-3 text-[14px] font-medium">Erstellte Rechnungen ({detail.erstellt.length})</summary>
      <ul className="divide-y divide-line border-t border-line px-4">
        {detail.erstellt.map((a) => {
          const p = vertraege.get(a.stromvertragId);
          return (
            <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-6 py-2.5 text-[14px]">
              <span className="font-medium tabular-nums">{a.abrechnungsnummer}</span>
              <span className="text-ink-muted">
                {p ? `${p.zaehlerBezeichnung} · ${p.mieterName ?? "Vermieter"}` : "Vertrag"} · {formatDateTime(a.createdAt)}
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
