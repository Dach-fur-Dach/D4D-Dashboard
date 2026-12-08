"use client";

import { useRef } from "react";
import {
  Building2,
  Euro,
  FileCheck2,
  Gauge,
  Lock,
  MessageSquareText,
  Plus,
  Trash2,
  Upload,
  Users,
  X,
  FileText,
} from "lucide-react";
import {
  MAX_RESTSTROMTARIF_BYTES,
  ZAEHLER_ARTEN,
  basisdatenSchema,
  bemerkungAdminSchema,
  bemerkungKundeSchema,
  isAdminProjekt,
  mieterSectionSchema,
  preiseSchema,
  steuerSchema,
  weitereZaehlerSectionSchema,
  type Basisdaten,
  type KundeProjekt,
  type MieterSection,
  type Preise,
  type Projekt,
  type Role,
  type SectionKey,
  type Steuer,
  type WeitereZaehlerSection,
} from "@d4d/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NumberField, SelectField, TextField, TextareaField } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { useSectionForm, type SectionForm } from "@/lib/hooks";
import { formatBytes, uid, type Path } from "@/lib/utils";
import { SectionFrame } from "./section-frame";

type Save = (key: SectionKey, data: unknown) => Promise<void>;
interface Props {
  projekt: Projekt | KundeProjekt;
  role: Role;
  onSave: Save;
  onCancel?: () => void;
}

/** Wraps a section's save so API failures surface as a toast instead of an unhandled rejection. */
function useSaver(key: SectionKey, label: string, onSave: Save) {
  const toast = useToast();
  return async (data: unknown) => onSave(key, data).then(() => toast.push({ tone: "success", title: `${label} gespeichert` }));
}

async function run(form: SectionForm<never>, toast: ReturnType<typeof useToast>) {
  try {
    const ok = await form.submit();
    if (!ok) toast.push({ tone: "danger", title: "Bitte prüfen Sie Ihre Eingaben", description: "Einzelne Felder sind markiert." });
  } catch (e) {
    toast.push({ tone: "danger", title: "Speichern fehlgeschlagen", description: e instanceof Error ? e.message : undefined });
  }
}

/* ---------------- Basisdaten ---------------- */

function AddressFields({ form, prefix, legend }: { form: SectionForm<Basisdaten>; prefix: Path; legend: string }) {
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-[15px] font-semibold">{legend}</legend>
      <div className="grid gap-3 sm:grid-cols-6">
        <TextField className="sm:col-span-4" label="Straße" autoComplete="off" {...form.field([...prefix, "strasse"])} />
        <TextField className="sm:col-span-2" label="Hausnummer" autoComplete="off" {...form.field([...prefix, "hausnummer"])} />
        <TextField className="sm:col-span-2" label="PLZ" inputMode="numeric" maxLength={5} autoComplete="off" {...form.field([...prefix, "plz"])} />
        <TextField className="sm:col-span-4" label="Ort" autoComplete="off" {...form.field([...prefix, "ort"])} />
      </div>
    </fieldset>
  );
}

export function BasisdatenSection({ projekt, onSave, onCancel }: Props) {
  const toast = useToast();
  const save = useSaver("basisdaten", "Basisdaten", onSave);
  const form = useSectionForm<Basisdaten>(projekt.basisdaten, basisdatenSchema, save);
  return (
    <SectionFrame
      id="basisdaten"
      icon={Building2}
      title="Basisdaten"
      description="Objektadresse, Ihr Kontakt und die Rechnungsadresse."
      dirty={form.dirty}
      saving={form.saving}
      onSave={() => run(form as never, toast)}
      onCancel={onCancel}
    >
      <AddressFields form={form} prefix={["objektadresse"]} legend="Objektadresse" />
      <fieldset className="space-y-3">
        <legend className="mb-1 text-[15px] font-semibold">Ihr Kontakt</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Vorname" autoComplete="given-name" {...form.field(["kontakt", "vorname"])} />
          <TextField label="Nachname" autoComplete="family-name" {...form.field(["kontakt", "nachname"])} />
          <TextField label="E-Mail" type="email" autoComplete="email" {...form.field(["kontakt", "email"])} />
          <TextField label="Telefon" type="tel" autoComplete="tel" {...form.field(["kontakt", "telefon"])} />
        </div>
      </fieldset>
      <div className="space-y-3">
        <AddressFields form={form} prefix={["rechnungsadresse"]} legend="Rechnungsadresse" />
        <Button
          type="button"
          variant="glass"
          size="sm"
          onClick={() => form.set(["rechnungsadresse"], { ...form.values.objektadresse })}
        >
          Von Objektadresse übernehmen
        </Button>
      </div>
    </SectionFrame>
  );
}

