"use client";

import { useEffect, useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  ZAEHLER_ART_LABEL,
  ZAEHLER_ART_VERMIETER,
  ZAEHLER_BAUARTEN,
  ZAEHLER_BAUART_LABEL,
  zaehlerKundeInputSchema,
  type WohnungDaten,
  type ZaehlerArtKey,
  type ZaehlerBauart,
  type ZaehlerDaten,
  type ZaehlerKundeInput,
} from "@d4d/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { controlBase } from "@/components/ui/fields";
import { Table, TBody, TCell, TH, THead, TRow } from "@/components/ui/data-table";
import { StepSection } from "@/components/ui/step-section";
import { useToast } from "@/components/ui/toast";
import { ErrorState } from "@/components/page-state";
import type { Teil } from "./use-onboarding";

const LEER: ZaehlerKundeInput = { bezeichnung: "", bauart: null, zaehlernummerAlt: "", mieterstrom: true, art: null, wohnungId: null };
const NEU = "neu";
const WOHNUNG_ANLEGEN = "+neu";

/** PV-Erzeugung and Summenzähler are set by D4D: the landlord sees the kind but cannot change it. */
const vermieterArt = (art: ZaehlerArtKey | null): art is (typeof ZAEHLER_ART_VERMIETER)[number] | null =>
  art === null || (ZAEHLER_ART_VERMIETER as readonly string[]).includes(art);

const toInput = (z: ZaehlerDaten): ZaehlerKundeInput => ({
  bezeichnung: z.bezeichnung,
  bauart: z.bauart,
  zaehlernummerAlt: z.zaehlernummerAlt ?? "",
  mieterstrom: z.mieterstrom,
  ...(vermieterArt(z.art) && { art: z.art, wohnungId: z.wohnungId }),
});

const errorText = (e: unknown) => (e instanceof Error ? e.message : undefined);

const bestaetigtKey = (projektId: string) => `d4d-zaehler-bestaetigt:${projektId}`;

/**
 * "Ich habe alle Zähler erfasst" has no field in the data model yet, so it is remembered per browser only.
 * Storage can be blocked (private windows), so every access is guarded and the box simply starts unticked.
 */
export function useZaehlerBestaetigt(projektId: string | undefined) {
  const [bestaetigt, setBestaetigt] = useState(false);

  useEffect(() => {
    if (!projektId) return;
    try {
      setBestaetigt(localStorage.getItem(bestaetigtKey(projektId)) === "1");
    } catch {
      setBestaetigt(false);
    }
  }, [projektId]);

  const change = (v: boolean) => {
    setBestaetigt(v);
    if (!projektId) return;
    try {
      if (v) localStorage.setItem(bestaetigtKey(projektId), "1");
      else localStorage.removeItem(bestaetigtKey(projektId));
    } catch {
      /* The tick still holds for this visit. */
    }
  };

  return [bestaetigt, change] as const;
}

interface Props {
  projektId: string;
  zaehler: Teil<ZaehlerDaten[]>;
  onChange: (list: ZaehlerDaten[]) => void;
  onRetry: () => void;
  bestaetigt: boolean;
  onBestaetigtChange: (v: boolean) => void;
}

