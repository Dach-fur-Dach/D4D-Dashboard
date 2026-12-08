"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  ABRECHNUNG_PROBLEME,
  STROMVERTRAG_STATUS,
  STROMVERTRAG_STATUS_LABEL,
  type AbrechnungDetail,
  type AbrechnungsPosition,
  type StandAmStichtag,
} from "@d4d/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatEuro, gesperrt as istGesperrt } from "@/components/admin/abrechnung-anzeige";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Wert, Zelle, zellenRahmen, type ZellenZustand } from "./zelle";

interface Props {
  projektId: string;
  jahr: number;
  detail: AbrechnungDetail;
  onChanged: () => void;
}

const STATUS_OPTIONEN = STROMVERTRAG_STATUS.map((s) => [s, STROMVERTRAG_STATUS_LABEL[s]] as const);

const SPALTEN: [gruppe: string, spalten: string[]][] = [
  ["Zähler", ["Bezeichnung", "Zählernummer"]],
  ["Vertragspartner", ["Vorname", "Nachname"]],
  ["Vertrag", ["Status", "Von", "Bis"]],
  ["Anfangsstand", ["Datum", "kWh"]],
  ["Endstand", ["Datum", "kWh"]],
  ["Verbrauch", ["kWh", "Monate", "Hochgerechnet"]],
  ["Aufteilung", ["Autarkie %", "PV kWh", "Netz kWh"]],
  ["Preise", ["PV ct/kWh", "Rest ct/kWh", "Grundgeb. €"]],
  ["Abschläge", ["€ / Monat", "Anzahl", "Summe"]],
  ["Ergebnis", ["Kosten", "Saldo", "Neuer Abschlag"]],
];

const zustand = (fehlt: boolean, pruefen = false): ZellenZustand => (fehlt ? "fehlt" : pruefen ? "pruefen" : "ok");
const ct = (eurProKwh: number | null) => (eurProKwh === null ? null : Math.round(eurProKwh * 100_000) / 1000);
const zahl = (n: number, stellen = 0) => n.toLocaleString("de-DE", { maximumFractionDigits: stellen });