/* ---------------- Mieter & Zähler ---------------- */

const newMieter = () => ({
  id: uid("m"),
  vorname: "",
  name: "",
  wohnung: "",
  rechnungsadresse: "",
  zaehler: { zaehlertyp: "", nummerAlt: "", nummerNeu: "", einbaudatum: "" },
});

export function MieterSectionForm({ projekt, role, onSave, onCancel }: Props) {
  const toast = useToast();
  const save = useSaver("mieter", "Mieter & Zähler", onSave);
  const form = useSectionForm<MieterSection>({ mieter: projekt.mieter }, mieterSectionSchema, save);
  const list = form.values.mieter;

  return (
    <SectionFrame
      id="mieter"
      icon={Users}
      title="Mieter & Zähler"
      description="Pro Mieter ein Eintrag mit genau einem Zähler."
      dirty={form.dirty}
      saving={form.saving}
      onSave={() => run(form as never, toast)}
      onCancel={onCancel}
    >
      {list.length === 0 && (
        <p className="rounded-md bg-white/55 px-4 py-6 text-center text-[14px] text-ink-soft">Noch keine Mieter erfasst.</p>
      )}
      <ul className="space-y-4">
        {list.map((m, i) => (
          <li key={m.id} className="rounded-md bg-white/55 p-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.9)]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[15px] font-semibold">Mieter {i + 1}</h3>
              <Button
                type="button"
                variant="quiet"
                size="sm"
                aria-label={`Mieter ${i + 1} entfernen`}
                onClick={() => form.set(["mieter"], list.filter((x) => x.id !== m.id))}
              >
                <Trash2 className="size-4" aria-hidden /> Entfernen
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <TextField label="Vorname" {...form.field(["mieter", i, "vorname"])} />
              <TextField label="Name" {...form.field(["mieter", i, "name"])} />
              <TextField label="Wohnung" placeholder="z. B. 1. OG links" {...form.field(["mieter", i, "wohnung"])} />
              <TextField className="sm:col-span-3" label="Rechnungsadresse" {...form.field(["mieter", i, "rechnungsadresse"])} />
            </div>
            <div className="mt-4 border-t border-white/80 pt-4">
              <h4 className="mb-3 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-soft">
                <Gauge className="size-4" aria-hidden /> Zähler
              </h4>
              <div className="grid gap-3 sm:grid-cols-4">
                <TextField label="Zählertyp" {...form.field(["mieter", i, "zaehler", "zaehlertyp"])} />
                <TextField label="Zählernummer alt" {...form.field(["mieter", i, "zaehler", "nummerAlt"])} />
                <TextField
                  label="Zählernummer neu"
                  readOnly={role !== "admin"}
                  hint={role !== "admin" ? "Vergibt Dach für Dach." : undefined}
                  {...form.field(["mieter", i, "zaehler", "nummerNeu"])}
                />
                <TextField label="Einbaudatum" type="date" {...form.field(["mieter", i, "zaehler", "einbaudatum"])} />
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Button type="button" variant="glass" onClick={() => form.set(["mieter"], [...list, newMieter()])}>
        <Plus className="size-4" aria-hidden /> Mieter hinzufügen
      </Button>
    </SectionFrame>
  );
}

/* ---------------- Weitere Zähler ---------------- */

export function WeitereZaehlerSectionForm({ projekt, onSave, onCancel }: Props) {
  const toast = useToast();
  const save = useSaver("weitereZaehler", "Weitere Zähler", onSave);
  const form = useSectionForm<WeitereZaehlerSection>({ zaehler: projekt.weitereZaehler }, weitereZaehlerSectionSchema, save);
  const list = form.values.zaehler;

  return (
    <SectionFrame
      id="weitereZaehler"
      icon={Gauge}
      title="Weitere Zähler"
      description="Allgemeinstrom, Wärmepumpe, PV-Erzeugung und Summenzähler."
      dirty={form.dirty}
      saving={form.saving}
      onSave={() => run(form as never, toast)}
      onCancel={onCancel}
    >
      {list.length === 0 && (
        <p className="rounded-md bg-white/55 px-4 py-6 text-center text-[14px] text-ink-soft">Noch keine weiteren Zähler erfasst.</p>
      )}
      <ul className="space-y-3">
        {list.map((z, i) => (
          <li key={z.id} className="grid items-start gap-3 rounded-md bg-white/55 p-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.9)] sm:grid-cols-[1fr_1fr_1fr_auto]">
            <SelectField label="Art" options={ZAEHLER_ARTEN} placeholder="Bitte wählen" {...form.field(["zaehler", i, "art"])} />
            <TextField label="Zählernummer" {...form.field(["zaehler", i, "nummer"])} />
            <TextField label="Einbaudatum" type="date" {...form.field(["zaehler", i, "einbaudatum"])} />
            <Button
              type="button"
              variant="quiet"
              size="icon"
              className="sm:mt-[22px]"
              aria-label={`Zähler ${i + 1} entfernen`}
              onClick={() => form.set(["zaehler"], list.filter((x) => x.id !== z.id))}
            >
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      <Button
        type="button"
        variant="glass"
        onClick={() => form.set(["zaehler"], [...list, { id: uid("z"), art: "" as never, nummer: "", einbaudatum: "" }])}
      >
        <Plus className="size-4" aria-hidden /> Zähler hinzufügen
      </Button>
    </SectionFrame>
  );
}

/* ---------------- Preise & Abschläge ---------------- */

export function PreiseSectionForm({ projekt, onSave, onCancel }: Props) {
  const toast = useToast();
  const save = useSaver("preise", "Preise & Abschläge", onSave);
  const form = useSectionForm<Preise>(projekt.preise, preiseSchema, save);
  const { arbeitspreisPv: pv, arbeitspreisReststrom: rest } = form.values;
  const diff = pv != null && rest != null ? Math.round((rest - pv) * 100) / 100 : null;
  const typical = diff != null && diff >= 3 && diff <= 5;

  return (
    <SectionFrame
      id="preise"
      icon={Euro}
      title="Preise"
      description="Standardkonditionen: Arbeitspreise, Grundgebühr und Startdatum. Den Abschlag legen Sie je Vertrag fest."
      dirty={form.dirty}
      saving={form.saving}
      onSave={() => run(form as never, toast)}
      onCancel={onCancel}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <NumberField label="Arbeitspreis PV-Strom" suffix="ct/kWh" {...form.numField(["arbeitspreisPv"])} />
        <NumberField label="Arbeitspreis Reststrom" suffix="ct/kWh" {...form.numField(["arbeitspreisReststrom"])} />
        <NumberField label="Grundgebühr" suffix="€/Monat" hint="Typischerweise rund 10 € pro Monat." {...form.numField(["grundgebuehr"])} />
        <TextField label="Startdatum" type="date" {...form.field(["startdatum"])} />
      </div>
      {diff != null && (
        <div className="flex flex-wrap items-center gap-3 rounded-md bg-brand-light/70 px-4 py-3 text-[14px] leading-5">
          <span>
            {diff >= 0 ? (
              <>
                PV-Strom liegt <strong>{diff.toLocaleString("de-DE")} ct</strong> unter dem Reststrompreis.
              </>
            ) : (
              <>
                PV-Strom liegt <strong>{Math.abs(diff).toLocaleString("de-DE")} ct</strong> über dem Reststrompreis.
              </>
            )}
          </span>
          <Badge tone={typical ? "success" : "muted"}>{typical ? "Im typischen Bereich (3 bis 5 ct)" : "Typisch sind 3 bis 5 ct Abstand"}</Badge>
        </div>
      )}
    </SectionFrame>
  );
}

/* ---------------- Steuerliche Angaben ---------------- */

export function SteuerSectionForm({ projekt, onSave, onCancel }: Props) {
  const toast = useToast();
  const save = useSaver("steuer", "Steuerliche Angaben", onSave);
  const form = useSectionForm<Steuer>(projekt.steuer, steuerSchema, save);
  const fileRef = useRef<HTMLInputElement>(null);
  const file = form.values.reststromtarif;

  function pick(f: File | undefined) {
    if (!f) return;
    const isPdf = f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) return toast.push({ tone: "danger", title: "Nur PDF-Dateien möglich" });
    if (f.size > MAX_RESTSTROMTARIF_BYTES) return toast.push({ tone: "danger", title: "Datei ist größer als 5 MB" });
    // Mock phase: only the metadata is kept. The real API will take the file via a private signed upload.
    form.set(["reststromtarif"], { name: f.name, size: f.size, uploadedAt: new Date().toISOString() });
  }

  return (
    <SectionFrame
      id="steuer"
      icon={FileCheck2}
      title="Steuerliche Angaben"
      description="Umsatzsteuer, USt-ID und Ihr aktueller Reststromtarif."
      dirty={form.dirty}
      saving={form.saving}
      onSave={() => run(form as never, toast)}
      onCancel={onCancel}
    >
      <UmsatzsteuerField className="max-w-sm" value={form.values.umsatzsteuerpflichtig} onChange={(v) => form.set(["umsatzsteuerpflichtig"], v)} />
      {form.values.umsatzsteuerpflichtig && (
        <TextField className="max-w-sm" label="USt-ID" placeholder="DE123456789" autoComplete="off" {...form.field(["ustId"])} />
      )}
      <div>
        <p className="mb-1.5 text-[13px] font-semibold leading-[18px]">Reststromtarif (PDF, max. 5 MB)</p>
        {file ? (
          <div className="flex items-center gap-3 rounded-md bg-white/60 px-4 py-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.9)]">
            <FileText className="size-5 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-semibold leading-5">{file.name}</p>
              <p className="text-[12px] leading-[18px] text-ink-soft">{formatBytes(file.size)}</p>
            </div>
            <Button type="button" variant="quiet" size="sm" onClick={() => form.set(["reststromtarif"], null)}>
              <X className="size-4" aria-hidden /> Entfernen
            </Button>
          </div>
        ) : (
          <Button type="button" variant="glass" onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" aria-hidden /> PDF hochladen
          </Button>
        )}
        <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="sr-only" tabIndex={-1} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
    </SectionFrame>
  );
}

/* ---------------- Bemerkungen ---------------- */

export function BemerkungSectionForm({ projekt, role, onSave, onCancel }: Props) {
  const toast = useToast();
  const save = useSaver("bemerkung", "Bemerkungen", onSave);
  const adminView = role === "admin" && isAdminProjekt(projekt);
  // Role decides both the schema and the shape: a kunde form never even holds interneNotiz.
  const initial = adminView
    ? { kundeNotiz: projekt.bemerkung.kundeNotiz, interneNotiz: projekt.bemerkung.interneNotiz }
    : { kundeNotiz: projekt.bemerkung.kundeNotiz };
  const form = useSectionForm<{ kundeNotiz: string; interneNotiz?: string }>(
    initial,
    adminView ? bemerkungAdminSchema : bemerkungKundeSchema,
    save,
  );

  return (
    <SectionFrame
      id="bemerkung"
      icon={MessageSquareText}
      title="Bemerkungen"
      description="Hinweise zu Ihrem Projekt, die wir kennen sollten."
      dirty={form.dirty}
      saving={form.saving}
      onSave={() => run(form as never, toast)}
      onCancel={onCancel}
    >
      <TextareaField label="Ihre Bemerkung" rows={4} {...form.field(["kundeNotiz"])} />
      {adminView && (
        <div className="rounded-md bg-brand-secondary-light/70 p-4">
          <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
            <Lock className="size-4" aria-hidden /> Interne Notiz, für Vermieter nie sichtbar
          </p>
          <TextareaField label="Interne Notiz" rows={4} {...form.field(["interneNotiz"])} />
        </div>
      )}
    </SectionFrame>
  );
}

const SECTION_FORMS: Record<SectionKey, (props: Props) => React.JSX.Element> = {
  basisdaten: BasisdatenSection,
  mieter: MieterSectionForm,
  weitereZaehler: WeitereZaehlerSectionForm,
  preise: PreiseSectionForm,
  steuer: SteuerSectionForm,
  bemerkung: BemerkungSectionForm,
};

export function SingleSection({ sectionKey, ...props }: Props & { sectionKey: SectionKey }) {
  const Form = SECTION_FORMS[sectionKey];
  return <Form {...props} />;
}

/** Three answers, so an unanswered question never reads as "Nein". */
export function UmsatzsteuerField({
  value,
  onChange,
  className,
  label = "Umsatzsteuerpflichtig",
}: {
  value: boolean | null;
  onChange: (v: boolean | null) => void;
  className?: string;
  label?: string;
}) {
  return (
    <SelectField
      className={className}
      label={label}
      value={value === null ? "" : value ? "ja" : "nein"}
      onChange={(v) => onChange(v === "" ? null : v === "ja")}
      placeholder="Bitte wählen"
      options={[
        { value: "ja", label: "Ja, umsatzsteuerpflichtig" },
        { value: "nein", label: "Nein, Kleinunternehmerregelung" },
      ]}
    />
  );
}
