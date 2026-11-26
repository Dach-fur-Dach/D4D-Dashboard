"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

/** Two steps on purpose: deleting removes the building with its Wohnungen and Zähler and cannot be undone. */
export function ProjektLoeschen({ id, objekt }: { id: string; objekt: string }) {
  const router = useRouter();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      await api.projekte.remove(id);
      toast.push({ tone: "success", title: "Projekt gelöscht", description: objekt });
      router.push("/admin");
    } catch (e) {
      toast.push({ tone: "danger", title: "Projekt konnte nicht gelöscht werden", description: e instanceof Error ? e.message : undefined });
      setAsking(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="glass-inner space-y-3 rounded-lg p-4" aria-labelledby="loeschen-h">
      <h2 id="loeschen-h" className="flex items-center gap-2 text-[15px] font-bold">
        <Trash2 className="size-4" aria-hidden /> Projekt löschen
      </h2>
      {asking ? (
        <>
          <p className="text-[13px] leading-[18px]">
            Wirklich löschen? Das Gebäude, seine Wohneinheiten und Zähler werden entfernt. Das lässt sich nicht rückgängig machen. Der Vermieter bleibt erhalten.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" loading={busy} onClick={() => void remove()} className="bg-danger text-white shadow-none">
              Ja, endgültig löschen
            </Button>
            <Button size="sm" variant="quiet" disabled={busy} onClick={() => setAsking(false)}>
              Abbrechen
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-[13px] leading-[18px] text-ink-soft">Nur möglich, solange keine Mieter mit Stromvertrag eingetragen sind.</p>
          <Button size="sm" variant="glass" onClick={() => setAsking(true)}>
            <Trash2 className="size-3.5" aria-hidden /> Projekt löschen
          </Button>
        </>
      )}
    </section>
  );
}
