"use client";

import { useState } from "react";
import { Building2, Euro, FileCheck2, FileText, Gauge, Lock, MessageSquareText, Pencil, Users } from "lucide-react";
import { SECTION_KEYS, isAdminProjekt, type Adresse, type Projekt, type SectionKey } from "@d4d/shared";
import { Button } from "@/components/ui/button";
import { formatBytes, formatDate, formatDecimal } from "@/lib/utils";
import { SectionHeader, type SectionHeading } from "./section-frame";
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

const showDate = (v: Raw) => show(v, formatDate);
const showNumber = (v: Raw, unit: string) => (isBlank(v) ? <Missing /> : `${formatDecimal(Number(v))} ${unit}`);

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
          <dt className="text-[13px] font-semibold leading-5 text-ink-soft sm:py-0.5">{label}</dt>
          <dd className="-mt-2 break-words text-[15px] leading-6 sm:mt-0">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2 border-t border-white/70 pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-soft">{title}</h3>
      {children}
    </div>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (rows.length === 0) return <p className="rounded-md bg-white/55 px-4 py-6 text-center text-[14px] text-ink-soft">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-md bg-white/55 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.9)]">
      <table className="w-full min-w-[560px] text-left text-[14px] leading-5">
        <thead>
          <tr className="border-b border-white/80">
            {head.map((h) => (
              <th key={h} scope="col" className="px-4 py-2.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-soft">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i} className="border-b border-white/60 last:border-b-0">
              {cells.map((c, j) => (
                <td key={j} className="px-4 py-2.5 align-top">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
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

function MieterSummary({ projekt }: { projekt: Projekt }) {
  return (
    <Table
      empty="Noch keine Mieter erfasst."
      head={["Wohnung", "Mieter", "Zählertyp", "Zählernummer", "Einbaudatum"]}
      rows={projekt.mieter.map((m) => [
        show(m.wohnung),
        show([m.vorname, m.name].filter((x) => !isBlank(x)).join(" ")),
        show(m.zaehler?.zaehlertyp),
        <>
          {show(m.zaehler?.nummerNeu)}
          {!isBlank(m.zaehler?.nummerAlt) && <span className="block text-[12px] text-ink-soft">alt: {m.zaehler.nummerAlt}</span>}
        </>,
        showDate(m.zaehler?.einbaudatum),
      ])}
    />
  );
}

function WeitereZaehlerSummary({ projekt }: { projekt: Projekt }) {
  return (
    <Table
      empty="Noch keine weiteren Zähler erfasst."
      head={["Art", "Zählernummer", "Einbaudatum"]}
      rows={projekt.weitereZaehler.map((z) => [show(z.art), show(z.nummer), showDate(z.einbaudatum)])}
    />
  );
}

function PreiseSummary({ projekt }: { projekt: Projekt }) {
  const p = projekt.preise;
  return (
    <Facts
      items={[
        ["Arbeitspreis PV-Strom", showNumber(p.arbeitspreisPv, "ct/kWh")],
        ["Arbeitspreis Reststrom", showNumber(p.arbeitspreisReststrom, "ct/kWh")],
        ["Grundgebühr", showNumber(p.grundgebuehr, "€/Monat")],
        ["Abschlag", showNumber(p.abschlag, "€/Monat")],
        ["Startdatum", showDate(p.startdatum)],
      ]}
    />
  );
}

function SteuerSummary({ projekt }: { projekt: Projekt }) {
  const s = projekt.steuer;
  const file = s.reststromtarif;
  return (
    <Facts
      items={[
        ["Umsatzsteuerpflichtig", s.umsatzsteuerpflichtig ? "Ja" : "Nein"],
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
      <div className="rounded-md bg-brand-secondary-light/70 p-4">
        <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
          <Lock className="size-4" aria-hidden /> Interne Notiz, für Vermieter nie sichtbar
        </p>
        <p className="whitespace-pre-wrap text-[15px] leading-6">{show(projekt.bemerkung.interneNotiz)}</p>
      </div>
    </>
  );
}

const SUMMARIES: Record<SectionKey, { heading: Omit<SectionHeading, "id">; Summary: (p: { projekt: Projekt }) => React.JSX.Element }> = {
  basisdaten: {
    heading: { icon: Building2, title: "Basisdaten", description: "Objektadresse, Kontakt und Rechnungsadresse des Vermieters." },
    Summary: BasisdatenSummary,
  },
  mieter: { heading: { icon: Users, title: "Mieter & Zähler", description: "Ein Eintrag pro Mieter mit seinem Zähler." }, Summary: MieterSummary },
  weitereZaehler: {
    heading: { icon: Gauge, title: "Weitere Zähler", description: "Allgemeinstrom, Wärmepumpe, PV-Erzeugung und Summenzähler." },
    Summary: WeitereZaehlerSummary,
  },
  preise: {
    heading: { icon: Euro, title: "Preise & Abschläge", description: "Arbeitspreise, Grundgebühr, Abschlag und Startdatum." },
    Summary: PreiseSummary,
  },
  steuer: {
    heading: { icon: FileCheck2, title: "Steuerliche Angaben", description: "Umsatzsteuer, USt-ID und Reststromtarif." },
    Summary: SteuerSummary,
  },
  bemerkung: {
    heading: { icon: MessageSquareText, title: "Bemerkungen", description: "Hinweise des Vermieters und die interne Notiz." },
    Summary: BemerkungSummary,
  },
};

/* ---------------- Read / edit toggle ---------------- */

function AdminSection({ sectionKey, projekt, onSave }: AdminProps & { sectionKey: SectionKey; projekt: Projekt }) {
  const [editing, setEditing] = useState(false);
  const { heading, Summary } = SUMMARIES[sectionKey];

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
    <section id={`section-${sectionKey}`} aria-labelledby={`h-${sectionKey}`} className="glass-inner scroll-mt-6 rounded-lg">
      <SectionHeader
        id={sectionKey}
        {...heading}
        action={
          <Button type="button" variant="glass" size="sm" onClick={() => setEditing(true)} aria-label={`${heading.title} bearbeiten`}>
            <Pencil className="size-3.5" aria-hidden /> Bearbeiten
          </Button>
        }
      />
      <div className="space-y-4 p-5 sm:p-6">
        <Summary projekt={projekt} />
      </div>
    </section>
  );
}

/** Admin detail: every section reads as plain facts until "Bearbeiten" opens its form. */
export function AdminSections({ projekt, onSave }: AdminProps) {
  if (!isAdminProjekt(projekt)) return null;
  return (
    <div className="space-y-5">
      {SECTION_KEYS.map((key) => (
        <AdminSection key={key} sectionKey={key} projekt={projekt} onSave={onSave} />
      ))}
    </div>
  );
}
