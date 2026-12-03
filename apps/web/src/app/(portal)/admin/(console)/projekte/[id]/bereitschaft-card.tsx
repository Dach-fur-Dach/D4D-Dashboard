"use client";

import { CheckCircle2, CircleAlert, ReceiptText, TriangleAlert } from "lucide-react";
import type { BereitschaftCheck, BereitschaftSection } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { ErrorState, LoadingBlocks } from "@/components/page-state";
import { AdminPanel } from "@/components/admin/admin-panel";
import { BereitschaftBadge } from "@/components/status-badge";

const STATUS_VIEW = {
  ok: { Icon: CheckCircle2, tone: "success", iconClass: "text-success", text: "Erfüllt" },
  offen: { Icon: CircleAlert, tone: "danger", iconClass: "text-danger", text: "Offen" },
  warnung: { Icon: TriangleAlert, tone: "warning", iconClass: "text-warning", text: "Hinweis" },
} as const;

/* Mieter, Zähler and prices now live in the onboarding panels of this page. */
const ANKER: Record<NonNullable<BereitschaftSection>, string> = {
  vertragsstatus: "#vertragsstatus",
  basisdaten: "#section-basisdaten",
  mieter: "#vertraege",
  weitereZaehler: "#zaehler",
  preise: "#konditionen",
  steuer: "#section-steuer",
  bemerkung: "#section-bemerkung",
};

function CheckRow({ check }: { check: BereitschaftCheck }) {
  const { Icon, tone, iconClass, text } = STATUS_VIEW[check.status];
  return (
    <li className="flex items-start gap-3 py-3 xl:border-b xl:border-line">
      <Icon className={cn("mt-0.5 size-4 shrink-0", iconClass)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold leading-5">{check.label}</p>
        <p className="text-[13px] leading-[18px] text-ink-muted">{check.detail}</p>
        {check.status !== "ok" && check.section && (
          <a href={ANKER[check.section]} className="mt-1 inline-block text-[13px] font-medium text-brand-ink underline underline-offset-2">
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
  return <>{blocker + hinweise}</>;
}

/** Admin only. `version` changes after a save, so the checklist reloads with the new data. */
export function BereitschaftCard({ projektId, version }: { projektId: string; version: string }) {
  const { data, error, loading, reload } = useAsync(() => api.projekte.bereitschaft(projektId), [projektId, version]);

  return (
    <AdminPanel
      id="bereitschaft"
      icon={ReceiptText}
      title="Abrechnungsbereitschaft"
      description={data ? <SummaryLine offeneBlocker={data.offeneBlocker} warnungen={data.warnungen} /> : undefined}
      actions={data && <BereitschaftBadge bereitschaft={data} />}
    >
      {loading && !data && <LoadingBlocks rows={1} />}
      {error && !data && <ErrorState message={error.message} onRetry={reload} />}
      {data && (
        <ul className="grid divide-y divide-line xl:grid-cols-2 xl:gap-x-12 xl:divide-y-0">
          {data.checks.map((c) => (
            <CheckRow key={c.key} check={c} />
          ))}
        </ul>
      )}
    </AdminPanel>
  );
}
