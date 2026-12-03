"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, Plus, Search } from "lucide-react";
import {
  ONBOARDING_STEPS,
  KONTO_STATUS_LABEL,
  ROLE_LABEL,
  VERTRAGSSTATUS,
  VERTRAGSSTATUS_LABEL,
  type KontoStatus,
  type LastChange,
  type ProjektListItem,
  type Vertragsstatus,
} from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { erledigtCount, naechsterSchritt } from "@/lib/onboarding-stand";
import { cn, formatDateTime } from "@/lib/utils";
import { BereitschaftBadge, StatusBadge } from "@/components/status-badge";
import { ProgressMeter } from "@/components/progress-meter";
import { buttonVariants } from "@/components/ui/button";
import { Table, TBody, TCell, TH, THead, TRow } from "@/components/ui/data-table";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";

type StatusFilter = Vertragsstatus | "alle";

export function ProjektListe() {
  const { data, error, loading, reload } = useAsync(() => api.projekte.list(), []);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<StatusFilter>("alle");

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data ?? []).filter(
      (p) =>
        (status === "alle" || p.vertragsstatus === status) &&
        (!needle || [p.objekt, p.vermieterName, p.vermieterEmail].some((v) => v.toLowerCase().includes(needle))),
    );
  }, [data, q, status]);

  return (
    <>
      <PageHeader
        title="Projekte"
        subtitle="Alle Vermieter-Projekte mit Onboarding-Fortschritt, Abrechnungsbereitschaft und Stand der Einladung."
        actions={
          <Link href="/admin/projekte/neu" className={buttonVariants({ variant: "dark" })}>
            <Plus className="size-4" aria-hidden /> Projekt anlegen
          </Link>
        }
      />
      {loading && !data && <LoadingBlocks rows={2} />}
      {error && !data && <ErrorState message={error.message} onRetry={reload} />}
      {data && (
        <div className="space-y-6">
          <Kennzahlen projekte={data} />
          <div className="glass-inner rounded-xl p-4 sm:p-6 xl:p-8">
            <Filter projekte={data} q={q} onQ={setQ} status={status} onStatus={setStatus} />
            {rows.length === 0 ? (
              <p className="py-12 text-center text-[15px] text-ink-muted">Keine Projekte für diese Auswahl.</p>
            ) : (
              <ProjektTabelle rows={rows} />
            )}
            <p className="mt-4 text-[13px] text-ink-muted" aria-live="polite">
              {rows.length} von {data.length} Projekten
            </p>
          </div>
        </div>
      )}
    </>
  );
}

