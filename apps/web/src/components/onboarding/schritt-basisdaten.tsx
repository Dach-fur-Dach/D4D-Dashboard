"use client";

import { useEffect, useState } from "react";
import { Check, Circle } from "lucide-react";
import { z } from "zod";
import {
  basisdatenSchema,
  bemerkungKundeSchema,
  isAdminProjekt,
  steuerSchema,
  toKundeView,
  type Adresse,
  type Basisdaten,
  type KundeProjekt,
  type SectionKey,
  type Steuer,
} from "@d4d/shared";
import { api } from "@/lib/api";
import { useSectionForm } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { UmsatzsteuerField } from "@/components/meine-daten/sections";
import { TextField, TextareaField } from "@/components/ui/fields";
import { StepSection } from "@/components/ui/step-section";
import { useToast } from "@/components/ui/toast";

const ADRESS_TEILE = ["strasse", "hausnummer", "plz", "ort"] as const;
const LEERE_ADRESSE: Adresse = { strasse: "", hausnummer: "", plz: "", ort: "" };

const isLeer = (a: Adresse) => ADRESS_TEILE.every((k) => a[k].trim() === "");
const isGleich = (a: Adresse, b: Adresse) => ADRESS_TEILE.every((k) => a[k].trim() === b[k].trim());

/** A billing address equal to the object address shows as empty, with "Identisch mit Objektadresse" ticked. */
function toForm(b: Basisdaten): Basisdaten {
  return isGleich(b.rechnungsadresse, b.objektadresse) ? { ...b, rechnungsadresse: LEERE_ADRESSE } : b;
}

/** An empty billing address falls back to the object address when saving. */
function withRechnungsFallback(b: Basisdaten): Basisdaten {
  return isLeer(b.rechnungsadresse) ? { ...b, rechnungsadresse: { ...b.objektadresse } } : b;
}

/** While "Identisch mit Objektadresse" is ticked the billing address stays empty and is filled from the object address on save. */
const basisdatenGleichSchema = basisdatenSchema.extend({
  rechnungsadresse: z.object({ strasse: z.string(), hausnummer: z.string(), plz: z.string(), ort: z.string() }),
});

const asKunde = (p: Awaited<ReturnType<typeof api.projekte.saveSection>>): KundeProjekt => (isAdminProjekt(p) ? toKundeView(p) : p);

interface Props {
  projekt: KundeProjekt;
  onSaved: (projekt: KundeProjekt) => void;
  onDirtyChange: (dirty: boolean) => void;
}

