"use client";

import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { useActiveProjekt } from "@/components/active-projekt";
import { OnboardingStats } from "@/components/uebersicht/onboarding-stats";
import { ServiceCards, TerminButton } from "@/components/uebersicht/service-cards";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";

export function UebersichtView() {
  const { activeId } = useActiveProjekt();
  const { data, error, loading, reload } = useAsync(() => api.projekte.mine(activeId), [activeId]);

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Wie weit Ihr Projekt ist und was als Nächstes kommt." actions={data && <TerminButton defaultEmail={data.basisdaten.kontakt.email} />} />
      {loading && !data && <LoadingBlocks rows={2} />}
      {error && !data && <ErrorState message={error.message} onRetry={reload} />}
      {data && (
        <div className="space-y-8">
          <OnboardingStats projekt={data} />
          <ServiceCards projekt={data} />
        </div>
      )}
    </>
  );
}
