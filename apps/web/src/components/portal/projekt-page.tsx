"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import { isPortalUnlocked, type KundeProjekt } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { useActiveProjekt } from "@/components/active-projekt";
import { buttonVariants } from "@/components/ui/button";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";

export const objektLine = (p: KundeProjekt) => {
  const a = p.basisdaten.objektadresse;
  return `${a.strasse} ${a.hausnummer}, ${a.plz} ${a.ort}`.trim();
};

/** Loads the active projekt for a portal page and shows a locked state until portal access is granted. */
export function ProjektPage({ title, children }: { title: string; children: (projekt: KundeProjekt) => React.ReactNode }) {
  const { activeId } = useActiveProjekt();
  const { data, error, loading, reload } = useAsync(() => api.projekte.mine(activeId), [activeId]);
  return (
    <>
      <PageHeader title={title} subtitle={data ? objektLine(data) : undefined} />
      {loading && !data && <LoadingBlocks rows={2} />}
      {error && !data && <ErrorState message={error.message} onRetry={reload} />}
      {data && !isPortalUnlocked(data.vertragsstatus) && (
        <div className="glass-inner flex flex-col items-start gap-3 rounded-lg p-6">
          <Lock className="size-6" aria-hidden />
          <h2 className="text-[20px] font-bold leading-7">Dieser Bereich wird freigeschaltet</h2>
          <p className="max-w-xl text-[15px] leading-6 text-ink-soft">
            Sobald die Schritte 1 bis 4 abgeschlossen sind, erhalten Sie Zugang zu allen Bereichen. Bis dahin finden Sie Ihren Stand im Dashboard.
          </p>
          <Link href="/uebersicht" className={buttonVariants()}>
            Zum Dashboard
          </Link>
        </div>
      )}
      {data && isPortalUnlocked(data.vertragsstatus) && children(data)}
    </>
  );
}
