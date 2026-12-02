"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Plus, Search } from "lucide-react";
import { ROLE_LABEL, VERTRAGSSTATUS, VERTRAGSSTATUS_LABEL, type LastChange, type Vertragsstatus } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { cn, formatDateTime } from "@/lib/utils";
import { BereitschaftBadge, KontoBadge, StatusBadge } from "@/components/status-badge";
import { ProgressMeter } from "@/components/progress-meter";
import { buttonVariants } from "@/components/ui/button";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";

export function ProjektListe() {
  const { data, error, loading, reload } = useAsync(() => api.projekte.list(), []);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<Vertragsstatus | "alle">("alle");

  const counts = useMemo(() => {
    const c: Record<string, number> = { alle: data?.length ?? 0 };
    data?.forEach((p) => p.vertragsstatus && (c[p.vertragsstatus] = (c[p.vertragsstatus] ?? 0) + 1));
    return c;
  }, [data]);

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
        subtitle="Alle Vermieter-Projekte mit Fortschritt der Angaben und Stand der Einladung."
        actions={
          <Link href="/admin/projekte/neu" className={buttonVariants()}>
            <Plus className="size-4" aria-hidden /> Neues Projekt
          </Link>
        }
      />
      {loading && !data && <LoadingBlocks rows={2} />}
      {error && !data && <ErrorState message={error.message} onRetry={reload} />}
      {data && (
        <div className="space-y-4">
          <div className="glass-inner flex flex-col gap-4 rounded-lg p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-soft" aria-hidden />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Objekt, Vermieter oder E-Mail suchen"
                aria-label="Projekte durchsuchen"
                className="glass-field w-full rounded-sm py-2.5 pl-10 pr-3.5 text-[15px] leading-[22px] placeholder:text-ink-soft/70"
              />
            </div>
            <div role="group" aria-label="Nach Vertragsstatus filtern" className="flex flex-wrap gap-2">
              {(["alle", ...VERTRAGSSTATUS] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatus(s)}
                  aria-pressed={status === s}
                  className={cn(
                    "rounded-[999px] px-3.5 py-1.5 text-[13px] font-semibold transition-colors",
                    status === s ? "bg-brand text-on-brand shadow-soft" : "bg-white/60 text-ink hover:bg-white/90 shadow-[inset_0_0_0_1px_rgba(86,96,105,0.35)]",
                  )}
                >
                  {s === "alle" ? "Alle" : VERTRAGSSTATUS_LABEL[s]} <span className="opacity-75">{counts[s] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="glass-inner overflow-hidden rounded-lg">
            {rows.length === 0 ? (
              <p className="px-6 py-12 text-center text-[15px] text-ink-soft">Keine Projekte für diese Auswahl.</p>
            ) : (
              <div className="overflow-x-auto">
              <table className="w-full text-left text-[14px] leading-5">
                <thead className="bg-white/50 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-soft">
                  <tr>
                    <th scope="col" className="px-5 py-3">Objekt</th>
                    <th scope="col" className="hidden px-5 py-3 md:table-cell">Vermieter</th>
                    <th scope="col" className="px-5 py-3">Vertragsstatus</th>
                    <th scope="col" className="px-5 py-3">Abrechnungsbereit</th>
                    <th scope="col" className="hidden px-5 py-3 lg:table-cell">Angaben</th>
                    <th scope="col" className="hidden px-5 py-3 xl:table-cell">Zuletzt geändert</th>
                    <th scope="col" className="w-10 px-3 py-3"><span className="sr-only">Öffnen</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/70">
                  {rows.map((p) => (
                    <tr key={p.id} className="relative transition-colors hover:bg-white/55">
                      <td className="px-5 py-4 font-semibold">
                        <Link href={`/admin/projekte/${p.id}`} className="after:absolute after:inset-0 focus-visible:after:outline-[3px] focus-visible:after:-outline-offset-3 focus-visible:after:outline-ink">
                          {p.objekt}
                        </Link>
                      </td>
                      <td className="hidden px-5 py-4 md:table-cell">
                        {p.vermieterName}
                        <span className="block text-[12px] text-ink-soft">{p.vermieterEmail}</span>
                        <span className="mt-1 inline-block"><KontoBadge konto={p.konto} /></span>
                      </td>
                      <td className="px-5 py-4"><StatusBadge status={p.vertragsstatus} /></td>
                      <td className="px-5 py-4"><BereitschaftBadge bereitschaft={p.bereitschaft} /></td>
                      <td className="hidden px-5 py-4 lg:table-cell">
                        <ProgressMeter done={p.progress.complete} total={p.progress.required} label="Pflichtbereiche" />
                      </td>
                      <td className="hidden px-5 py-4 xl:table-cell"><LastChangeCell change={p.zuletztGeaendert} /></td>
                      <td className="px-3 py-4 text-ink-soft"><ChevronRight className="size-4" aria-hidden /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </div>
          <p className="text-[13px] text-ink-soft" aria-live="polite">{rows.length} von {data.length} Projekten</p>
        </div>
      )}
    </>
  );
}

function LastChangeCell({ change }: { change: LastChange | null }) {
  if (!change) return <span className="text-ink-soft">Noch keine Einträge</span>;
  return (
    <>
      {formatDateTime(change.at)}
      <span className="block text-[12px] text-ink-soft">
        {change.actorEmail} ({ROLE_LABEL[change.actorRole]})
      </span>
    </>
  );
}
