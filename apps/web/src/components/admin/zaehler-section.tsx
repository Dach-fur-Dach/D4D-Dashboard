"use client";

import { useState } from "react";
import { Gauge, Plus, Trash2 } from "lucide-react";
import {
  ZAEHLER_ART_KEYS,
  ZAEHLER_BAUARTEN,
  ZAEHLER_BAUART_LABEL,
  zaehlerAdminInputSchema,
  type Belegung,
  type ZaehlerArtKey,
  type ZaehlerBauart,
  type ZaehlerDaten,
} from "@d4d/shared";
import { api } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ExpandableRow, Table, TBody, TCell, TH, THead } from "@/components/ui/data-table";
import { SelectField, TextField } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { AdminPanel, NurIntern } from "./admin-panel";
import { mieterName } from "@/components/vertraege/vertragsdaten";

const ZAEHLER_ART_LABEL: Record<ZaehlerArtKey, string> = {
  unterzaehler: "Unterzähler",
  allgemeinstrom: "Allgemeinstrom",
  waermepumpe: "Wärmepumpe",
  pv_erzeugung: "PV-Erzeugung",
  summenzaehler: "Summenzähler",
};

interface Formular {
  bezeichnung: string;
  bauart: ZaehlerBauart | "";
  zaehlernummerAlt: string;
  mieterstrom: boolean;
  art: ZaehlerArtKey | "";
  zaehlernummerD4d: string;
  einbaudatum: string;
  lageZaehlerschrank: string;
  melo: string;
  malo: string;
}

const LEER: Formular = {
  bezeichnung: "",
  bauart: "",
  zaehlernummerAlt: "",
  mieterstrom: true,
  art: "",
  zaehlernummerD4d: "",
  einbaudatum: "",
  lageZaehlerschrank: "",
  melo: "",
  malo: "",
};

function toFormular(z: ZaehlerDaten): Formular {
  return {
    bezeichnung: z.bezeichnung,
    bauart: z.bauart ?? "",
    zaehlernummerAlt: z.zaehlernummerAlt ?? "",
    mieterstrom: z.mieterstrom,
    art: z.art ?? "",
    zaehlernummerD4d: z.zaehlernummerD4d ?? "",
    einbaudatum: z.einbaudatum ?? "",
    lageZaehlerschrank: z.lageZaehlerschrank ?? "",
    melo: z.melo ?? "",
    malo: z.malo ?? "",
  };
}

const labelOf = <K extends string>(map: Record<K, string>, key: K | "") => (key === "" ? "" : map[key]);
const keyOf = <K extends string>(map: Record<K, string>, keys: readonly K[], label: string): K | "" => keys.find((k) => map[k] === label) ?? "";

interface Props {
  projektId: string;
  zaehler: ZaehlerDaten[];
  belegungen: Belegung[];
  onChanged: () => void;
}

