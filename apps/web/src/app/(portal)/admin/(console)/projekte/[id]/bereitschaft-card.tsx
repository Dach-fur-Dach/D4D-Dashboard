"use client";

import { CheckCircle2, CircleAlert, ReceiptText, TriangleAlert } from "lucide-react";
import type { BereitschaftCheck } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { ErrorState, LoadingBlocks } from "@/components/page-state";
import { BereitschaftBadge } from "@/components/status-badge";

/* No warning color exists yet (docs/DESIGN.md Section 4.1), so a warning uses the muted tone. */
const STATUS_VIEW = {
  ok: { Icon: CheckCircle2, tone: "success", iconClass: "text-success", text: "Erfüllt" },
  offen: { Icon: CircleAlert, tone: "danger", iconClass: "text-danger", text: "Offen" },
  warnung: { Icon: TriangleAlert, tone: "muted", iconClass: "text-ink-soft", text: "Hinweis" },
} as const;

function sectionHref(section: NonNullable<BereitschaftCheck["section"]>) {
  return section === "vertragsstatus" ? "#vertragsstatus" : `#section-${section}`;
}

function CheckRow({ check }: { check: BereitschaftCheck }) {
  const { Icon, tone, iconClass, text } = STATUS_VIEW[check.status];
  return (
    <li className="flex items-start gap-3 py-3">
      <Icon className={cn("mt-0.5 size-4 shrink-0", iconClass)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold leading-5">{check.label}</p>
        <p className="text-[13px] leading-[18px] text-ink-soft">{check.detail}</p>
        {check.status !== "ok" && check.section && (
          <a href={sectionHref(check.section)} className="mt-1 inline-block text-[13px] font-medium underline underline-offset-2 hover:text-brand">
            Zum Abschnitt
          </a>
        )}
      </div>
      <Badge tone={tone}>{text}</Badge>
    </li>
  );
}

function SummaryLine({ offeneBlocker, warnungen }: { offeneBlocker: number; warnungen: number }) {
  const blocker = offeneBlocker === 0 ? "Alle Pflichtpunkte sind erfüllt." : `${offeneBlocker} ${offeneBlocker === 1 ? "Pflichtpunkt" : "Pflichtpunkte"} offen.`;
  const hinweise = warnungen === 0 ? "" : ` ${warnungen} ${warnungen === 1 ? "Hinweis" : "Hinweise"}.`;
  return <p className="text-[13px] leading-[18px] text-ink-soft">{blocker + hinweise}</p>;
}

/** Admin only. `version` changes after a save, so the checklist reloads with the new data. */
export function BereitschaftCard({ projektId, version }: { projektId: string; version: string }) {
  const { data, error, loading, reload } = useAsync(() => api.projekte.bereitschaft(projektId), [projektId, version]);

  return (
    <section className="glass-inner rounded-lg p-4" aria-labelledby="bereitschaft-h">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 id="bereitschaft-h" className="flex items-center gap-2 text-[15px] font-bold">
          <ReceiptText className="size-4" aria-hidden /> Abrechnungsbereitschaft
        </h2>
        {data && <BereitschaftBadge bereitschaft={data} />}
      </div>
      {loading && !data && <LoadingBlocks rows={1} />}
      {error && !data && <ErrorState message={error.message} onRetry={reload} />}
      {data && (
        <>
          <SummaryLine offeneBlocker={data.offeneBlocker} warnungen={data.warnungen} />
          <ul className="divide-y divide-white/70">
            {data.checks.map((c) => (
              <CheckRow key={c.key} check={c} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
