"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ProjektSummary } from "@d4d/shared";
import { api } from "@/lib/api";

const STORAGE_KEY = "d4d-active-projekt";
const SAVED_EVENT = "d4d:projekt-saved";

/** Call after a section was saved so progress figures refresh without a reload. */
export const notifyProjektSaved = () => window.dispatchEvent(new Event(SAVED_EVENT));

interface ActiveProjekt {
  projekte: ProjektSummary[];
  activeId?: string;
  active?: ProjektSummary;
  select: (id: string) => void;
}

const Context = createContext<ActiveProjekt>({ projekte: [], select: () => undefined });

export const useActiveProjekt = () => useContext(Context);

function readStored() {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

/** A landlord can own several buildings: this holds the list and which one the pages show. */
export function ActiveProjektProvider({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const [projekte, setProjekte] = useState<ProjektSummary[]>([]);
  const [activeId, setActiveId] = useState<string>();

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = () =>
      api.projekte.listMine().then(
        (list) => {
          if (!live) return;
          setProjekte(list);
          setActiveId((cur) => {
            const wanted = cur ?? readStored();
            return list.some((p) => p.id === wanted) ? wanted : list[0]?.id;
          });
        },
        () => undefined,
      );
    void load();
    window.addEventListener(SAVED_EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(SAVED_EVENT, load);
    };
  }, [enabled]);

  const select = useCallback((id: string) => {
    setActiveId(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* selection lasts for this page load only */
    }
  }, []);

  const value = useMemo(
    () => ({ projekte, activeId, active: projekte.find((p) => p.id === activeId), select }),
    [projekte, activeId, select],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
