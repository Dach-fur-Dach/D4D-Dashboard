"use client";

import * as React from "react";
import type { z } from "zod";
import {
  belegungInputSchema,
  berechneAbschlag,
  stromvertragInputSchema,
  type BelegungInput,
  type StandardKonditionen,
  type StromvertragInput,
  type StromvertragStatus,
} from "@d4d/shared";
import { api, ApiError } from "@/lib/api";
import { cn, formatDecimal } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NumberField, SwitchField, TextField } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { hatMieter, zuCent, zuEuro, type ZaehlerZeile } from "./vertragsdaten";

type Partner = "mieter" | "eigentuemer";

interface Werte {
  partner: Partner;
  vorname: string;
  nachname: string;
  email: string;
  einzug: string;
  von: string;
  verbrauch: number | null;
  preiseAbweichend: boolean;
  pvCent: number | null;
  restCent: number | null;
  grundgebuehr: number | null;
  /** Only used while abschlagManuell is set; otherwise the calculated value applies. */
  abschlag: number | null;
  abschlagManuell: boolean;
}

interface Preisbasis {
  pvCent: number | null;
  restCent: number | null;
  grundgebuehr: number | null;
}

/** A running contract keeps the prices it copied; a new or deviating one falls back to today's standard conditions. */
function preisbasis(zeile: ZaehlerZeile, k: StandardKonditionen): Preisbasis {
  const quelle = zeile.vertrag && !zeile.vertrag.preiseAbweichend ? zeile.vertrag : k;
  return { pvCent: zuCent(quelle.pvArbeitspreis), restCent: zuCent(quelle.reststrompreis), grundgebuehr: quelle.grundgebuehr };
}

function startwerte(zeile: ZaehlerZeile, k: StandardKonditionen): Werte {
  const { vertrag: v, belegung: b } = zeile;
  const preise = v ? { pvCent: zuCent(v.pvArbeitspreis), restCent: zuCent(v.reststrompreis), grundgebuehr: v.grundgebuehr } : preisbasis(zeile, k);
  return {
    partner: hatMieter(zeile) ? "mieter" : "eigentuemer",
    vorname: b?.vorname ?? "",
    nachname: b?.nachname ?? "",
    email: b?.email ?? "",
    einzug: b?.von ?? "",
    von: v?.von ?? "",
    verbrauch: v?.verbrauchGeschaetztKwh ?? null,
    preiseAbweichend: v?.preiseAbweichend ?? false,
    ...preise,
    abschlag: v?.monatlicherAbschlag ?? null,
    abschlagManuell: v?.abschlagManuell ?? false,
  };
}

function berechne(w: Werte, pvAnteil: number | null): number | null {
  const pv = zuEuro(w.pvCent);
  const rest = zuEuro(w.restCent);
  if (w.verbrauch === null || pv === null || rest === null || w.grundgebuehr === null || pvAnteil === null) return null;
  try {
    return berechneAbschlag({ verbrauchKwh: w.verbrauch, pvArbeitspreis: pv, reststrompreis: rest, grundgebuehr: w.grundgebuehr, pvAnteil });
  } catch {
    return null;
  }
}

function ohne(fehler: Record<string, string>, key: string): Record<string, string> {
  if (!(key in fehler)) return fehler;
  const rest = { ...fehler };
  delete rest[key];
  return rest;
}

function fehlerAus(issues: Pick<z.ZodIssue, "path" | "message">[], umbenennen: Record<string, string> = {}): Record<string, string> {
  const fehler: Record<string, string> = {};
  for (const issue of issues) {
    const pfad = issue.path.join(".");
    const key = umbenennen[pfad] ?? pfad;
    if (!(key in fehler)) fehler[key] = issue.message;
  }
  return fehler;
}

/** Contract fields that sit on a differently named form field. */
const VERTRAG_FELD: Record<string, string> = {
  pvArbeitspreis: "pvCent",
  reststrompreis: "restCent",
  verbrauchGeschaetztKwh: "verbrauch",
  monatlicherAbschlag: "abschlag",
};