/** Step 2: one row per meter, edited in place. Common area and heat pump are ordinary rows. */
export function SchrittZaehler({ projektId, zaehler, onChange, onRetry, bestaetigt, onBestaetigtChange }: Props) {
  const toast = useToast();
  /** The id of the row in edit mode, or NEU for the inline add row. One row at a time keeps the table calm. */
  const [editing, setEditing] = useState<string>();
  const [wohnungen, setWohnungen] = useState<WohnungDaten[]>([]);

  useEffect(() => {
    api.wohnungen.list(projektId).then(setWohnungen, () => setWohnungen([]));
  }, [projektId]);

  async function createWohnung(bezeichnung: string) {
    const neu = await api.wohnungen.create(projektId, { bezeichnung });
    setWohnungen((cur) => [...cur, neu]);
    return neu;
  }

  if (zaehler.error) return <ErrorState message={zaehler.error} onRetry={onRetry} />;
  if (!zaehler.data) return <div className="h-40 animate-pulse rounded-md bg-surface-grau" role="status" aria-label="Wird geladen" />;
  const list = zaehler.data;

  async function create(input: ZaehlerKundeInput) {
    const neu = await api.zaehler.create(projektId, input);
    onChange([...list, neu]);
    setEditing(undefined);
    toast.push({ tone: "success", title: `Zähler „${neu.bezeichnung}“ angelegt` });
  }

  async function update(id: string, input: Partial<ZaehlerKundeInput>) {
    const neu = await api.zaehler.update(projektId, id, input);
    onChange(list.map((z) => (z.id === id ? neu : z)));
  }

  async function remove(z: ZaehlerDaten) {
    if (!window.confirm(`Zähler „${z.bezeichnung}“ löschen?`)) return;
    try {
      await api.zaehler.remove(projektId, z.id);
      onChange(list.filter((x) => x.id !== z.id));
      toast.push({ tone: "success", title: `Zähler „${z.bezeichnung}“ gelöscht` });
    } catch (e) {
      toast.push({ tone: "danger", title: "Löschen nicht möglich", description: errorText(e) });
    }
  }

  async function toggleMieterstrom(z: ZaehlerDaten) {
    try {
      await update(z.id, { mieterstrom: !z.mieterstrom });
    } catch (e) {
      toast.push({ tone: "danger", title: "Speichern fehlgeschlagen", description: errorText(e) });
    }
  }

  return (
    <>
      <StepSection
        title="Zähler und Wohnungen erfassen"
        description="Bitte legen Sie alle Zähler an: für die Wohnungen und für Geräte wie Wärmepumpe oder Allgemeinstrom."
        actions={
          <Button variant="ghost" onClick={() => setEditing(NEU)} disabled={editing === NEU}>
            <Plus className="size-4" aria-hidden /> Zähler hinzufügen
          </Button>
        }
      >
        <Table caption="Erfasste Zähler">
          <THead>
            <TH>Bezeichnung</TH>
            <TH>Nutzung</TH>
            <TH>Zählertyp</TH>
            <TH>Zählernummer (alt)</TH>
            <TH>Zählernummer (neu)</TH>
            <TH>Mieterstrom</TH>
            <TH align="right">Aktionen</TH>
          </THead>
          <TBody>
            {list.map((z) =>
              editing === z.id ? (
                <EditRow
                  key={z.id}
                  initial={toInput(z)}
                  festeArt={vermieterArt(z.art) ? null : z.art}
                  wohnungen={wohnungen}
                  onCreateWohnung={createWohnung}
                  d4dNummer={z.zaehlernummerD4d}
                  onSave={async (input) => {
                    await update(z.id, input);
                    setEditing(undefined);
                  }}
                  onCancel={() => setEditing(undefined)}
                />
              ) : (
                <ReadRow
                  key={z.id}
                  zaehler={z}
                  wohnungen={wohnungen}
                  onEdit={() => setEditing(z.id)}
                  onRemove={() => remove(z)}
                  onToggleMieterstrom={() => toggleMieterstrom(z)}
                  locked={editing !== undefined}
                />
              ),
            )}
            {editing === NEU && (
              <EditRow
                initial={LEER}
                festeArt={null}
                wohnungen={wohnungen}
                onCreateWohnung={createWohnung}
                d4dNummer={null}
                onSave={create}
                onCancel={() => setEditing(undefined)}
              />
            )}
          </TBody>
        </Table>
        {list.length === 0 && editing !== NEU && (
          <p className="py-8 text-center text-[15px] text-ink-muted">Noch keine Zähler erfasst. Legen Sie den ersten mit „Zähler hinzufügen“ an.</p>
        )}
      </StepSection>

      <label className="mt-8 flex cursor-pointer items-start gap-3 border-t border-line pt-6 text-[15px] leading-6">
        <input type="checkbox" className="mt-1 size-4 accent-ink" checked={bestaetigt} onChange={(e) => onBestaetigtChange(e.target.checked)} />
        Ich habe alle Zähler erfasst, die am Mieterstrom teilnehmen sollen.
      </label>
    </>
  );
}

