"use client";

import { useEffect, useState } from "react";
import { type KundeProjekt, type Projekt, type SectionKey } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { notifyProjektSaved, useActiveProjekt } from "@/components/active-projekt";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";
import { SectionPager, SectionSteps } from "@/components/meine-daten/section-steps";
import { SingleSection } from "@/components/meine-daten/sections";
import { objektLine } from "@/components/portal/projekt-page";

export function SectionView({ sectionKey }: { sectionKey: SectionKey }) {
  const { activeId } = useActiveProjekt();
  const { data, error, loading, reload } = useAsync(() => api.projekte.mine(activeId), [activeId]);
  const [projekt, setProjekt] = useState<KundeProjekt | Projekt>();

  useEffect(() => {
    if (data) setProjekt(data);
  }, [data]);

  return (
    <>
      <PageHeader title="Meine Daten" subtitle={projekt ? objektLine(projekt) : undefined} />
      {loading && !projekt && <LoadingBlocks />}
      {error && !projekt && <ErrorState message={error.message} onRetry={reload} />}
      {projekt && (
        <>
          <SectionSteps projekt={projekt} current={sectionKey} />
          <SingleSection
            key={`${projekt.id}-${sectionKey}`}
            sectionKey={sectionKey}
            projekt={projekt}
            role="kunde"
            onSave={async (key, d) => {
              setProjekt(await api.projekte.saveSection(projekt.id, key, d));
              notifyProjektSaved();
            }}
          />
          <SectionPager current={sectionKey} />
        </>
      )}
    </>
  );
}