interface VertragEditorProps {
  projektId: string;
  zeile: ZaehlerZeile;
  konditionen: StandardKonditionen;
  /** Status for a contract that does not exist yet, for example picked in the table before the editor opened. */
  startStatus?: StromvertragStatus;
  /** Called after every write, also after a partial one, so the caller reloads its data. */
  onGeaendert: () => void;
  /** Called after a complete save, and by "Abbrechen". */
  onSchliessen?: () => void;
  /** Admins may delete a signed contract too; the API refuses that for a kunde. */
  unterschriebeneLoeschbar?: boolean;
}

/**
 * Creates or edits the contract of one meter, with its tenant. Used in onboarding step 3, under Abrechnung and under
 * Wohneinheiten, so every place edits a contract the same way.
 */
export function VertragEditor({ projektId, zeile, konditionen, startStatus, onGeaendert, onSchliessen, unterschriebeneLoeschbar = false }: VertragEditorProps) {
  const { push } = useToast();
  const [werte, setWerte] = React.useState(() => startwerte(zeile, konditionen));
  const [fehler, setFehler] = React.useState<Record<string, string>>({});
  const [speichert, setSpeichert] = React.useState(false);
  const [loescht, setLoescht] = React.useState(false);
  const neu = zeile.vertrag === null;
  const loeschbar = zeile.vertrag !== null && (unterschriebeneLoeschbar || zeile.vertrag.status !== "unterschrieben");

  const loeschen = async () => {
    if (!zeile.vertrag) return;
    if (!window.confirm(`Den Vertrag für ${zeile.zaehler.bezeichnung} löschen? Der Mieter bleibt erfasst.`)) return;
    setLoescht(true);
    try {
      await api.stromvertraege.remove(projektId, zeile.vertrag.id);
      push({ tone: "success", title: "Vertrag gelöscht" });
      onGeaendert();
      onSchliessen?.();
    } catch (err) {
      push({ tone: "danger", title: "Nicht gelöscht", description: err instanceof Error ? err.message : undefined });
    } finally {
      setLoescht(false);
    }
  };
  const berechnet = berechne(werte, konditionen.pvAnteilPrognose);
  const abschlag = werte.abschlagManuell ? werte.abschlag : berechnet;

  const setze = <K extends keyof Werte>(key: K, value: Werte[K]) => {
    setWerte((w) => ({ ...w, [key]: value }));
    setFehler((f) => ohne(f, key));
  };

  const abweichendUmschalten = (an: boolean) => {
    setWerte((w) => (an ? { ...w, preiseAbweichend: true } : { ...w, preiseAbweichend: false, ...preisbasis(zeile, konditionen) }));
  };

  const belegungEingabe = (): BelegungInput | null => {
    const r = belegungInputSchema.safeParse({
      vorname: werte.vorname,
      nachname: werte.nachname,
      email: werte.email,
      rechnungsadresse: zeile.belegung?.rechnungsadresse ?? "",
      von: werte.einzug,
    });
    if (r.success) return r.data;
    setFehler((f) => ({ ...f, ...fehlerAus(r.error.issues, { von: "einzug" }) }));
    return null;
  };

  const vertragEingabe = (): StromvertragInput | null => {
    const r = stromvertragInputSchema.safeParse({
      status: zeile.vertrag?.status ?? startStatus ?? "nicht_erstellt",
      von: werte.von,
      bis: zeile.vertrag?.bis ?? "",
      pvArbeitspreis: zuEuro(werte.pvCent),
      reststrompreis: zuEuro(werte.restCent),
      grundgebuehr: werte.grundgebuehr,
      verbrauchGeschaetztKwh: werte.verbrauch,
      monatlicherAbschlag: abschlag,
      abschlagManuell: werte.abschlagManuell,
      preiseAbweichend: werte.preiseAbweichend,
    });
    if (r.success) return r.data;
    setFehler((f) => ({ ...f, ...fehlerAus(r.error.issues, VERTRAG_FELD) }));
    return null;
  };

  const tenantGeaendert = (b: BelegungInput) =>
    zeile.belegung !== null &&
    (b.vorname !== (zeile.belegung.vorname ?? "") ||
      b.nachname !== (zeile.belegung.nachname ?? "") ||
      b.email !== (zeile.belegung.email ?? "") ||
      b.von !== (zeile.belegung.von ?? ""));

  const speichern = async (e: React.FormEvent) => {
    e.preventDefault();
    setFehler({});
    const mitMieter = werte.partner === "mieter";
    const belegung = mitMieter ? belegungEingabe() : null;
    const vertrag = vertragEingabe();
    if ((mitMieter && !belegung) || !vertrag) return;
    setSpeichert(true);
    let geschrieben = false;
    try {
      let belegungId = mitMieter ? (zeile.belegung?.id ?? null) : null;
      if (belegung && zeile.belegung && tenantGeaendert(belegung)) {
        await api.belegungen.update(projektId, zeile.belegung.id, belegung);
        geschrieben = true;
      }
      if (belegung && !zeile.belegung) {
        belegungId = (await api.belegungen.create(projektId, zeile.zaehler.id, belegung)).id;
        geschrieben = true;
      }
      if (zeile.vertrag) await api.stromvertraege.update(projektId, zeile.vertrag.id, vertrag);
      else await api.stromvertraege.create(projektId, { ...vertrag, zaehlerId: zeile.zaehler.id, belegungId });
      push({ tone: "success", title: neu ? "Vertrag angelegt" : "Vertrag gespeichert" });
      onGeaendert();
      onSchliessen?.();
    } catch (err) {
      if (err instanceof ApiError && err.issues) setFehler(fehlerAus(err.issues, VERTRAG_FELD));
      push({ tone: "danger", title: "Nicht gespeichert", description: err instanceof Error ? err.message : undefined });
      if (geschrieben) onGeaendert();
    } finally {
      setSpeichert(false);
    }
  };

  const preiseGesperrt = !werte.preiseAbweichend;

  return (
    <form onSubmit={speichern} noValidate className="@container space-y-7">
      {neu && (
        <Gruppe titel="Vertragspartner">
          <PartnerWahl value={werte.partner} onChange={(p) => setze("partner", p)} />
        </Gruppe>
      )}

      {werte.partner === "mieter" && (
        <Gruppe titel="Mieter">
          <div className="grid gap-4 @lg:grid-cols-2 @4xl:grid-cols-4">
            <TextField label="Vorname" value={werte.vorname} onChange={(v) => setze("vorname", v)} error={fehler.vorname} autoComplete="off" />
            <TextField label="Nachname" value={werte.nachname} onChange={(v) => setze("nachname", v)} error={fehler.nachname} autoComplete="off" />
            <TextField label="E-Mail (optional)" type="email" value={werte.email} onChange={(v) => setze("email", v)} error={fehler.email} autoComplete="off" />
            <TextField label="Einzug" type="date" value={werte.einzug} onChange={(v) => setze("einzug", v)} error={fehler.einzug} />
          </div>
        </Gruppe>
      )}

      <Gruppe titel="Vertrag">
        <div className="grid gap-4 @lg:grid-cols-2 @4xl:grid-cols-4">
          <TextField
            label="Vertragsbeginn"
            type="date"
            value={werte.von}
            onChange={(v) => setze("von", v)}
            error={fehler.von}
            hint="Leer lassen, solange er noch nicht feststeht."
          />
          <NumberField
            label="Geschätzter Verbrauch"
            suffix="kWh/Jahr"
            step="1"
            inputMode="numeric"
            value={werte.verbrauch}
            onChange={(v) => setze("verbrauch", v)}
            error={fehler.verbrauch}
            hint="Zum Beispiel aus der letzten Jahresabrechnung."
          />
        </div>
      </Gruppe>

      <Gruppe titel="Preise">
        <SwitchField
          label="Abweichende Preise"
          description={
            werte.preiseAbweichend
              ? "Dieser Vertrag erhält eigene Preise."
              : neu
                ? "Der Vertrag übernimmt die Standardkonditionen von Dach für Dach."
                : "Der Vertrag behält die Preise, die bei seiner Anlage galten."
          }
          checked={werte.preiseAbweichend}
          onChange={abweichendUmschalten}
        />
        <div className="mt-4 grid gap-4 @lg:grid-cols-3 @4xl:grid-cols-4">
          <NumberField label="PV-Arbeitspreis" suffix="ct/kWh" value={werte.pvCent} onChange={(v) => setze("pvCent", v)} error={fehler.pvCent} disabled={preiseGesperrt} />
          <NumberField label="Reststrompreis" suffix="ct/kWh" value={werte.restCent} onChange={(v) => setze("restCent", v)} error={fehler.restCent} disabled={preiseGesperrt} />
          <NumberField label="Grundgebühr" suffix="€/Monat" value={werte.grundgebuehr} onChange={(v) => setze("grundgebuehr", v)} error={fehler.grundgebuehr} disabled={preiseGesperrt} />
        </div>
      </Gruppe>

      <Gruppe titel="Monatlicher Abschlag">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <NumberField
            label="Abschlag"
            suffix="€/Monat"
            className="w-full sm:w-64"
            value={abschlag}
            onChange={(v) => setWerte((w) => ({ ...w, abschlag: v, abschlagManuell: true }))}
            error={fehler.abschlag}
          />
          {werte.abschlagManuell && berechnet !== null && (
            <Button type="button" variant="quiet" size="sm" onClick={() => setze("abschlagManuell", false)}>
              Berechneten Wert übernehmen ({formatDecimal(berechnet)} €)
            </Button>
          )}
        </div>
        <AbschlagHinweis manuell={werte.abschlagManuell} berechnet={berechnet} pvAnteil={konditionen.pvAnteilPrognose} />
      </Gruppe>

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        <Button type="submit" variant="dark" loading={speichert}>
          {neu ? "Vertrag anlegen" : "Speichern"}
        </Button>
        {onSchliessen && (
          <Button type="button" variant="quiet" onClick={onSchliessen}>
            Abbrechen
          </Button>
        )}
        {loeschbar && (
          <Button type="button" variant="ghost" className="ml-auto text-danger" loading={loescht} onClick={() => void loeschen()}>
            Vertrag löschen
          </Button>
        )}
      </div>
    </form>
  );
}