/** Admin only: every meter of the Projekt with the landlord's fields and the internal ones (Art, D4D number, MeLo, MaLo). */
export function ZaehlerSection({ projektId, zaehler, belegungen, onChanged }: Props) {
  const [offen, setOffen] = useState<string | null>(null);
  const [neu, setNeu] = useState(false);
  const mieterVon = (zaehlerId: string) => belegungen.find((b) => b.zaehlerId === zaehlerId && b.bis === null);

  return (
    <AdminPanel
      id="zaehler"
      icon={Gauge}
      title="Zähler"
      description="Bezeichnung, Bauart, alte Zählernummer und Mieterstrom-Teilnahme pflegt der Vermieter in Schritt 2. Art, D4D-Nummer, MeLo und MaLo sind nur für Dach für Dach sichtbar."
      actions={
        !neu && (
          <Button variant="ghost" size="sm" onClick={() => setNeu(true)}>
            <Plus className="size-4" aria-hidden /> Zähler hinzufügen
          </Button>
        )
      }
    >
      {neu && (
        <div className="mb-6 rounded-md bg-surface-grau p-4 md:p-5">
          <h3 className="mb-4 text-[17px] font-medium leading-6">Neuer Zähler</h3>
          <ZaehlerFormular
            projektId={projektId}
            start={LEER}
            onDone={() => {
              setNeu(false);
              onChanged();
            }}
            onCancel={() => setNeu(false)}
          />
        </div>
      )}
      {zaehler.length === 0 ? (
        <p className="py-6 text-center text-[15px] text-ink-muted">Noch keine Zähler erfasst.</p>
      ) : (
        <Table caption="Zähler des Projekts">
          <THead>
            <TH>Bezeichnung</TH>
            <TH>Mieter</TH>
            <TH className="@max-4xl:md:hidden">Bauart</TH>
            <TH className="@max-4xl:md:hidden">Zählernummer alt</TH>
            <TH>D4D-Nummer</TH>
            <TH className="@max-4xl:md:hidden">Art (intern)</TH>
            <TH>Mieterstrom</TH>
            <TH />
          </THead>
          <TBody>
            {zaehler.map((z) => {
              const mieter = mieterVon(z.id);
              return (
                <ExpandableRow
                  key={z.id}
                  open={offen === z.id}
                  onOpenChange={(o) => setOffen(o ? z.id : null)}
                  toggleLabel={`${z.bezeichnung} bearbeiten`}
                  colSpan={8}
                  summary={
                    <>
                      <TCell className="font-medium">{z.bezeichnung}</TCell>
                      <TCell label="Mieter">{mieter ? mieterName(mieter) : <span className="text-ink-muted">Kein Mieter</span>}</TCell>
                      <TCell label="Bauart" className="@max-4xl:md:hidden">{z.bauart ? ZAEHLER_BAUART_LABEL[z.bauart] : <span className="text-ink-muted">–</span>}</TCell>
                      <TCell label="Zählernummer alt" className="tabular-nums @max-4xl:md:hidden">{z.zaehlernummerAlt ?? <span className="text-ink-muted">–</span>}</TCell>
                      <TCell label="D4D-Nummer" className="tabular-nums">{z.zaehlernummerD4d ?? <span className="text-ink-muted">–</span>}</TCell>
                      <TCell label="Art (intern)" className="@max-4xl:md:hidden">{z.art ? ZAEHLER_ART_LABEL[z.art] : <span className="text-ink-muted">–</span>}</TCell>
                      <TCell label="Mieterstrom">{z.mieterstrom ? <Badge tone="success">Ja</Badge> : <Badge tone="muted">Nein</Badge>}</TCell>
                    </>
                  }
                >
                  <ZaehlerFormular
                    projektId={projektId}
                    zaehlerId={z.id}
                    start={toFormular(z)}
                    onDone={() => {
                      setOffen(null);
                      onChanged();
                    }}
                    onCancel={() => setOffen(null)}
                  />
                </ExpandableRow>
              );
            })}
          </TBody>
        </Table>
      )}
    </AdminPanel>
  );
}

interface FormularProps {
  projektId: string;
  /** Missing for a new meter. */
  zaehlerId?: string;
  start: Formular;
  onDone: () => void;
  onCancel: () => void;
}

