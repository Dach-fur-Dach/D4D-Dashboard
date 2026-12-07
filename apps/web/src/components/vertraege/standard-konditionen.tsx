"use client";

import * as React from "react";
import { standardKonditionenSchema, type StandardKonditionen } from "@d4d/shared";
import { api } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NumberField, SwitchField } from "@/components/ui/fields";
import { StepSection } from "@/components/ui/step-section";
import { useToast } from "@/components/ui/toast";
import { Kennzahl } from "./kennzahl";
import { formatCent, formatEuro, uebernommenText, zuCent, zuEuro } from "./vertragsdaten";

interface Entwurf {
  pvCent: number | null;
  restCent: number | null;
  grundgebuehr: number | null;
}

const ausKonditionen = (k: StandardKonditionen): Entwurf => ({
  pvCent: zuCent(k.pvArbeitspreis),
  restCent: zuCent(k.reststrompreis),
  grundgebuehr: k.grundgebuehr,
});

const FELD: Record<string, keyof Entwurf> = { pvArbeitspreis: "pvCent", reststrompreis: "restCent", grundgebuehr: "grundgebuehr" };

/** The Projekt's standard conditions at the top of step 3: D4D's recommendation, which the landlord may accept or change. */
export function StandardKonditionenSection({
  projektId,
  konditionen,
  onGespeichert,
}: {
  projektId: string;
  konditionen: StandardKonditionen;
  onGespeichert: () => void;
}) {
  const { push } = useToast();
  const [entwurf, setEntwurf] = React.useState<Entwurf | null>(null);
  const [fehler, setFehler] = React.useState<Partial<Record<keyof Entwurf, string>>>({});
  const [speichert, setSpeichert] = React.useState(false);
  const [fuerAlle, setFuerAlle] = React.useState(false);
  const leer = konditionen.pvArbeitspreis === null && konditionen.reststrompreis === null && konditionen.grundgebuehr === null;

  const speichern = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entwurf) return;
    const r = standardKonditionenSchema.safeParse({
      pvArbeitspreis: zuEuro(entwurf.pvCent),
      reststrompreis: zuEuro(entwurf.restCent),
      grundgebuehr: entwurf.grundgebuehr,
    });
    if (!r.success) {
      const next: Partial<Record<keyof Entwurf, string>> = {};
      for (const i of r.error.issues) next[FELD[String(i.path[0])]] ??= i.message;
      setFehler(next);
      return;
    }
    setSpeichert(true);
    try {
      await api.konditionen.save(projektId, r.data);
      const uebernommen = fuerAlle ? await api.konditionen.uebernehmen(projektId) : undefined;
      push({ tone: "success", title: "Standardkonditionen gespeichert", description: uebernommenText(uebernommen) });
      setEntwurf(null);
      setFuerAlle(false);
      onGespeichert();
    } catch (err) {
      push({ tone: "danger", title: "Nicht gespeichert", description: err instanceof Error ? err.message : undefined });
    } finally {
      setSpeichert(false);
    }
  };

  const setze = (key: keyof Entwurf, v: number | null) => {
    setEntwurf((d) => (d ? { ...d, [key]: v } : d));
    setFehler((f) => ({ ...f, [key]: undefined }));
  };

  return (
    <StepSection
      title="Standardkonditionen"
      description={
        <>
          <Badge tone="default" className="mb-2">
            Empfehlung von Dach für Dach
          </Badge>
          <p>
            Diese Preise hat Dach für Dach aus Ihrer Wirtschaftlichkeitsrechnung übernommen. Sie können sie so übernehmen oder anpassen. Neue Verträge
            übernehmen die Werte beim Anlegen. Bestehende Verträge ändern sich nur, wenn Sie das beim Speichern wählen.
          </p>
        </>
      }
      actions={
        !entwurf && (
          <Button variant="ghost" size="sm" onClick={() => setEntwurf(ausKonditionen(konditionen))}>
            Konditionen anpassen
          </Button>
        )
      }
    >
      {entwurf ? (
        <form onSubmit={speichern} noValidate className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3 xl:max-w-[960px]">
            <NumberField label="PV-Arbeitspreis" suffix="ct/kWh" value={entwurf.pvCent} onChange={(v) => setze("pvCent", v)} error={fehler.pvCent} />
            <NumberField label="Reststrompreis" suffix="ct/kWh" value={entwurf.restCent} onChange={(v) => setze("restCent", v)} error={fehler.restCent} />
            <NumberField label="Grundgebühr" suffix="€/Monat" value={entwurf.grundgebuehr} onChange={(v) => setze("grundgebuehr", v)} error={fehler.grundgebuehr} />
          </div>
          <SwitchField
            label="Für alle laufenden Verträge übernehmen"
            description="Setzt die Preise in jedem laufenden Vertrag ohne abweichende Preise neu und berechnet den Abschlag neu, wenn er nicht von Hand eingetragen ist."
            checked={fuerAlle}
            onChange={setFuerAlle}
          />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" variant="dark" loading={speichert}>
              Speichern
            </Button>
            <Button
              type="button"
              variant="quiet"
              onClick={() => {
                setEntwurf(null);
                setFuerAlle(false);
              }}
            >
              Abbrechen
            </Button>
          </div>
        </form>
      ) : leer ? (
        <p className="text-[15px] leading-6 text-ink-muted">Dach für Dach trägt die Standardkonditionen ein, sobald Ihre Wirtschaftlichkeitsrechnung vorliegt.</p>
      ) : (
        <dl className="grid divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0 xl:max-w-[960px]">
          <Kennzahl label="PV-Arbeitspreis" wert={formatCent(konditionen.pvArbeitspreis)} />
          <Kennzahl label="Reststrompreis" wert={formatCent(konditionen.reststrompreis)} />
          <Kennzahl label="Grundgebühr" wert={konditionen.grundgebuehr === null ? "–" : `${formatEuro(konditionen.grundgebuehr)} / Monat`} />
        </dl>
      )}
    </StepSection>
  );
}