function Kennzahlen({ projekte }: { projekte: ProjektListItem[] }) {
  const items: [label: string, value: number][] = [
    ["Projekte", projekte.length],
    ["Onboarding abgeschlossen", projekte.filter((p) => erledigtCount(p.onboarding) === ONBOARDING_STEPS.length).length],
    ["Abrechnungsbereit", projekte.filter((p) => p.bereitschaft.status === "bereit").length],
    ["Konto aktiv", projekte.filter((p) => p.konto === "aktiv").length],
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line shadow-[inset_0_0_0_1px_var(--line)] lg:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label} className="bg-surface px-5 py-4 xl:px-6 xl:py-5">
          <dt className="text-[12px] font-medium uppercase tracking-[0.08em] text-brand-ink">{label}</dt>
          <dd className="mt-1 text-[30px] font-medium leading-9 tracking-[-0.02em] tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Filter({
  projekte,
  q,
  onQ,
  status,
  onStatus,
}: {
  projekte: ProjektListItem[];
  q: string;
  onQ: (q: string) => void;
  status: StatusFilter;
  onStatus: (s: StatusFilter) => void;
}) {
  const countOf = (s: StatusFilter) => (s === "alle" ? projekte.length : projekte.filter((p) => p.vertragsstatus === s).length);
  return (
    <div className="mb-6 flex flex-col gap-4">
      <div className="relative w-full max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => onQ(e.target.value)}
          placeholder="Objekt, Vermieter oder E-Mail suchen"
          aria-label="Projekte durchsuchen"
          className="glass-field w-full rounded-sm py-2.5 pl-10 pr-3.5 text-[15px] leading-[22px] placeholder:text-ink-muted"
        />
      </div>
      <div role="group" aria-label="Nach Vertragsstatus filtern" className="flex flex-wrap gap-2">
        {(["alle", ...VERTRAGSSTATUS] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onStatus(s)}
            aria-pressed={status === s}
            className={cn(
              "rounded-[999px] px-3.5 py-1.5 text-[13px] font-medium transition-colors",
              status === s ? "bg-ink text-white" : "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-surface-grau",
            )}
          >
            {s === "alle" ? "Alle" : VERTRAGSSTATUS_LABEL[s]} <span className="tabular-nums opacity-70">{countOf(s)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ProjektTabelle({ rows }: { rows: ProjektListItem[] }) {
  return (
    // Fixed columns keep every row aligned; below the width they need, the table scrolls instead of squeezing names.
    <div className="md:overflow-x-auto">
      <Table caption="Projekte" className="md:min-w-[720px] md:table-fixed">
        <THead>
          <TH>Objekt</TH>
          <TH>Vermieter</TH>
          <TH className="md:w-[232px]">Status</TH>
          <TH className="md:w-[176px] 2xl:w-[200px]">Onboarding</TH>
          <TH className="hidden whitespace-nowrap 2xl:table-cell 2xl:w-[190px]">Zuletzt geändert</TH>
          <TH className="md:w-8">
            <span className="sr-only">Öffnen</span>
          </TH>
        </THead>
        <TBody>
          {rows.map((p) => (
            <ProjektZeile key={p.id} p={p} />
          ))}
        </TBody>
      </Table>
    </div>
  );
}

/** "Straße 1, 12345 Ort" as street and place on two lines; a label without comma stays on one. */
function splitObjekt(objekt: string): [strasse: string, ort: string] {
  const i = objekt.indexOf(", ");
  return i === -1 ? [objekt, ""] : [objekt.slice(0, i), objekt.slice(i + 2)];
}

function ProjektZeile({ p }: { p: ProjektListItem }) {
  const [strasse, ort] = splitObjekt(p.objekt);
  return (
    <TRow className="relative transition-colors hover:bg-surface-grau">
      {/* No label in front, so on phones the address reads left-aligned like a heading. */}
      <TCell className="[&>span]:flex-1 [&>span]:text-left">
        <Link
          href={`/admin/projekte/${p.id}`}
          className="block truncate font-medium after:absolute after:inset-0 focus-visible:after:outline-[3px] focus-visible:after:-outline-offset-3 focus-visible:after:outline-ink"
        >
          {strasse}
        </Link>
        {ort && <span className="block truncate text-[13px] text-ink-muted">{ort}</span>}
      </TCell>
      <TCell label="Vermieter">
        <span className="flex min-w-0 items-center justify-end gap-1.5 md:justify-start">
          <span className="truncate">{p.vermieterName || "Nicht angegeben"}</span>
          <EingeladenHaken konto={p.konto} />
        </span>
        <span className="block truncate text-[13px] text-ink-muted">{p.vermieterEmail || "Keine E-Mail"}</span>
      </TCell>
      <TCell label="Status">
        <span className="flex flex-col items-end gap-1 whitespace-nowrap md:items-start">
          <StatusBadge status={p.vertragsstatus} />
          <BereitschaftBadge bereitschaft={p.bereitschaft} labelled />
        </span>
      </TCell>
      <TCell label="Onboarding">
        <OnboardingStand stand={p.onboarding} />
      </TCell>
      <TCell label="Zuletzt geändert" className="md:hidden 2xl:table-cell">
        <LastChangeCell change={p.zuletztGeaendert} />
      </TCell>
      <TCell className="hidden text-ink-muted md:table-cell">
        <ChevronRight className="size-4" aria-hidden />
      </TCell>
    </TRow>
  );
}

/** A check after the name once the landlord was invited; nothing before. The label says whether the account is active. */
function EingeladenHaken({ konto }: { konto: KontoStatus }) {
  if (konto === "keine_einladung") return null;
  return (
    <span role="img" aria-label={KONTO_STATUS_LABEL[konto]} title={KONTO_STATUS_LABEL[konto]} className="shrink-0 text-success">
      <Check className="size-4" strokeWidth={2.25} aria-hidden />
    </span>
  );
}

/** Steps done, a bar and the next open step, each on one line so every row has the same height. */
function OnboardingStand({ stand }: { stand: ProjektListItem["onboarding"] }) {
  const done = erledigtCount(stand);
  const total = ONBOARDING_STEPS.length;
  return (
    <span className="block w-full">
      <ProgressMeter done={done} total={total} label="Schritte" />
      <span className="mt-1 block truncate text-[12px] text-ink-muted">{done < total ? `Als Nächstes: ${naechsterSchritt(stand).label}` : "Abgeschlossen"}</span>
    </span>
  );
}

function LastChangeCell({ change }: { change: LastChange | null }) {
  if (!change) return <span className="whitespace-nowrap text-[13px] text-ink-muted">Keine Änderungen</span>;
  return (
    <>
      <span className="block tabular-nums">{formatDateTime(change.at)}</span>
      <span className="block truncate text-[12px] text-ink-muted" title={`${change.actorEmail} (${ROLE_LABEL[change.actorRole]})`}>
        {change.actorEmail}
      </span>
    </>
  );
}
