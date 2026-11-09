"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarPlus, Video, X } from "lucide-react";
import { SECTION_LABEL, projektProgress, type KundeProjekt } from "@d4d/shared";
import { api } from "@/lib/api";
import { sectionHref } from "@/lib/sections";
import { useAsync } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { BookingDialog, downloadIcs, formatTermin } from "@/components/termin/booking-dialog";

const TERMINE_CHANGED = "d4d:termine-changed";

/** Header action: opens the booking dialog and tells the appointment list to refresh. */
export function TerminButton({ defaultEmail }: { defaultEmail: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="glass" size="sm" onClick={() => setOpen(true)}>
        <Video className="size-4 text-ink-soft" aria-hidden /> Termin buchen
      </Button>
      <BookingDialog open={open} onClose={() => setOpen(false)} defaultEmail={defaultEmail} onBooked={() => window.dispatchEvent(new Event(TERMINE_CHANGED))} />
    </>
  );
}

export function ServiceCards({ projekt }: { projekt: KundeProjekt }) {
  const toast = useToast();
  const termine = useAsync(() => api.termine.list(), []);
  const { reload } = termine;

  useEffect(() => {
    window.addEventListener(TERMINE_CHANGED, reload);
    return () => window.removeEventListener(TERMINE_CHANGED, reload);
  }, [reload]);

  const upcoming = (termine.data ?? []).filter((t) => t.status === "bestaetigt" && new Date(`${t.startsAt}:00`) > new Date());
  const { open } = projektProgress(projekt);

  async function cancel(id: string) {
    try {
      await api.termine.cancel(id);
      toast.push({ tone: "success", title: "Termin abgesagt" });
      termine.reload();
    } catch (e) {
      toast.push({ tone: "danger", title: "Termin konnte nicht abgesagt werden", description: e instanceof Error ? e.message : undefined });
    }
  }

  return (
    <>
      <div className="space-y-3">
        {open.length > 0 && (
          <div className="glass-inner flex flex-wrap items-center gap-2 rounded-lg px-4 py-3">
            <span className="text-[14px] font-semibold">Noch auszufüllen:</span>
            {open.map((k) => (
              <Link
                key={k}
                href={sectionHref(k)}
                className="rounded-[999px] bg-white px-3 py-1 text-[13px] font-semibold shadow-[inset_0_0_0_1px_rgba(86,96,105,0.35)] transition-colors hover:bg-brand-light"
              >
                {SECTION_LABEL[k]}
              </Link>
            ))}
          </div>
        )}

        {upcoming.slice(0, 2).map((t) => (
          <div key={t.id} className="glass-inner flex items-center justify-between gap-3 rounded-lg px-4 py-3">
            <p className="min-w-0 truncate text-[14px] leading-5">
              <span className="font-semibold">{formatTermin(t.startsAt)}</span> · {t.thema} · {t.personName}
            </p>
            <div className="flex shrink-0 gap-0.5">
              <button onClick={() => downloadIcs(t)} aria-label="In Kalender speichern" className="rounded-sm p-1.5 text-ink-soft hover:bg-black/5 hover:text-ink">
                <CalendarPlus className="size-4" aria-hidden />
              </button>
              <button onClick={() => cancel(t.id)} aria-label={`Termin am ${formatTermin(t.startsAt)} absagen`} className="rounded-sm p-1.5 text-ink-soft hover:bg-black/5 hover:text-danger">
                <X className="size-4" aria-hidden />
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
