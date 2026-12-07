"use client";

import { useState } from "react";
import { PlugZap } from "lucide-react";
import { MESSSTELLENBETREIBER_ARTEN, MESSSTELLENBETREIBER_LABEL, netzdatenSchema, type MessstellenbetreiberArt, type Netzdaten } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { SelectField, SwitchField, TextField } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { ErrorState, LoadingBlocks } from "@/components/page-state";
import { AdminPanel, NurIntern } from "./admin-panel";

/** Form state: every text as a string, "" for unset. */
interface Werte {
  netzbetreiber: string;
  messstellenbetreiber: string;
  startdatum: string;
  reststromAnbieter: string;
  reststromTarif: string;
  unterschriftAuftrag: boolean;
}

type Fehler = Partial<Record<keyof Werte, string>>;

const MSB_OPTIONEN = MESSSTELLENBETREIBER_ARTEN.map((a) => MESSSTELLENBETREIBER_LABEL[a]);
const msbAusLabel = (label: string) => MESSSTELLENBETREIBER_ARTEN.find((a) => MESSSTELLENBETREIBER_LABEL[a] === label) ?? null;

function toWerte(n: Netzdaten): Werte {
  return {
    netzbetreiber: n.netzbetreiber ?? "",
    messstellenbetreiber: n.messstellenbetreiber ? MESSSTELLENBETREIBER_LABEL[n.messstellenbetreiber] : "",
    startdatum: n.startdatum ?? "",
    reststromAnbieter: n.reststromAnbieter ?? "",
    reststromTarif: n.reststromTarif ?? "",
    unterschriftAuftrag: n.unterschriftAuftrag,
  };
}

function toInput(w: Werte) {
  return {
    netzbetreiber: w.netzbetreiber,
    messstellenbetreiber: msbAusLabel(w.messstellenbetreiber) satisfies MessstellenbetreiberArt | null,
    startdatum: w.startdatum === "" ? null : w.startdatum,
    reststromAnbieter: w.reststromAnbieter,
    reststromTarif: w.reststromTarif,
    unterschriftAuftrag: w.unterschriftAuftrag,
  };
}

/** Admin only: the Projekt fields three readiness checks read and no other form edits. */
export function NetzdatenSection({ projektId, onChanged }: { projektId: string; onChanged: () => void }) {
  const { data, error, loading, reload } = useAsync(() => api.netzdaten.get(projektId), [projektId]);
  return (
    <AdminPanel
      id="netzdaten"
      icon={PlugZap}
      title="Netz, Messung und Reststrom"
      description={
        <>
          Angaben aus dem Auftrag, die für die Abrechnung nötig sind. <NurIntern />
        </>
      }
    >
      {loading && !data && <LoadingBlocks rows={1} />}
      {error && !data && <ErrorState message={error.message} onRetry={reload} />}
      {data && <NetzdatenForm projektId={projektId} netzdaten={data} onChanged={onChanged} />}
    </AdminPanel>
  );
}

function NetzdatenForm({ projektId, netzdaten, onChanged }: { projektId: string; netzdaten: Netzdaten; onChanged: () => void }) {
  const toast = useToast();
  const [gespeichert, setGespeichert] = useState(() => toWerte(netzdaten));
  const [werte, setWerte] = useState(gespeichert);
  const [fehler, setFehler] = useState<Fehler>({});
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(werte) !== JSON.stringify(gespeichert);

  function set<K extends keyof Werte>(feld: K, v: Werte[K]) {
    setWerte((w) => ({ ...w, [feld]: v }));
    setFehler(({ [feld]: _weg, ...rest }) => rest);
  }

  async function save() {
    const parsed = netzdatenSchema.safeParse(toInput(werte));
    if (!parsed.success) {
      const neu: Fehler = {};
      for (const issue of parsed.error.issues) neu[issue.path[0] as keyof Werte] ??= issue.message;
      setFehler(neu);
      return;
    }
    setSaving(true);
    try {
      const neu = toWerte(await api.netzdaten.save(projektId, parsed.data));
      setGespeichert(neu);
      setWerte(neu);
      toast.push({ tone: "success", title: "Angaben gespeichert" });
      onChanged();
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
      <div className="grid gap-5 sm:grid-cols-2 2xl:grid-cols-3">
        <TextField label="Netzbetreiber" value={werte.netzbetreiber} onChange={(v) => set("netzbetreiber", v)} error={fehler.netzbetreiber} />
        <SelectField
          label="Messstellenbetreiber"
          value={werte.messstellenbetreiber}
          placeholder="Nicht gesetzt"
          options={MSB_OPTIONEN}
          onChange={(v) => set("messstellenbetreiber", v)}
          error={fehler.messstellenbetreiber}
        />
        <TextField label="Startdatum" type="date" value={werte.startdatum} onChange={(v) => set("startdatum", v)} error={fehler.startdatum} />
        <TextField label="Reststromanbieter" value={werte.reststromAnbieter} onChange={(v) => set("reststromAnbieter", v)} error={fehler.reststromAnbieter} />
        <TextField label="Reststromtarif" value={werte.reststromTarif} onChange={(v) => set("reststromTarif", v)} error={fehler.reststromTarif} />
      </div>
      <div className="mt-5">
        <SwitchField
          label="Auftrag unterschrieben"
          description="Der Vermieter hat den Auftrag an Dach für Dach unterschrieben."
          checked={werte.unterschriftAuftrag}
          onChange={(v) => set("unterschriftAuftrag", v)}
        />
      </div>
      <div className="mt-6 flex justify-end border-t border-line pt-5">
        <Button type="submit" variant="dark" loading={saving} disabled={!dirty}>
          Speichern
        </Button>
      </div>
    </form>
  );
}