/** The year's contracts as one editable sheet, like the "Mieter Daten" tab. */
export function AbrechnungSheet({ projektId, jahr, detail, onChanged }: Props) {
  const toast = useToast();
  const gesperrt = istGesperrt(detail.status);

  /** Runs one save; every failure becomes a toast, every success reloads the year. */
  async function speichern(titel: string, fn: () => Promise<unknown>) {
    try {
      await fn();
      onChanged();
    } catch (e) {
      toast.push({ tone: "danger", title: `${titel}: nicht gespeichert`, description: e instanceof Error ? e.message : undefined });
    }
  }

  return (
    <div className="max-w-full overflow-x-auto rounded-md shadow-[inset_0_0_0_1px_var(--line)]">
      <table className="border-separate border-spacing-0 text-left">
        <caption className="sr-only">Abrechnung {jahr}: Verträge</caption>
        <thead className="bg-surface-grau text-[11.5px] font-medium uppercase tracking-[0.05em] text-ink-muted">
          <tr>
            {SPALTEN.map(([gruppe, spalten], i) => (
              <th key={gruppe} colSpan={spalten.length} scope="colgroup" className={cn(zellenRahmen, "h-8 leading-8", i === 0 && "sticky left-0 z-20 bg-surface-grau")}>
                {gruppe}
              </th>
            ))}
            <th rowSpan={2} className={cn(zellenRahmen, "w-10")}>
              <span className="sr-only">Zeile löschen</span>
            </th>
          </tr>
          <tr>
            {SPALTEN.flatMap(([gruppe, spalten]) =>
              spalten.map((s, i) => (
                <th key={`${gruppe}-${s}`} scope="col" className={cn(zellenRahmen, "h-8 leading-8 normal-case tracking-normal", gruppe === "Zähler" && i === 0 && "sticky left-0 z-20 bg-surface-grau")}>
                  {s}
                </th>
              )),
            )}
          </tr>
        </thead>
        <tbody>
          {detail.positionen.map((p) => (
            <Zeile key={`${p.vertragId}-${p.von}`} p={p} detail={detail} projektId={projektId} jahr={jahr} gesperrt={gesperrt} speichern={speichern} />
          ))}
          {detail.positionen.length === 0 && (
            <tr>
              <td colSpan={30} className="px-3 py-6 text-center text-[14px] text-ink-muted">
                Keine Mieterstromverträge in {jahr}.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {!gesperrt && <NeueZeile projektId={projektId} jahr={jahr} speichern={speichern} />}
    </div>
  );
}

interface ZeileProps {
  p: AbrechnungsPosition;
  detail: AbrechnungDetail;
  projektId: string;
  jahr: number;
  gesperrt: boolean;
  speichern: (titel: string, fn: () => Promise<unknown>) => Promise<void>;
}

function Zeile({ p, detail, projektId, jahr, gesperrt, speichern }: ZeileProps) {
  const e = p.ergebnis;
  const eingabe = detail.eingaben.find((x) => x.zaehlerId === p.zaehlerId);
  const vertrag = (input: Parameters<typeof api.stromvertraege.update>[2]) => () => api.stromvertraege.update(projektId, p.vertragId, input);
  const zaehlerEingabe = (input: { autarkieProzent?: number | null; abschlaegeAnzahl?: number | null }) => () =>
    api.abrechnung.setZaehler(projektId, jahr, p.zaehlerId, {
      autarkieProzent: eingabe?.autarkieProzent ?? null,
      abschlaegeAnzahl: eingabe?.abschlaegeAnzahl ?? null,
      ...input,
    });
  const mieter = p.belegungId;
  const offen = p.probleme.map((k) => ABRECHNUNG_PROBLEME[k]).join(", ");

  return (
    <tr className="bg-surface">
      <Zelle
        label={`Bezeichnung${offen ? ` (offen: ${offen})` : ""}`}
        wert={p.zaehlerBezeichnung}
        art={{ typ: "text" }}
        gesperrt={gesperrt}
        className={cn(
          "sticky left-0 z-10 bg-surface font-medium",
          p.probleme.length ? "shadow-[inset_3px_0_0_var(--danger)]" : "shadow-[inset_3px_0_0_var(--success)]",
        )}
        onSave={(v) => speichern("Bezeichnung", () => api.zaehler.update(projektId, p.zaehlerId, { bezeichnung: String(v ?? "") }))}
      />
      <Zelle
        label="Zählernummer"
        wert={p.zaehlernummer}
        art={{ typ: "text" }}
        zustand={zustand(p.probleme.includes("zaehlernummer_fehlt"))}
        gesperrt={gesperrt}
        onSave={(v) => speichern("Zählernummer", () => api.zaehler.update(projektId, p.zaehlerId, { zaehlernummerD4d: String(v ?? "") }))}
      />
      {mieter ? (
        <>
          <Zelle label="Vorname" wert={p.mieterVorname} art={{ typ: "text" }} zustand={zustand(!p.mieterVorname)} gesperrt={gesperrt}
            onSave={(v) => speichern("Vorname", () => api.belegungen.update(projektId, mieter, { vorname: String(v ?? "") }))} />
          <Zelle label="Nachname" wert={p.mieterNachname} art={{ typ: "text" }} zustand={zustand(!p.mieterNachname)} gesperrt={gesperrt}
            onSave={(v) => speichern("Nachname", () => api.belegungen.update(projektId, mieter, { nachname: String(v ?? "") }))} />
        </>
      ) : (
        <td colSpan={2} className={cn(zellenRahmen, "text-ink-muted")}>
          Vermieter
        </td>
      )}
      <Zelle label="Vertragsstatus" wert={p.vertragStatus} art={{ typ: "auswahl", optionen: STATUS_OPTIONEN }}
        zustand={p.vertragStatus === "unterschrieben" ? "ok" : p.vertragStatus === "wartet_auf_unterschrift" ? "pruefen" : "fehlt"}
        gesperrt={gesperrt} onSave={(v) => speichern("Status", vertrag({ status: v as AbrechnungsPosition["vertragStatus"] }))} />
      <Zelle label="Vertrag von" wert={p.vertragVon} art={{ typ: "datum" }} zustand={zustand(p.probleme.includes("vertragsbeginn_fehlt"))} gesperrt={gesperrt}
        onSave={(v) => speichern("Beginn", vertrag({ von: String(v ?? "") }))} />
      <Zelle label="Vertrag bis" wert={p.vertragBis} art={{ typ: "datum" }} platzhalter="läuft" zustand="ok" gesperrt={gesperrt}
        onSave={(v) => speichern("Ende", vertrag({ bis: v === null ? "" : String(v) }))} />
      <StandZellen art="Anfang" stichtag={p.von} stand={p.anfangsstand} p={p} detail={detail} projektId={projektId} gesperrt={gesperrt} speichern={speichern} />
      <StandZellen art="Ende" stichtag={p.bis} stand={p.endstand} p={p} detail={detail} projektId={projektId} gesperrt={gesperrt} speichern={speichern} />
      <Wert>{e ? zahl(e.verbrauchKwh, 1) : ""}</Wert>
      <Wert>{e ? zahl(e.monate, 3) : ""}</Wert>
      <Wert>{e ? zahl(e.verbrauchHochgerechnetKwh) : ""}</Wert>
      <Zelle label="Autarkie in Prozent" wert={p.autarkieProzent} art={{ typ: "zahl", stellen: 2 }} ausrichtung="rechts"
        zustand={zustand(p.autarkieProzent === null)} gesperrt={gesperrt}
        onSave={(v) => speichern("Autarkie", zaehlerEingabe({ autarkieProzent: v as number | null }))} />
      <Wert>{e ? zahl(e.pvKwh, 1) : ""}</Wert>
      <Wert>{e ? zahl(e.netzKwh, 1) : ""}</Wert>
      <Zelle label="PV-Arbeitspreis in Cent je kWh" wert={ct(p.pvArbeitspreis)} art={{ typ: "zahl" }} ausrichtung="rechts"
        zustand={zustand(p.pvArbeitspreis === null)} gesperrt={gesperrt}
        onSave={(v) => speichern("PV-Preis", vertrag({ pvArbeitspreis: v === null ? undefined : (v as number) / 100, preiseAbweichend: true }))} />
      <Zelle label="Reststrompreis in Cent je kWh" wert={ct(p.reststrompreis)} art={{ typ: "zahl" }} ausrichtung="rechts"
        zustand={zustand(p.reststrompreis === null)} gesperrt={gesperrt}
        onSave={(v) => speichern("Reststrompreis", vertrag({ reststrompreis: v === null ? undefined : (v as number) / 100, preiseAbweichend: true }))} />
      <Zelle label="Grundgebühr in Euro je Monat" wert={p.grundgebuehr} art={{ typ: "zahl", stellen: 2 }} ausrichtung="rechts"
        zustand={zustand(p.grundgebuehr === null)} gesperrt={gesperrt}
        onSave={(v) => speichern("Grundgebühr", vertrag({ grundgebuehr: v === null ? undefined : (v as number), preiseAbweichend: true }))} />
      <Zelle label="Abschlag in Euro je Monat" wert={p.monatlicherAbschlag} art={{ typ: "zahl", stellen: 2 }} ausrichtung="rechts"
        zustand={zustand(p.monatlicherAbschlag === null)} gesperrt={gesperrt}
        onSave={(v) => speichern("Abschlag", vertrag({ monatlicherAbschlag: v as number | null, abschlagManuell: true }))} />
      <Zelle label="Anzahl gezahlter Abschläge" wert={p.abschlaegeAnzahl} art={{ typ: "zahl", stellen: 0 }} ausrichtung="rechts"
        zustand={zustand(false, p.abschlaegeUeberschrieben)} gesperrt={gesperrt}
        onSave={(v) => speichern("Anzahl Abschläge", zaehlerEingabe({ abschlaegeAnzahl: v as number | null }))} />
      <Wert>{e ? formatEuro(e.abschlaegeSumme) : ""}</Wert>
      <Wert>{e ? formatEuro(e.kostenGesamt) : ""}</Wert>
      <Wert className={e ? (e.saldo < 0 ? "text-danger" : "text-success") : undefined}>{e ? formatEuro(e.saldo) : ""}</Wert>
      <Wert>{e && e.neuerAbschlag !== null ? formatEuro(e.neuerAbschlag) : ""}</Wert>
      <td className={cn(zellenRahmen, "px-1")}>
        {!gesperrt && (
          <button
            type="button"
            aria-label={`Vertrag ${p.zaehlerBezeichnung} löschen`}
            onClick={() => {
              if (window.confirm(`Den Vertrag von „${p.zaehlerBezeichnung}“ löschen? Mieter und Zähler bleiben erhalten.`))
                void speichern("Vertrag löschen", () => api.stromvertraege.remove(projektId, p.vertragId));
            }}
            className="flex size-7 items-center justify-center rounded-full text-ink-muted hover:bg-danger-light hover:text-danger"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        )}
      </td>
    </tr>
  );
}

interface StandProps extends Omit<ZeileProps, "jahr"> {
  art: "Anfang" | "Ende";
  stichtag: string;
  stand: StandAmStichtag | null;
}

/**
 * Date and value of the reading that counts for a period boundary. A value without a reading saves one on the boundary;
 * a new date moves the reading. Yellow: the reading lies near, not on, the boundary.
 */
function StandZellen({ art, stichtag, stand, p, detail, projektId, gesperrt, speichern }: StandProps) {
  const name = art === "Anfang" ? "Anfangsstand" : "Endstand";
  const rueckwaerts = art === "Ende" && p.probleme.includes("stand_rueckwaerts");
  const vorhanden = stand && detail.zaehlerstaende.find((s) => s.zaehlerId === p.zaehlerId && s.datum === stand.datum);
  const save = (datum: string, wert: number) => api.abrechnung.saveStand(projektId, { zaehlerId: p.zaehlerId, datum, stand: wert });
  return (
    <>
      <Zelle
        label={`${name} Datum`}
        wert={stand?.datum ?? null}
        art={{ typ: "datum" }}
        platzhalter={new Date(`${stichtag}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC" })}
        zustand={zustand(!stand, !!stand && stand.datum !== stichtag)}
        gesperrt={gesperrt || !stand}
        onSave={(v) =>
          speichern(name, async () => {
            if (!stand || v === null) return;
            await save(String(v), stand.stand);
            if (vorhanden) await api.abrechnung.deleteStand(projektId, vorhanden.id);
          })
        }
      />
      <Zelle
        label={`${name} in kWh`}
        wert={stand?.stand ?? null}
        art={{ typ: "zahl" }}
        ausrichtung="rechts"
        platzhalter="fehlt"
        zustand={zustand(!stand || rueckwaerts)}
        gesperrt={gesperrt}
        onSave={(v) =>
          speichern(name, async () => {
            if (v === null) {
              if (vorhanden) await api.abrechnung.deleteStand(projektId, vorhanden.id);
              return;
            }
            await save(stand?.datum ?? stichtag, v as number);
          })
        }
      />
    </>
  );
}

/** A new row: a new Zähler with its tenant (optional) and a contract waiting for signature. */
function NeueZeile({ projektId, jahr, speichern }: { projektId: string; jahr: number; speichern: ZeileProps["speichern"] }) {
  const leer = { bezeichnung: "", nummer: "", vorname: "", nachname: "", von: `${jahr}-01-01` };
  const [z, setZ] = useState(leer);
  const [laeuft, setLaeuft] = useState(false);
  const feld = (key: keyof typeof leer, label: string, type = "text") => (
    <input
      aria-label={label}
      placeholder={label}
      type={type}
      value={z[key]}
      onChange={(e) => setZ({ ...z, [key]: e.target.value })}
      className="h-8 min-w-0 rounded-xs bg-surface px-2 text-[13px] shadow-[inset_0_0_0_1px_var(--line-strong)] placeholder:text-ink-muted"
    />
  );

  async function anlegen() {
    setLaeuft(true);
    await speichern("Neue Zeile", async () => {
      const zaehler = await api.zaehler.create(projektId, {
        bezeichnung: z.bezeichnung.trim(),
        bauart: null,
        zaehlernummerAlt: "",
        mieterstrom: true,
        art: null,
        zaehlernummerD4d: z.nummer.trim(),
        einbaudatum: "",
        lageZaehlerschrank: "",
        melo: "",
        malo: "",
      });
      const mieter =
        z.vorname.trim() && z.nachname.trim()
          ? await api.belegungen.create(projektId, zaehler.id, { vorname: z.vorname.trim(), nachname: z.nachname.trim(), email: "", rechnungsadresse: "", von: z.von })
          : null;
      await api.stromvertraege.create(projektId, { zaehlerId: zaehler.id, belegungId: mieter?.id ?? null, von: z.von, status: "wartet_auf_unterschrift" });
      setZ(leer);
    });
    setLaeuft(false);
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-grau px-2 py-2">
      <span className="text-[12px] font-medium uppercase tracking-[0.05em] text-ink-muted">Neue Zeile</span>
      {feld("bezeichnung", "Bezeichnung")}
      {feld("nummer", "Zählernummer")}
      {feld("vorname", "Vorname (leer: Vermieter)")}
      {feld("nachname", "Nachname")}
      {feld("von", "Vertragsbeginn", "date")}
      <Button size="sm" variant="dark" loading={laeuft} disabled={!z.bezeichnung.trim() || !z.von} onClick={anlegen}>
        <Plus className="size-4" aria-hidden /> Anlegen
      </Button>
    </div>
  );
}