function Gruppe({ titel, children }: { titel: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-3 text-[13px] font-medium uppercase tracking-[0.06em] text-ink-muted">{titel}</legend>
      {children}
    </fieldset>
  );
}

const PARTNER: { value: Partner; label: string; hint: string }[] = [
  { value: "mieter", label: "Mieter", hint: "Wohnung mit Mietpartei" },
  { value: "eigentuemer", label: "Eigentümer", hint: "z. B. Allgemeinstrom, Wärmepumpe" },
];

function PartnerWahl({ value, onChange }: { value: Partner; onChange: (p: Partner) => void }) {
  const name = React.useId();
  return (
    <div role="radiogroup" aria-label="Vertragspartner" className="flex flex-wrap gap-3">
      {PARTNER.map((p) => (
        <label
          key={p.value}
          className={cn(
            "flex cursor-pointer items-start gap-3 rounded-sm bg-surface px-4 py-3 shadow-[inset_0_0_0_1px_var(--line)] has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink",
            value === p.value && "shadow-[inset_0_0_0_1.5px_var(--ink)]",
          )}
        >
          <input type="radio" name={name} value={p.value} checked={value === p.value} onChange={() => onChange(p.value)} className="mt-1 accent-ink" />
          <span>
            <span className="block text-[15px] font-medium leading-6">{p.label}</span>
            <span className="block text-[13px] leading-[18px] text-ink-muted">{p.hint}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

function AbschlagHinweis({ manuell, berechnet, pvAnteil }: { manuell: boolean; berechnet: number | null; pvAnteil: number | null }) {
  const text =
    pvAnteil === null
      ? "Dach für Dach hinterlegt noch den PV-Anteil aus Ihrer Wirtschaftlichkeitsrechnung. Bis dahin tragen Sie den Abschlag selbst ein."
      : berechnet === null
        ? "Mit Verbrauch und Preisen berechnen wir den Abschlag automatisch."
        : manuell
          ? "Sie haben den Abschlag selbst festgelegt."
          : `Berechnet aus Grundgebühr, Verbrauch und Preisen bei ${Math.round(pvAnteil * 100)} % PV-Anteil, auf volle Euro aufgerundet. Sie können ihn anpassen.`;
  return <p className="mt-2 max-w-[80ch] text-[13px] leading-[18px] text-ink-muted">{text}</p>;
}