function ReadRow({
  zaehler: z,
  wohnungen,
  onEdit,
  onRemove,
  onToggleMieterstrom,
  locked,
}: {
  zaehler: ZaehlerDaten;
  wohnungen: WohnungDaten[];
  onEdit: () => void;
  onRemove: () => void;
  onToggleMieterstrom: () => void;
  locked: boolean;
}) {
  return (
    <TRow>
      <TCell label="Bezeichnung" className="font-medium">
        {z.bezeichnung}
      </TCell>
      <TCell label="Nutzung">{z.art ? nutzungText(z.art, wohnungen.find((w) => w.id === z.wohnungId)) : <Leer />}</TCell>
      <TCell label="Zählertyp">{z.bauart ? ZAEHLER_BAUART_LABEL[z.bauart] : <Leer />}</TCell>
      <TCell label="Zählernummer (alt)">{z.zaehlernummerAlt || <Leer />}</TCell>
      <TCell label="Zählernummer (neu)">{z.zaehlernummerD4d || <Leer title="Vergibt Dach für Dach" />}</TCell>
      <TCell label="Mieterstrom">
        <input
          type="checkbox"
          className="size-4 accent-ink"
          checked={z.mieterstrom}
          onChange={onToggleMieterstrom}
          disabled={locked}
          aria-label={`${z.bezeichnung} nimmt am Mieterstrom teil`}
        />
      </TCell>
      <TCell align="right">
        <span className="inline-flex gap-1">
          <Button variant="quiet" size="icon" onClick={onEdit} disabled={locked} aria-label={`${z.bezeichnung} bearbeiten`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
          <Button variant="quiet" size="icon" onClick={onRemove} disabled={locked} aria-label={`${z.bezeichnung} löschen`} className="text-danger">
            <Trash2 className="size-4" aria-hidden />
          </Button>
        </span>
      </TCell>
    </TRow>
  );
}

function nutzungText(art: ZaehlerArtKey, wohnung: WohnungDaten | undefined) {
  return art === "unterzaehler" && wohnung ? `Wohnung: ${wohnung.bezeichnung}` : ZAEHLER_ART_LABEL[art];
}

function Leer({ title }: { title?: string }) {
  return (
    <span className="text-ink-faint" title={title}>
      –
    </span>
  );
}

const inlineControl = cn(controlBase, "bg-surface py-2 shadow-[inset_0_0_0_1px_var(--line-strong)]");
const invalid = "shadow-[inset_0_0_0_1.5px_var(--danger)]";

function EditRow({
  initial,
  festeArt,
  wohnungen,
  onCreateWohnung,
  d4dNummer,
  onSave,
  onCancel,
}: {
  initial: ZaehlerKundeInput;
  /** A kind only D4D sets, shown read-only. */
  festeArt: ZaehlerArtKey | null;
  wohnungen: WohnungDaten[];
  onCreateWohnung: (bezeichnung: string) => Promise<WohnungDaten>;
  d4dNummer: string | null;
  onSave: (input: ZaehlerKundeInput) => Promise<void>;
  onCancel: () => void;
}) {
  const toast = useToast();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof ZaehlerKundeInput, string>>>({});
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof ZaehlerKundeInput>(k: K, v: ZaehlerKundeInput[K]) => setValues((cur) => ({ ...cur, [k]: v }));

  async function save() {
    const result = zaehlerKundeInputSchema.safeParse(values);
    if (!result.success) {
      setErrors(Object.fromEntries(result.error.issues.map((i) => [i.path[0], i.message])));
      return;
    }
    const nutzungFehler = festeArt ? undefined : nutzungPruefen(result.data);
    if (nutzungFehler) {
      setErrors(nutzungFehler);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await onSave(result.data);
    } catch (e) {
      toast.push({ tone: "danger", title: "Speichern fehlgeschlagen", description: errorText(e) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <TRow
      className="bg-surface-grau md:bg-transparent"
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target instanceof HTMLInputElement && e.target.type === "text") void save();
        if (e.key === "Escape") onCancel();
      }}
    >
      <TCell label="Bezeichnung">
        <span className="block w-full">
          <input
            autoFocus
            className={cn(inlineControl, errors.bezeichnung && invalid)}
            value={values.bezeichnung}
            onChange={(e) => set("bezeichnung", e.target.value)}
            placeholder="z. B. Whg 1, Allgemeinstrom"
            aria-label="Bezeichnung oder Wohnung"
            aria-invalid={errors.bezeichnung ? true : undefined}
          />
          {errors.bezeichnung && (
            <span role="alert" className="mt-1 block text-left text-[13px] leading-[18px] text-danger">
              {errors.bezeichnung}
            </span>
          )}
        </span>
      </TCell>
      <TCell label="Nutzung">
        {festeArt ? (
          ZAEHLER_ART_LABEL[festeArt]
        ) : (
          <NutzungFelder
            values={values}
            errors={errors}
            wohnungen={wohnungen}
            onChange={(art, wohnungId) => setValues((cur) => ({ ...cur, art, wohnungId }))}
            onCreateWohnung={onCreateWohnung}
          />
        )}
      </TCell>
      <TCell label="Zählertyp">
        <select
          className={cn(inlineControl, "md:min-w-40")}
          value={values.bauart ?? ""}
          onChange={(e) => set("bauart", e.target.value === "" ? null : (e.target.value as ZaehlerBauart))}
          aria-label="Zählertyp"
        >
          <option value="">Unbekannt</option>
          {ZAEHLER_BAUARTEN.map((b) => (
            <option key={b} value={b}>
              {ZAEHLER_BAUART_LABEL[b]}
            </option>
          ))}
        </select>
      </TCell>
      <TCell label="Zählernummer (alt)">
        <input
          className={cn(inlineControl, errors.zaehlernummerAlt && invalid)}
          value={values.zaehlernummerAlt}
          onChange={(e) => set("zaehlernummerAlt", e.target.value)}
          aria-label="Zählernummer (alt)"
        />
      </TCell>
      <TCell label="Zählernummer (neu)">{d4dNummer || <Leer title="Vergibt Dach für Dach" />}</TCell>
      <TCell label="Mieterstrom">
        <input
          type="checkbox"
          className="size-4 accent-ink"
          checked={values.mieterstrom}
          onChange={(e) => set("mieterstrom", e.target.checked)}
          aria-label="Nimmt am Mieterstrom teil"
        />
      </TCell>
      <TCell align="right">
        <span className="inline-flex gap-1">
          <Button variant="dark" size="icon" onClick={save} loading={saving} aria-label="Zähler speichern">
            {!saving && <Check className="size-4" aria-hidden />}
          </Button>
          <Button variant="quiet" size="icon" onClick={onCancel} disabled={saving} aria-label="Abbrechen">
            <X className="size-4" aria-hidden />
          </Button>
        </span>
      </TCell>
    </TRow>
  );
}

type Nutzung = (typeof ZAEHLER_ART_VERMIETER)[number];

function nutzungPruefen(input: ZaehlerKundeInput): Partial<Record<keyof ZaehlerKundeInput, string>> | undefined {
  if (!input.art) return { art: "Nutzung wählen" };
  if (input.art === "unterzaehler" && !input.wohnungId) return { wohnungId: "Wohnung wählen" };
  return undefined;
}

/** The meter's usage and, for a Wohnung, which one. "+ Wohnung anlegen" creates it on the spot. */
function NutzungFelder({
  values,
  errors,
  wohnungen,
  onChange,
  onCreateWohnung,
}: {
  values: ZaehlerKundeInput;
  errors: Partial<Record<keyof ZaehlerKundeInput, string>>;
  wohnungen: WohnungDaten[];
  onChange: (art: Nutzung | null, wohnungId: string | null) => void;
  onCreateWohnung: (bezeichnung: string) => Promise<WohnungDaten>;
}) {
  const toast = useToast();
  const art = values.art ?? null;

  async function pickWohnung(value: string) {
    if (value !== WOHNUNG_ANLEGEN) return onChange("unterzaehler", value || null);
    const bezeichnung = window.prompt("Bezeichnung der neuen Wohnung, z. B. Whg 3 oder 1. OG links")?.trim();
    if (!bezeichnung) return;
    try {
      const neu = await onCreateWohnung(bezeichnung);
      onChange("unterzaehler", neu.id);
    } catch (e) {
      toast.push({ tone: "danger", title: "Wohnung nicht angelegt", description: errorText(e) });
    }
  }

  return (
    <span className="flex w-full flex-col gap-2">
      <select
        className={cn(inlineControl, "md:min-w-36", errors.art && invalid)}
        value={art ?? ""}
        onChange={(e) => onChange((e.target.value || null) as Nutzung | null, null)}
        aria-label="Nutzung"
        aria-invalid={errors.art ? true : undefined}
      >
        <option value="">Bitte wählen</option>
        {ZAEHLER_ART_VERMIETER.map((a) => (
          <option key={a} value={a}>
            {ZAEHLER_ART_LABEL[a]}
          </option>
        ))}
      </select>
      {art === "unterzaehler" && (
        <select
          className={cn(inlineControl, "md:min-w-36", errors.wohnungId && invalid)}
          value={values.wohnungId ?? ""}
          onChange={(e) => void pickWohnung(e.target.value)}
          aria-label="Welche Wohnung"
          aria-invalid={errors.wohnungId ? true : undefined}
        >
          <option value="">Wohnung wählen</option>
          {wohnungen.map((w) => (
            <option key={w.id} value={w.id}>
              {w.bezeichnung}
            </option>
          ))}
          <option value={WOHNUNG_ANLEGEN}>+ Wohnung anlegen</option>
        </select>
      )}
      {(errors.art || errors.wohnungId) && (
        <span role="alert" className="block text-left text-[13px] leading-[18px] text-danger">
          {errors.art ?? errors.wohnungId}
        </span>
      )}
    </span>
  );
}
