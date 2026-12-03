"use client";

import { useState } from "react";
import { Calculator } from "lucide-react";
import { berechneAbschlag, standardKonditionenAdminSchema, type StandardKonditionen } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { NumberField } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { ErrorState, LoadingBlocks } from "@/components/page-state";
import { AdminPanel, NurIntern } from "./admin-panel";
import { anteilFromProzent, centFromEur, eurFromCent, prozentFromAnteil } from "./preis-format";

interface Werte {
  pvCent: number | null;
  restCent: number | null;
  grundgebuehr: number | null;
  pvProzent: number | null;
}

type Fehler = Partial<Record<keyof Werte, string>>;

const BEISPIEL_KWH = 2500;

const PFAD_ZU_FELD: Record<string, keyof Werte> = {
  pvArbeitspreis: "pvCent",
  reststrompreis: "restCent",
  grundgebuehr: "grundgebuehr",
  pvAnteilPrognose: "pvProzent",
};

function toWerte(k: StandardKonditionen): Werte {
  return {
    pvCent: k.pvArbeitspreis === null ? null : centFromEur(k.pvArbeitspreis),
    restCent: k.reststrompreis === null ? null : centFromEur(k.reststrompreis),
    grundgebuehr: k.grundgebuehr,
    pvProzent: k.pvAnteilPrognose === null ? null : prozentFromAnteil(k.pvAnteilPrognose),
  };
}

function toInput(w: Werte) {
  return {
    pvArbeitspreis: w.pvCent === null ? null : eurFromCent(w.pvCent),
    reststrompreis: w.restCent === null ? null : eurFromCent(w.restCent),
    grundgebuehr: w.grundgebuehr,
    pvAnteilPrognose: w.pvProzent === null ? null : anteilFromProzent(w.pvProzent),
  };
}

/** The shared schema speaks EUR and shares; this form shows ct and percent, so its range messages are rewritten. */
function fehlerText(feld: keyof Werte, message: string) {
  if ((feld === "pvCent" || feld === "restCent") && message.includes("Cent")) return "Höchstens 200 ct/kWh";
  if (feld === "pvProzent" && message.includes("zwischen")) return "Anteil zwischen 0 und 100 % angeben";
  return message;
}

function beispielAbschlag(w: Werte) {
  const input = toInput(w);
  if (Object.values(input).some((v) => v === null)) return null;
  try {
    return berechneAbschlag({
      verbrauchKwh: BEISPIEL_KWH,
      pvArbeitspreis: input.pvArbeitspreis as number,
      reststrompreis: input.reststrompreis as number,
      grundgebuehr: input.grundgebuehr as number,
      pvAnteil: input.pvAnteilPrognose as number,
    });
  } catch {
    return null;
  }
}

/** Admin only: the standard conditions are D4D's recommendation from the Wirtschaftlichkeitsrechnung. */
export function KonditionenSection({ projektId }: { projektId: string }) {
  const { data, error, loading, reload } = useAsync(() => api.konditionen.get(projektId), [projektId]);
  return (
    <AdminPanel
      id="konditionen"
      icon={Calculator}
      title="Standardkonditionen"
      description="Aus der Wirtschaftlichkeitsrechnung des Angebots. Sie sind die Empfehlung von Dach für Dach und die Vorgabe für neue Stromverträge. Bestehende Verträge behalten ihre Werte."
    >
      {loading && !data && <LoadingBlocks rows={1} />}
      {error && !data && <ErrorState message={error.message} onRetry={reload} />}
      {data && <KonditionenForm projektId={projektId} konditionen={data} />}
    </AdminPanel>
  );
}

function KonditionenForm({ projektId, konditionen }: { projektId: string; konditionen: StandardKonditionen }) {
  const toast = useToast();
  const [gespeichert, setGespeichert] = useState(() => toWerte(konditionen));
  const [werte, setWerte] = useState(gespeichert);
  const [fehler, setFehler] = useState<Fehler>({});
  const [saving, setSaving] = useState(false);

  const dirty = JSON.stringify(werte) !== JSON.stringify(gespeichert);
  const beispiel = beispielAbschlag(werte);

  function set(feld: keyof Werte, v: number | null) {
    setWerte((w) => ({ ...w, [feld]: v }));
    setFehler(({ [feld]: _weg, ...rest }) => rest);
  }

  async function save() {
    const parsed = standardKonditionenAdminSchema.safeParse(toInput(werte));
    if (!parsed.success) {
      const neu: Fehler = {};
      for (const issue of parsed.error.issues) {
        const feld = PFAD_ZU_FELD[String(issue.path[0])];
        if (feld && !neu[feld]) neu[feld] = fehlerText(feld, issue.message);
      }
      setFehler(neu);
      return;
    }
    setSaving(true);
    try {
      const k = await api.konditionen.save(projektId, parsed.data);
      const neu = toWerte(k);
      setGespeichert(neu);
      setWerte(neu);
      toast.push({ tone: "success", title: "Standardkonditionen gespeichert" });
    } catch (e) {
      toast.push({ tone: "danger", title: "Nicht gespeichert", description: e instanceof Error ? e.message : undefined });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2 2xl:grid-cols-4">
        <NumberField label="PV-Arbeitspreis" suffix="ct/kWh" value={werte.pvCent} onChange={(v) => set("pvCent", v)} error={fehler.pvCent} />
        <NumberField label="Reststrompreis" suffix="ct/kWh" value={werte.restCent} onChange={(v) => set("restCent", v)} error={fehler.restCent} />
        <NumberField label="Grundgebühr" suffix="€/Monat" value={werte.grundgebuehr} onChange={(v) => set("grundgebuehr", v)} error={fehler.grundgebuehr} />
        <NumberField
          label="PV-Anteil Prognose"
          suffix="%"
          step="0.1"
          max={100}
          value={werte.pvProzent}
          onChange={(v) => set("pvProzent", v)}
          error={fehler.pvProzent}
          hint={<NurIntern />}
        />
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
        <p className="max-w-[80ch] text-[14px] leading-[22px] text-ink-muted" aria-live="polite">
          {beispiel === null
            ? "Sind alle vier Werte gesetzt, zeigt diese Zeile einen Beispiel-Abschlag."
            : `Beispiel: ${BEISPIEL_KWH.toLocaleString("de-DE")} kWh im Jahr ergeben einen Abschlag von ${beispiel} € pro Monat.`}
        </p>
        <Button type="submit" variant="dark" loading={saving} disabled={!dirty}>
          Speichern
        </Button>
      </div>
    </form>
  );
}