function ZaehlerFormular({ projektId, zaehlerId, start, onDone, onCancel }: FormularProps) {
  const toast = useToast();
  const [f, setF] = useState(start);
  const [fehler, setFehler] = useState<Partial<Record<keyof Formular, string>>>({});
  const [saving, setSaving] = useState(false);

  function set<K extends keyof Formular>(key: K, v: Formular[K]) {
    setF((cur) => ({ ...cur, [key]: v }));
    setFehler(({ [key]: _weg, ...rest }) => rest);
  }

  async function save() {
    const parsed = zaehlerAdminInputSchema.safeParse({ ...f, bauart: f.bauart || null, art: f.art || null });
    if (!parsed.success) {
      const neu: Partial<Record<keyof Formular, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]) as keyof Formular;
        neu[key] ??= issue.message;
      }
      setFehler(neu);
      return;
    }
    setSaving(true);
    try {
      if (zaehlerId) await api.zaehler.update(projektId, zaehlerId, parsed.data);
      else await api.zaehler.create(projektId, parsed.data);
      toast.push({ tone: "success", title: zaehlerId ? "Zähler gespeichert" : "Zähler angelegt", description: parsed.data.bezeichnung });
      onDone();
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
      className="@container space-y-6"
    >
      <fieldset className="grid gap-5 @lg:grid-cols-2 @4xl:grid-cols-4">
        <legend className="mb-3 text-[12px] font-medium uppercase tracking-[0.08em] text-brand-ink">Angaben des Vermieters</legend>
        <TextField label="Bezeichnung" value={f.bezeichnung} onChange={(v) => set("bezeichnung", v)} error={fehler.bezeichnung} placeholder="z. B. Whg 1, Allgemeinstrom" />
        <SelectField
          label="Bauart"
          value={labelOf(ZAEHLER_BAUART_LABEL, f.bauart)}
          onChange={(label) => set("bauart", keyOf(ZAEHLER_BAUART_LABEL, ZAEHLER_BAUARTEN, label))}
          options={ZAEHLER_BAUARTEN.map((b) => ZAEHLER_BAUART_LABEL[b])}
          placeholder="Nicht angegeben"
        />
        <TextField label="Zählernummer alt" value={f.zaehlernummerAlt} onChange={(v) => set("zaehlernummerAlt", v)} error={fehler.zaehlernummerAlt} />
        <label className="flex items-center gap-3 self-end pb-2.5 text-[15px] leading-6">
          <input type="checkbox" checked={f.mieterstrom} onChange={(e) => set("mieterstrom", e.target.checked)} className="size-4 accent-[var(--brand)]" />
          Nimmt am Mieterstrom teil
        </label>
      </fieldset>

      <fieldset className="grid gap-5 border-t border-line pt-5 @lg:grid-cols-2 @4xl:grid-cols-3">
        <legend className="sr-only">Interne Angaben</legend>
        <div className="@lg:col-span-2 @4xl:col-span-3">
          <NurIntern />
        </div>
        <SelectField
          label="Art"
          value={labelOf(ZAEHLER_ART_LABEL, f.art)}
          onChange={(label) => set("art", keyOf(ZAEHLER_ART_LABEL, ZAEHLER_ART_KEYS, label))}
          options={ZAEHLER_ART_KEYS.map((a) => ZAEHLER_ART_LABEL[a])}
          placeholder="Nicht gesetzt"
        />
        <TextField label="D4D-Zählernummer" value={f.zaehlernummerD4d} onChange={(v) => set("zaehlernummerD4d", v)} error={fehler.zaehlernummerD4d} />
        <TextField label="Einbaudatum" type="date" value={f.einbaudatum} onChange={(v) => set("einbaudatum", v)} error={fehler.einbaudatum} />
        <TextField label="Lage im Zählerschrank" value={f.lageZaehlerschrank} onChange={(v) => set("lageZaehlerschrank", v)} error={fehler.lageZaehlerschrank} />
        <TextField label="MeLo" value={f.melo} onChange={(v) => set("melo", v.toUpperCase())} error={fehler.melo} hint="33 Zeichen, beginnt mit DE" />
        <TextField label="MaLo" value={f.malo} onChange={(v) => set("malo", v)} error={fehler.malo} hint="11 Ziffern" inputMode="numeric" />
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        {zaehlerId ? <ZaehlerLoeschen projektId={projektId} zaehlerId={zaehlerId} bezeichnung={start.bezeichnung} onDone={onDone} /> : <span />}
        <div className="flex gap-2">
          <Button type="button" variant="quiet" onClick={onCancel} disabled={saving}>
            Abbrechen
          </Button>
          <Button type="submit" variant="dark" loading={saving}>
            {zaehlerId ? "Speichern" : "Zähler anlegen"}
          </Button>
        </div>
      </div>
    </form>
  );
}

/** Two steps: the API refuses while the meter has a tenant or a contract, and a deletion cannot be undone. */
function ZaehlerLoeschen({ projektId, zaehlerId, bezeichnung, onDone }: { projektId: string; zaehlerId: string; bezeichnung: string; onDone: () => void }) {
  const toast = useToast();
  const [fragen, setFragen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      await api.zaehler.remove(projektId, zaehlerId);
      toast.push({ tone: "success", title: "Zähler gelöscht", description: bezeichnung });
      onDone();
    } catch (e) {
      toast.push({
        tone: "danger",
        title: "Zähler nicht gelöscht",
        description: e instanceof Error ? e.message : "Solange ein Mieter oder Vertrag eingetragen ist, bleibt der Zähler erhalten.",
      });
      setFragen(false);
    } finally {
      setBusy(false);
    }
  }

  if (!fragen) {
    return (
      <Button type="button" variant="quiet" size="sm" onClick={() => setFragen(true)} className="text-danger">
        <Trash2 className="size-3.5" aria-hidden /> Zähler löschen
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[14px]">Endgültig löschen?</span>
      <Button type="button" size="sm" loading={busy} onClick={() => void remove()} className="bg-danger text-white">
        Ja, löschen
      </Button>
      <Button type="button" size="sm" variant="quiet" disabled={busy} onClick={() => setFragen(false)}>
        Nein
      </Button>
    </div>
  );
}
