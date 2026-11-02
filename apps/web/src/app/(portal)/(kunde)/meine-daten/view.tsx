"use client";

import { useEffect, useState } from "react";
import type { KundeProjekt, Projekt, SectionKey } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";
import { ProjectHero } from "@/components/meine-daten/project-hero";
import { SectionNav } from "@/components/meine-daten/section-nav";
import { AllSections } from "@/components/meine-daten/sections";

export function MeineDatenView() {
  const { data, error, loading, reload } = useAsync(() => api.projekte.mine(), []);
  const [projekt, setProjekt] = useState<KundeProjekt | Projekt>();

  useEffect(() => {
    if (data) setProjekt(data);
  }, [data]);

  // Jump to #section-x after the async content has mounted.
  useEffect(() => {
    if (projekt && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [projekt?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHeader title="Meine Daten" subtitle="Ihre Angaben zu Objekt, Mietern, Zählern und Preisen." />
      {loading && !projekt && <LoadingBlocks />}
      {error && !projekt && <ErrorState message={error.message} onRetry={reload} />}
      {projekt && (
        <div className="space-y-5">
          <ProjectHero projekt={projekt} />
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
            <div className="order-2 min-w-0 xl:order-1">
              <AllSections
                key={projekt.id}
                projekt={projekt}
                role="kunde"
                onSave={async (key: SectionKey, d: unknown) => {
                  setProjekt(await api.projekte.saveSection(projekt.id, key, d));
                }}
              />
            </div>
            <div className="order-1 xl:sticky xl:top-5 xl:order-2">
              <SectionNav projekt={projekt} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
