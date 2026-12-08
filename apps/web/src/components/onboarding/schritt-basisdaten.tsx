"use client";

import { useEffect, useState } from "react";
import { Check, Circle } from "lucide-react";
import { z } from "zod";
import {
  adresseSchema,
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
import { PrefilledTextField } from "@/components/ui/prefilled-field";
import { StepSection } from "@/components/ui/step-section";
import { useToast } from "@/components/ui/toast";

const ADRESS_TEILE = ["strasse", "hausnummer", "plz", "ort"] as const;
const LEERE_ADRESSE: Adresse = { strasse: "", hausnummer: "", plz: "", ort: "" };

const isLeer = (a: Adresse) => ADRESS_TEILE.every((k) => a[k].trim() === "");
const isGleich = (a: Adresse, b: Adresse) => ADRESS_TEILE.every((k) => a[k].trim() === b[k].trim());

/** A billing address equal to the object address shows as empty, so the field reads "Standard: Objektadresse". */
function toForm(b: Basisdaten): Basisdaten {
  return isGleich(b.rechnungsadresse, b.objektadresse) ? { ...b, rechnungsadresse: LEERE_ADRESSE } : b;
}

/** An empty billing address falls back to the object address when saving. */
function withRechnungsFallback(b: Basisdaten): Basisdaten {
  return isLeer(b.rechnungsadresse) ? { ...b, rechnungsadresse: { ...b.objektadresse } } : b;
}

/** Like basisdatenSchema, but the billing address may stay completely empty. */
const basisdatenFormSchema = basisdatenSchema
  .extend({ rechnungsadresse: z.object({ strasse: z.string(), hausnummer: z.string(), plz: z.string(), ort: z.string() }) })
  .superRefine((v, ctx) => {
    if (isLeer(v.rechnungsadresse)) return;
    const result = adresseSchema.safeParse(v.rechnungsadresse);
    if (result.success) return;
    for (const issue of result.error.issues) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["rechnungsadresse", ...issue.path], message: issue.message });
    }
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

  const basis = useSectionForm<Basisdaten>(toForm(projekt.basisdaten), basisdatenFormSchema, saver("basisdaten", withRechnungsFallback));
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
      <StepSection title="Basisdaten zum Projekt" description="Bitte tragen Sie die Basisdaten zum Projekt ein und prüfen Sie sie.">
        <div className="grid gap-x-10 gap-y-8 xl:grid-cols-2">
          <div className="space-y-8">
            <Gruppe legend="Kundenname">
              <TextField className="sm:col-span-3" label="Vorname *" autoComplete="given-name" {...basis.field(["kontakt", "vorname"])} />
              <TextField className="sm:col-span-3" label="Nachname *" autoComplete="family-name" {...basis.field(["kontakt", "nachname"])} />
            </Gruppe>
            <Gruppe legend="Kontakt">
              <TextField className="sm:col-span-3" label="Telefon *" type="tel" autoComplete="tel" placeholder="+49 …" {...basis.field(["kontakt", "telefon"])} />
              <TextField className="sm:col-span-3" label="E-Mail *" type="email" autoComplete="email" placeholder="mail@beispiel.de" {...basis.field(["kontakt", "email"])} />
            </Gruppe>
          </div>
          <div className="space-y-8">
            <Gruppe legend="Objektadresse">
              <TextField className="sm:col-span-4" label="Straße *" autoComplete="off" {...basis.field(["objektadresse", "strasse"])} />
              <TextField className="sm:col-span-2" label="Hausnummer *" autoComplete="off" {...basis.field(["objektadresse", "hausnummer"])} />
              <TextField className="sm:col-span-2" label="PLZ *" inputMode="numeric" maxLength={5} autoComplete="off" {...basis.field(["objektadresse", "plz"])} />
              <TextField className="sm:col-span-4" label="Ort *" autoComplete="off" {...basis.field(["objektadresse", "ort"])} />
            </Gruppe>
            <Gruppe legend="Rechnungsadresse (falls abweichend)" hint="Leer lassen, wenn Rechnungen an die Objektadresse gehen.">
              <RechnungsTeil form={basis} teil="strasse" label="Straße" className="sm:col-span-4" />
              <RechnungsTeil form={basis} teil="hausnummer" label="Hausnummer" className="sm:col-span-2" />
              <RechnungsTeil form={basis} teil="plz" label="PLZ" className="sm:col-span-2" inputMode="numeric" maxLength={5} />
              <RechnungsTeil form={basis} teil="ort" label="Ort" className="sm:col-span-4" />
            </Gruppe>
          </div>
        </div>
        <p className="mt-6 text-[13px] leading-[18px] text-ink-muted">* Pflichtfeld</p>
      </StepSection>

      <StepSection title="Steuerliche Angaben machen" description="Angabe, ob Sie umsatzsteuerpflichtig sind, gegebenenfalls Ihre USt-ID.">
        <div className="flex flex-wrap items-start gap-x-10 gap-y-5">
          <UmsatzsteuerField
            className="w-full max-w-sm"
            label="Umsatzsteuerpflichtig *"
            value={steuer.values.umsatzsteuerpflichtig}
            onChange={(v) => steuer.set(["umsatzsteuerpflichtig"], v)}
          />
          {steuer.values.umsatzsteuerpflichtig && (
            <TextField className="w-full max-w-sm" label="USt-ID *" placeholder="DE123456789" autoComplete="off" {...steuer.field(["ustId"])} />
          )}
        </div>
      </StepSection>

      <StepSection title="Bemerkungen (optional)" description="Hinweise zu Ihrem Projekt, die wir kennen sollten.">
        <TextareaField className="max-w-[80ch]" label="Ihre Bemerkung" rows={3} {...bemerkung.field(["kundeNotiz"])} />
      </StepSection>

      <SaveBar dirty={dirty} saving={saving} />
    </form>
  );
}

function Gruppe({ legend, hint, children }: { legend: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-[15px] font-medium leading-6">{legend}</legend>
      {hint && <p className="text-[13px] leading-[18px] text-ink-muted">{hint}</p>}
      <div className="mt-3 grid gap-x-4 gap-y-4 sm:grid-cols-6">{children}</div>
    </fieldset>
  );
}

type BasisForm = ReturnType<typeof useSectionForm<Basisdaten>>;

/** One part of the billing address: grey with the object address as ghost text until the landlord types. */
function RechnungsTeil({
  form,
  teil,
  label,
  className,
  ...rest
}: { form: BasisForm; teil: (typeof ADRESS_TEILE)[number]; label: string; className: string } & Pick<
  React.InputHTMLAttributes<HTMLInputElement>,
  "inputMode" | "maxLength"
>) {
  const objekt = form.values.objektadresse[teil].trim();
  const field = form.field(["rechnungsadresse", teil]);

  /** Emptying the whole address means "use the object address", so the other parts' errors no longer apply. */
  function onChange(v: string) {
    field.onChange(v);
    const andere = ADRESS_TEILE.filter((k) => k !== teil);
    if (v.trim() === "" && andere.every((k) => form.values.rechnungsadresse[k].trim() === "")) {
      for (const k of andere) form.set(["rechnungsadresse", k], "");
    }
  }

  return (
    <PrefilledTextField
      className={className}
      label={label}
      autoComplete="off"
      suggestion={objekt ? `Standard: ${objekt}` : "Standard: Objektadresse"}
      value={field.value}
      error={field.error}
      onChange={onChange}
      {...rest}
    />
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
