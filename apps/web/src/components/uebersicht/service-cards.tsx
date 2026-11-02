"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarClock, CalendarPlus, CheckCircle2, ClipboardCheck, MessageCircleQuestion, Video, X } from "lucide-react";
import { SECTION_KEYS, SECTION_LABEL, type KundeProjekt } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { BookingDialog, downloadIcs, formatTermin } from "@/components/termin/booking-dialog";
import { sectionState } from "@/components/meine-daten/section-nav";
import { SUGGESTIONS } from "@/components/chat/chat-panel";

const card = "glass-inner flex flex-col rounded-lg p-5";
const iconBox = "flex size-10 shrink-0 items-center justify-center rounded-md bg-brand-light";

export function ServiceCards({ projekt }: { projekt: KundeProjekt }) {
  const router = useRouter();
  const toast = useToast();
  const [booking, setBooking] = useState(false);
  const [q, setQ] = useState("");
  const termine = useAsync(() => api.termine.list(), []);

  const upcoming = (termine.data ?? []).filter((t) => t.status === "bestaetigt" && new Date(`${t.startsAt}:00`) > new Date());
  const open = SECTION_KEYS.filter((k) => sectionState(projekt, k) === "incomplete");

  const ask = (question: string) => {
    if (question.trim()) router.push(`/fragen-antworten?q=${encodeURIComponent(question.trim())}`);
  };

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
      <div className="grid items-stretch gap-5 md:grid-cols-2 2xl:grid-cols-3">
        {/* Termin */}
        <section className={card} aria-labelledby="termin-h">
          <div className="flex items-start gap-3">
            <span className={iconBox} aria-hidden>
              <CalendarClock className="size-5" />
            </span>
            <div>
              <h2 id="termin-h" className="text-[18px] font-bold leading-6">
                Gespräch mit dem Team
              </h2>
              <p className="text-[14px] leading-5 text-ink-soft">Fragen zu Kickoff, Zählern oder Preisen? Buchen Sie 30 Minuten mit uns.</p>
            </div>
          </div>

          {upcoming.length > 0 && (
            <ul className="mt-4 space-y-2" aria-label="Ihre Termine">
              {upcoming.slice(0, 3).map((t) => (
                <li key={t.id} className="rounded-md bg-black/[0.04] px-3 py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold leading-5">{formatTermin(t.startsAt)}</p>
                      <p className="truncate text-[13px] leading-[18px] text-ink-soft">
                        {t.thema} · {t.personName}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-0.5">
                      <button onClick={() => downloadIcs(t)} aria-label="In Kalender speichern" className="rounded-sm p-1.5 text-ink-soft hover:bg-black/5 hover:text-ink">
                        <CalendarPlus className="size-4" aria-hidden />
                      </button>
                      <button onClick={() => cancel(t.id)} aria-label={`Termin am ${formatTermin(t.startsAt)} absagen`} className="rounded-sm p-1.5 text-ink-soft hover:bg-black/5 hover:text-danger">
                        <X className="size-4" aria-hidden />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <Button className="mt-auto self-start" onClick={() => setBooking(true)}>
            <Video className="size-4" aria-hidden /> Termin buchen
          </Button>
        </section>

        {/* Schnelle Frage */}
        <section className={card} aria-labelledby="frage-h">
          <div className="flex items-start gap-3">
            <span className={iconBox} aria-hidden>
              <MessageCircleQuestion className="size-5" />
            </span>
            <div>
              <h2 id="frage-h" className="text-[18px] font-bold leading-6">
                Schnelle Frage
              </h2>
              <p className="text-[14px] leading-5 text-ink-soft">Unsere Wissensbasis antwortet sofort, mit Quellen.</p>
            </div>
          </div>
          <form
            className="mt-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              ask(q);
            }}
          >
            <label htmlFor="quick-q" className="sr-only">
              Ihre Frage
            </label>
            <input
              id="quick-q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="z. B. Was ist ein Messkonzept?"
              className="glass-field min-w-0 flex-1 rounded-sm px-3.5 py-2.5 text-[14px] leading-5 placeholder:text-ink-soft/70"
            />
            <Button type="submit" variant="glass" size="icon" disabled={!q.trim()} aria-label="Frage stellen">
              <ArrowRight className="size-4" aria-hidden />
            </Button>
          </form>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {SUGGESTIONS.slice(0, 3).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => ask(s)}
                className="rounded-[999px] bg-white px-3 py-1.5 text-[12px] font-semibold leading-[18px] shadow-[inset_0_0_0_1px_rgba(86,96,105,0.35)] transition-colors hover:bg-brand-light"
              >
                {s}
              </button>
            ))}
          </div>
          <Link href="/fragen-antworten" className="mt-auto inline-flex items-center gap-1.5 pt-4 text-[14px] font-semibold hover:underline">
            Alle Fragen & Antworten <ArrowRight className="size-4" aria-hidden />
          </Link>
        </section>

        {/* Offene Angaben */}
        <section className={` md:col-span-2 2xl:col-span-1`} aria-labelledby="offen-h">
          <div className="flex items-start gap-3">
            <span className={iconBox} aria-hidden>
              {open.length === 0 ? <CheckCircle2 className="size-5" /> : <ClipboardCheck className="size-5" />}
            </span>
            <div>
              <h2 id="offen-h" className="text-[18px] font-bold leading-6">
                Offene Angaben
              </h2>
              <p className="text-[14px] leading-5 text-ink-soft">
                {open.length === 0 ? "Alle Pflichtangaben sind vollständig." : `${open.length} ${open.length === 1 ? "Bereich braucht" : "Bereiche brauchen"} noch Ihre Angaben.`}
              </p>
            </div>
          </div>
          {open.length > 0 && (
            <ul className="mt-4 space-y-1.5">
              {open.map((k) => (
                <li key={k}>
                  <Link
                    href={`/meine-daten#section-${k}`}
                    className="flex items-center justify-between rounded-md bg-black/[0.04] px-3 py-2 text-[14px] font-medium leading-5 transition-colors hover:bg-brand-light"
                  >
                    {SECTION_LABEL[k]} <ArrowRight className="size-4 text-ink-soft" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/meine-daten" className="mt-auto inline-flex items-center gap-1.5 pt-4 text-[14px] font-semibold hover:underline">
            Zu Meine Daten <ArrowRight className="size-4" aria-hidden />
          </Link>
        </section>
      </div>

      <BookingDialog
        open={booking}
        onClose={() => setBooking(false)}
        defaultEmail={projekt.basisdaten.kontakt.email}
        onBooked={() => termine.reload()}
      />
    </>
  );
}
