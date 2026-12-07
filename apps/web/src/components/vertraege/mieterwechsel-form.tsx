"use client";

import * as React from "react";
import { mieterwechselSchema, type Belegung } from "@d4d/shared";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { mieterName } from "./vertragsdaten";

const LEER = { bis: "", vorname: "", nachname: "", email: "", von: "" };
type Werte = typeof LEER;

/** Map schema paths ("bis", "neu.vorname") onto the flat form fields. */
const feldName = (path: (string | number)[]) => String(path[path.length - 1]) as keyof Werte;

/**
 * Tenant change on one meter: the current tenancy and its contract end on the move-out date, the new tenant gets a new
 * contract with the standard conditions. Nothing is deleted; the history stays visible.
 */
export function MieterwechselForm({
  projektId,
  zaehlerId,
  bisherig,
  onGewechselt,
  onAbbrechen,
}: {
  projektId: string;
  zaehlerId: string;
  bisherig: Belegung;
  onGewechselt: () => void;
  onAbbrechen: () => void;
}) {
  const { push } = useToast();
  const [werte, setWerte] = React.useState<Werte>(LEER);
  const [fehler, setFehler] = React.useState<Partial<Record<keyof Werte, string>>>({});
  const [speichert, setSpeichert] = React.useState(false);

  const setze = (key: keyof Werte) => (v: string) => {
    setWerte((w) => ({ ...w, [key]: v }));
    setFehler((f) => ({ ...f, [key]: undefined }));
  };

  const absenden = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = mieterwechselSchema.safeParse({
      bis: werte.bis,
      neu: { vorname: werte.vorname, nachname: werte.nachname, email: werte.email, rechnungsadresse: "", von: werte.von },
    });
    if (!r.success) {
      const next: Partial<Record<keyof Werte, string>> = {};
      for (const i of r.error.issues) next[feldName(i.path)] ??= i.message;
      setFehler(next);
      return;
    }
    setSpeichert(true);
    try {
      await api.belegungen.mieterwechsel(projektId, zaehlerId, r.data);
      push({ tone: "success", title: "Mieterwechsel gespeichert", description: "Prüfen Sie jetzt Verbrauch und Abschlag des neuen Vertrags." });
      onGewechselt();
    } catch (err) {
      push({ tone: "danger", title: "Mieterwechsel nicht gespeichert", description: err instanceof Error ? err.message : undefined });
    } finally {
      setSpeichert(false);
    }
  };

  return (
    <form onSubmit={absenden} noValidate className="@container space-y-6">
      <div>
        <p className="text-[15px] font-medium leading-6">Mieterwechsel</p>
        <p className="mt-1 max-w-[80ch] text-[14px] leading-[22px] text-ink-muted">
          {mieterName(bisherig)}
          {bisherig.von ? ` wohnt hier seit ${formatDate(bisherig.von)}` : ""}. Mit dem Auszug enden Mietverhältnis und Stromvertrag. Der neue Vertrag
          übernimmt die Standardkonditionen von Dach für Dach; Verbrauch und Abschlag prüfen Sie danach.
        </p>
      </div>
      <div className="grid gap-4 @lg:grid-cols-2 @4xl:grid-cols-5">
        <TextField label="Auszug bisheriger Mieter" type="date" value={werte.bis} onChange={setze("bis")} error={fehler.bis} />
        <TextField label="Vorname neuer Mieter" value={werte.vorname} onChange={setze("vorname")} error={fehler.vorname} autoComplete="off" />
        <TextField label="Nachname neuer Mieter" value={werte.nachname} onChange={setze("nachname")} error={fehler.nachname} autoComplete="off" />
        <TextField label="E-Mail (optional)" type="email" value={werte.email} onChange={setze("email")} error={fehler.email} autoComplete="off" />
        <TextField label="Einzug neuer Mieter" type="date" value={werte.von} onChange={setze("von")} error={fehler.von} />
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        <Button type="submit" variant="dark" loading={speichert}>
          Mieterwechsel speichern
        </Button>
        <Button type="button" variant="quiet" onClick={onAbbrechen}>
          Abbrechen
        </Button>
      </div>
    </form>
  );
}
