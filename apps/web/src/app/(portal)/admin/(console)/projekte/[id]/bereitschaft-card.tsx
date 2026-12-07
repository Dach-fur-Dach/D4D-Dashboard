"use client";

import { CheckCircle2, CircleAlert, ReceiptText, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { BereitschaftCheck, BereitschaftCheckKey } from "@d4d/shared";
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

/** The panel of this page where each check is fixed. Lücken in den Abrechnungen are fixed in /admin/abrechnung. */
const ANKER: Record<BereitschaftCheckKey, string | null> = {
  vertragsstatus: "#vertragsstatus",
  preise: "#konditionen",
  reststrom: "#netzdaten",
  netz: "#netzdaten",
  unterschrift: "#netzdaten",
  summenzaehler: "#zaehler",
  wohnungZaehler: "#zaehler",
  wohnungVertrag: "#vertraege",
  doppelteWohnungen: "#zaehler",
  meloMalo: "#zaehler",
  abrechnungsluecken: null,
  steuer: "#section-steuer",
};

function CheckRow({ check }: { check: BereitschaftCheck }) {
  const { Icon, tone, iconClass, text } = STATUS_VIEW[check.status];
  return (
    <li className="flex items-start gap-3 py-3 xl:border-b xl:border-line">
      <Icon className={cn("mt-0.5 size-4 shrink-0", iconClass)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold leading-5">{check.label}</p>
        <p className="text-[13px] leading-[18px] text-ink-muted">{check.detail}</p>
        {check.status !== "ok" && ANKER[check.key] && (
          <a href={ANKER[check.key]!} className="mt-1 inline-block text-[13px] font-medium text-brand-ink underline underline-offset-2">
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

/** Open points first; the fulfilled ones stay folded so the list shows what is left to do. */
function CheckListe({ checks }: { checks: BereitschaftCheck[] }) {
  const [alleZeigen, setAlleZeigen] = useState(false);
  const offen = checks.filter((c) => c.status !== "ok").sort((a, b) => (a.status === b.status ? 0 : a.status === "offen" ? -1 : 1));
  const erfuellt = checks.filter((c) => c.status === "ok");
  const sichtbar = alleZeigen ? [...offen, ...erfuellt] : offen;
  return (
    <>
      {sichtbar.length > 0 && (
        <ul className="grid divide-y divide-line xl:grid-cols-2 xl:gap-x-12 xl:divide-y-0">
          {sichtbar.map((c) => (
            <CheckRow key={c.key} check={c} />
          ))}
        </ul>
      )}
      {erfuellt.length > 0 && (
        <button
          type="button"
          onClick={() => setAlleZeigen((z) => !z)}
          aria-expanded={alleZeigen}
          className="mt-3 text-[13px] font-medium text-brand-ink underline underline-offset-2"
        >
          {alleZeigen ? "Erfüllte Punkte ausblenden" : `${erfuellt.length} erfüllte ${erfuellt.length === 1 ? "Punkt" : "Punkte"} anzeigen`}
        </button>
      )}
    </>
  );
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
      {data && <CheckListe checks={data.checks} />}
    </AdminPanel>
  );
}
