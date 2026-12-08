"use client";

import { useState } from "react";
import { Building2, FileCheck2, FileText, Lock, MessageSquareText, Pencil } from "lucide-react";
import { isAdminProjekt, type Adresse, type Projekt, type SectionKey } from "@d4d/shared";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/utils";
import { AdminPanel } from "@/components/admin/admin-panel";
import { SingleSection } from "./sections";

type SectionProps = React.ComponentProps<typeof SingleSection>;
type AdminProps = Omit<SectionProps, "sectionKey" | "onCancel" | "role">;

/* ---------------- Value formatting ---------------- */

/** Imported projects can hold null where the types promise a string (decided 2026-11-18). */
type Raw = string | number | null | undefined;

const isBlank = (v: Raw) => v == null || String(v).trim() === "";

function Missing() {
  return <span className="italic text-ink-soft">Nicht angegeben</span>;
}

function show(v: Raw, format: (x: string) => React.ReactNode = (x) => x) {
  return isBlank(v) ? <Missing /> : format(String(v).trim());
}

function addressLine(a: Adresse | null | undefined) {
  if (!a) return "";
  const street = [a.strasse, a.hausnummer].filter((x) => !isBlank(x)).join(" ");
  const town = [a.plz, a.ort].filter((x) => !isBlank(x)).join(" ");
  return [street, town].filter(Boolean).join(", ");
}

/* ---------------- Layout pieces ---------------- */

function Facts({ items }: { items: [label: string, value: React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[minmax(140px,max-content)_1fr]">
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-[13px] leading-5 text-ink-muted sm:py-0.5">{label}</dt>
          <dd className="-mt-2 break-words text-[15px] leading-6 sm:mt-0">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2 border-t border-line pt-5 first:border-t-0 first:pt-0">
      <h3 className="text-[12px] font-medium uppercase tracking-[0.08em] text-brand-ink">{title}</h3>
      {children}
    </div>
  );
}

/* ---------------- Summaries ---------------- */

function BasisdatenSummary({ projekt }: { projekt: Projekt }) {
  const { objektadresse, kontakt, rechnungsadresse } = projekt.basisdaten;
  const objekt = addressLine(objektadresse);
  const rechnung = addressLine(rechnungsadresse);
  const name = [kontakt?.vorname, kontakt?.nachname].filter((x) => !isBlank(x)).join(" ");
  return (
    <>
      <Group title="Objektadresse">
        <Facts items={[["Adresse", show(objekt)]]} />
      </Group>
      <Group title="Kontakt">
        <Facts
          items={[
            ["Name", show(name)],
            ["E-Mail", show(kontakt?.email, (e) => <a className="underline underline-offset-2" href={`mailto:${e}`}>{e}</a>)],
            ["Telefon", show(kontakt?.telefon, (t) => <a className="underline underline-offset-2" href={`tel:${t.replace(/\s/g, "")}`}>{t}</a>)],
          ]}
        />
      </Group>
      <Group title="Rechnungsadresse">
        <Facts items={[["Adresse", rechnung && rechnung === objekt ? "Wie Objektadresse" : show(rechnung)]]} />
      </Group>
    </>
  );
}

function SteuerSummary({ projekt }: { projekt: Projekt }) {
  const s = projekt.steuer;
  const file = s.reststromtarif;
  return (
    <Facts
      items={[
        ["Umsatzsteuerpflichtig", s.umsatzsteuerpflichtig === null ? "Nicht angegeben" : s.umsatzsteuerpflichtig ? "Ja" : "Nein"],
        ...(s.umsatzsteuerpflichtig ? [["USt-ID", show(s.ustId)] as [string, React.ReactNode]] : []),
        [
          "Reststromtarif",
          file ? (
            <span className="inline-flex items-center gap-2">
              <FileText className="size-4 shrink-0" aria-hidden /> {file.name}
              <span className="text-[13px] text-ink-soft">({formatBytes(file.size)})</span>
            </span>
          ) : (
            <Missing />
          ),
        ],
      ]}
    />
  );
}

function BemerkungSummary({ projekt }: { projekt: Projekt }) {
  return (
    <>
      <Group title="Bemerkung des Vermieters">
        <p className="whitespace-pre-wrap text-[15px] leading-6">{show(projekt.bemerkung.kundeNotiz)}</p>
      </Group>
      <div className="rounded-md bg-brand-secondary-light p-4">
        <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
          <Lock className="size-4" aria-hidden /> Interne Notiz, für Vermieter nie sichtbar
        </p>
        <p className="whitespace-pre-wrap text-[15px] leading-6">{show(projekt.bemerkung.interneNotiz)}</p>
      </div>
    </>
  );
}

/* Zähler, Mieter and prices moved to the onboarding model (Zähler, Stromverträge, Standardkonditionen panels). */
const ADMIN_SECTION_KEYS = ["basisdaten", "steuer", "bemerkung"] as const satisfies readonly SectionKey[];
type AdminSectionKey = (typeof ADMIN_SECTION_KEYS)[number];

interface SummaryEntry {
  icon: typeof Building2;
  title: string;
  description: string;
  Summary: (p: { projekt: Projekt }) => React.JSX.Element;
}

const SUMMARIES: Record<AdminSectionKey, SummaryEntry> = {
  basisdaten: { icon: Building2, title: "Basisdaten", description: "Objektadresse, Kontakt und Rechnungsadresse des Vermieters.", Summary: BasisdatenSummary },
  steuer: { icon: FileCheck2, title: "Steuerliche Angaben", description: "Umsatzsteuer, USt-ID und Reststromtarif.", Summary: SteuerSummary },
  bemerkung: { icon: MessageSquareText, title: "Bemerkungen", description: "Hinweise des Vermieters und die interne Notiz.", Summary: BemerkungSummary },
};

/* ---------------- Read / edit toggle ---------------- */

function AdminSection({ sectionKey, projekt, onSave }: AdminProps & { sectionKey: AdminSectionKey; projekt: Projekt }) {
  const [editing, setEditing] = useState(false);
  const { Summary, ...heading } = SUMMARIES[sectionKey];

  if (editing) {
    return (
      <SingleSection
        sectionKey={sectionKey}
        projekt={projekt}
        role="admin"
        onCancel={() => setEditing(false)}
        onSave={async (key, data) => {
          await onSave(key, data);
          setEditing(false);
        }}
      />
    );
  }

  return (
    <AdminPanel
      id={`section-${sectionKey}`}
      {...heading}
      actions={
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(true)} aria-label={`${heading.title} bearbeiten`}>
          <Pencil className="size-3.5" aria-hidden /> Bearbeiten
        </Button>
      }
    >
      <div className="space-y-5">
        <Summary projekt={projekt} />
      </div>
    </AdminPanel>
  );
}

/** Admin detail: Basisdaten, Steuer and Bemerkungen read as plain facts until "Bearbeiten" opens their form. */
export function AdminSections({ projekt, onSave }: AdminProps) {
  if (!isAdminProjekt(projekt)) return null;
  return (
    <div className="space-y-6">
      {ADMIN_SECTION_KEYS.map((key) => (
        <AdminSection key={key} sectionKey={key} projekt={projekt} onSave={onSave} />
      ))}
    </div>
  );
}