/** Step 1: Basisdaten, Steuerliche Angaben and an optional note, saved together with one button. */
export function SchrittBasisdaten({ projekt, onSaved, onDirtyChange }: Props) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const saver =
    <T,>(key: SectionKey, prepare: (d: T) => unknown = (d) => d) =>
    async (data: T) => {
      onSaved(asKunde(await api.projekte.saveSection(projekt.id, key, prepare(data))));
    };

  const [initialBasis] = useState(() => toForm(projekt.basisdaten));
  const [rechnungGleich, setRechnungGleich] = useState(() => isLeer(initialBasis.rechnungsadresse));
  const basis = useSectionForm<Basisdaten>(initialBasis, rechnungGleich ? basisdatenGleichSchema : basisdatenSchema, saver("basisdaten", withRechnungsFallback));

  function onRechnungGleichChange(gleich: boolean) {
    setRechnungGleich(gleich);
    if (gleich) for (const k of ADRESS_TEILE) basis.set(["rechnungsadresse", k], "");
  }
  const steuer = useSectionForm<Steuer>(projekt.steuer, steuerSchema, saver<Steuer>("steuer"));
  const bemerkung = useSectionForm<{ kundeNotiz: string }>({ kundeNotiz: projekt.bemerkung.kundeNotiz }, bemerkungKundeSchema, saver<{ kundeNotiz: string }>("bemerkung"));

  const forms = [basis, steuer, bemerkung];
  const dirty = forms.some((f) => f.dirty);

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  async function saveAll() {
    setSaving(true);
    try {
      for (const form of forms) {
        if (form.dirty && !(await form.submit())) {
          toast.push({ tone: "danger", title: "Bitte prüfen Sie Ihre Eingaben", description: "Einzelne Felder sind markiert." });
          return;
        }
      }
      toast.push({ tone: "success", title: "Basisdaten gespeichert" });
    } catch (e) {
      toast.push({ tone: "danger", title: "Speichern fehlgeschlagen", description: e instanceof Error ? e.message : undefined });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void saveAll();
      }}
    >
      <StepSection title="Basisdaten zum Projekt" description="Bitte tragen Sie die Basisdaten zum Projekt ein und prüfen Sie sie. Alle Angaben außer der Bemerkung sind Pflicht.">
        <div className="grid gap-x-12 gap-y-10 xl:grid-cols-2">
          <Spalte titel="Kunde">
            <Gruppe legend="Kundenname">
              <TextField className="sm:col-span-3" label="Vorname *" autoComplete="given-name" {...basis.field(["kontakt", "vorname"])} />
              <TextField className="sm:col-span-3" label="Nachname *" autoComplete="family-name" {...basis.field(["kontakt", "nachname"])} />
            </Gruppe>
            <Gruppe legend="Kontakt">
              <TextField className="sm:col-span-3" label="Telefon *" type="tel" autoComplete="tel" placeholder="+49 …" {...basis.field(["kontakt", "telefon"])} />
              <TextField className="sm:col-span-3" label="E-Mail *" type="email" autoComplete="email" placeholder="mail@beispiel.de" {...basis.field(["kontakt", "email"])} />
            </Gruppe>
            <Gruppe legend="Rechnungsadresse">
              <label className="flex cursor-pointer items-center gap-3 text-[15px] leading-6 sm:col-span-6">
                <input type="checkbox" className="size-4 accent-ink" checked={rechnungGleich} onChange={(e) => onRechnungGleichChange(e.target.checked)} />
                Identisch mit Objektadresse
              </label>
              {!rechnungGleich && <AdressFelder form={basis} adresse="rechnungsadresse" />}
            </Gruppe>
            <Gruppe legend="Steuerliche Angaben">
              <UmsatzsteuerField
                className="sm:col-span-3"
                label="Umsatzsteuerpflichtig *"
                value={steuer.values.umsatzsteuerpflichtig}
                onChange={(v) => steuer.set(["umsatzsteuerpflichtig"], v)}
              />
              {steuer.values.umsatzsteuerpflichtig && (
                <TextField className="sm:col-span-3" label="USt-ID *" placeholder="DE123456789" autoComplete="off" {...steuer.field(["ustId"])} />
              )}
            </Gruppe>
          </Spalte>
          <Spalte titel="Objekt">
            <Gruppe legend="Objektadresse">
              <AdressFelder form={basis} adresse="objektadresse" />
            </Gruppe>
          </Spalte>
        </div>
        <p className="mt-6 text-[13px] leading-[18px] text-ink-muted">* Pflichtfeld</p>
      </StepSection>

      <StepSection title="Bemerkungen (optional)" description="Hinweise zu Ihrem Projekt, die wir kennen sollten.">
        <TextareaField className="max-w-[80ch]" label="Ihre Bemerkung" rows={3} {...bemerkung.field(["kundeNotiz"])} />
      </StepSection>

      <SaveBar dirty={dirty} saving={saving} />
    </form>
  );
}

function Gruppe({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-[15px] font-medium leading-6">{legend}</legend>
      <div className="mt-3 grid gap-x-4 gap-y-4 sm:grid-cols-6">{children}</div>
    </fieldset>
  );
}

type BasisForm = ReturnType<typeof useSectionForm<Basisdaten>>;

function Spalte({ titel, children }: { titel: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-8">
      <h3 className="text-[12px] font-medium uppercase tracking-[0.08em] text-brand-ink">{titel}</h3>
      {children}
    </div>
  );
}

function AdressFelder({ form, adresse }: { form: BasisForm; adresse: "objektadresse" | "rechnungsadresse" }) {
  return (
    <>
      <TextField className="sm:col-span-4" label="Straße *" autoComplete="off" {...form.field([adresse, "strasse"])} />
      <TextField className="sm:col-span-2" label="Hausnummer *" autoComplete="off" {...form.field([adresse, "hausnummer"])} />
      <TextField className="sm:col-span-2" label="PLZ *" inputMode="numeric" maxLength={5} autoComplete="off" {...form.field([adresse, "plz"])} />
      <TextField className="sm:col-span-4" label="Ort *" autoComplete="off" {...form.field([adresse, "ort"])} />
    </>
  );
}

function SaveBar({ dirty, saving }: { dirty: boolean; saving: boolean }) {
  return (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
      <p className="flex items-center gap-2 text-[14px] leading-5 text-ink-muted" aria-live="polite">
        {dirty ? (
          <>
            <Circle className="size-3 fill-brand-secondary text-ink" aria-hidden /> Ungespeicherte Änderungen
          </>
        ) : (
          <>
            <Check className="size-4 text-success" aria-hidden /> Alle Änderungen gespeichert
          </>
        )}
      </p>
      <Button type="submit" loading={saving} disabled={!dirty}>
        Speichern
      </Button>
    </div>
  );
}
