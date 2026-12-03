"use client";

import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { baueZeilen, type Vertragsdaten } from "./vertragsdaten";

/** Meters, tenancies, contracts and standard conditions of one Projekt, joined per meter. */
export function useVertragsdaten(projektId: string) {
  return useAsync<Vertragsdaten>(async () => {
    const [zaehler, belegungen, vertraege, konditionen] = await Promise.all([
      api.zaehler.list(projektId),
      api.belegungen.list(projektId),
      api.stromvertraege.list(projektId),
      api.konditionen.get(projektId),
    ]);
    return { belegungen, vertraege, konditionen, zeilen: baueZeilen(zaehler, belegungen, vertraege) };
  }, [projektId]);
}
