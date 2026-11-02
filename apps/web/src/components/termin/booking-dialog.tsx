"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarCheck, CalendarPlus, Check, Loader2, X } from "lucide-react";
import { TERMIN_THEMEN, type DayAvailability, type TeamMember, type Termin, type TerminThema } from "@d4d/shared";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { TextField, TextareaField } from "@/components/ui/fields";

const STEPS = ["Thema", "Ansprechperson", "Zeitpunkt", "Bestätigung"] as const;

const dayFmt = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "short" });
const longFmt = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const parse = (key: string) => new Date(`${key}:00`); // "2026-11-04T10:00" as local time

export const formatTermin = (startsAt: string) => `${longFmt.format(parse(startsAt))}, ${startsAt.slice(11, 16)} Uhr`;

/** Calendar file so the appointment can go into any calendar app. */
export function downloadIcs(t: Termin) {
  const start = parse(t.startsAt);
  const end = new Date(start.getTime() + t.dauerMin * 60000);
  const f = (d: Date) =>
    `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}00`;
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Dach fuer Dach//Kundenportal//DE",
    "BEGIN:VEVENT",
    `UID:${t.id}@portal.dachfuerdach.test`,
    `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(start)}`,
    `DTEND:${f(end)}`,
    `SUMMARY:Gespräch mit Dach für Dach: ${t.thema}`,
    `DESCRIPTION:Ansprechperson: ${t.personName}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = "termin-dach-fuer-dach.ics";
  a.click();
  URL.revokeObjectURL(a.href);
}

export function BookingDialog({
  open,
  onClose,
  defaultEmail,
  defaultThema,
  onBooked,
}: {
  open: boolean;
  onClose: () => void;
  defaultEmail: string;
  defaultThema?: TerminThema;
  onBooked?: (t: Termin) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const [thema, setThema] = useState<TerminThema | "">("");
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [personId, setPersonId] = useState("");
  const [days, setDays] = useState<DayAvailability[]>();
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [email, setEmail] = useState(defaultEmail);
  const [nachricht, setNachricht] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [emailError, setEmailError] = useState<string>();
  const [done, setDone] = useState<Termin>();

  // open / close the native dialog and reset the flow each time it opens
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setStep(defaultThema ? 1 : 0);
      setThema(defaultThema ?? "");
      setPersonId("");
      setDays(undefined);
      setDate("");
      setTime("");
      setEmail(defaultEmail);
      setNachricht("");
      setError(undefined);
      setEmailError(undefined);
      setDone(undefined);
      d.showModal();
      api.termine.team().then(setTeam);
    }
    if (!open && d.open) d.close();
  }, [open, defaultEmail, defaultThema]);

  async function pickPerson(id: string) {
    setPersonId(id);
    setDate("");
    setTime("");
    setDays(undefined);
    setError(undefined);
    setStep(2);
    setDays(await api.termine.availability(id));
  }

  async function book() {
    setError(undefined);
    setEmailError(undefined);
    setBusy(true);
    try {
      const t = await api.termine.book({ thema: thema as TerminThema, personId, startsAt: `${date}T${time}`, email, nachricht });
      setDone(t);
      onBooked?.(t);
    } catch (e) {
      if (e instanceof ApiError && e.issues?.some((i) => i.path[0] === "email")) setEmailError(e.issues.find((i) => i.path[0] === "email")?.message);
      else setError(e instanceof Error ? e.message : "Der Termin konnte nicht gebucht werden.");
      // a taken slot: reload availability and send the user back to the picker
      if (e instanceof ApiError && !e.issues) {
        setDays(await api.termine.availability(personId));
        setTime("");
        setStep(2);
      }
    } finally {
      setBusy(false);
    }
  }

  const person = team.find((p) => p.id === personId);
  const day = days?.find((d) => d.date === date);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="booking-h"
      className="m-auto w-[min(640px,calc(100vw-1.5rem))] rounded-xl border-0 bg-white p-0 text-ink shadow-[0_30px_80px_rgba(28,28,28,0.28)] backdrop:bg-ink/35 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[min(86dvh,720px)] flex-col">
        <header className="flex items-start justify-between gap-4 px-6 pt-6">
          <div>
            <h2 id="booking-h" className="text-[24px] font-bold leading-8">
              {done ? "Termin gebucht" : "Gespräch mit unserem Team buchen"}
            </h2>
            {!done && <p className="text-[14px] leading-5 text-ink-soft">30 Minuten, per Telefon oder Videocall.</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Schließen" className="rounded-sm p-2 text-ink-soft hover:bg-black/5 hover:text-ink">
            <X className="size-5" aria-hidden />
          </button>
        </header>

        {!done && (
          <ol className="mx-6 mt-5 flex gap-2" aria-label="Fortschritt">
            {STEPS.map((s, i) => (
              <li key={s} className="min-w-0 flex-1" aria-current={i === step ? "step" : undefined}>
                <div className={cn("h-1.5 rounded-full", i < step ? "bg-brand" : i === step ? "bg-brand-secondary" : "bg-black/10")} />
                <p className={cn("mt-1.5 truncate text-[12px] leading-[18px]", i === step ? "font-semibold text-ink" : "text-ink-soft")}>
                  {i + 1}. {s}
                </p>
              </li>
            ))}
          </ol>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {done ? (
            <div className="space-y-5 text-center">
              <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-brand-light">
                <CalendarCheck className="size-7" aria-hidden />
              </span>
              <div>
                <p className="text-[18px] font-bold leading-7">{formatTermin(done.startsAt)}</p>
                <p className="text-[15px] leading-6 text-ink-soft">
                  {done.thema} mit {done.personName}. Eine Bestätigung geht (simuliert) an {done.email}.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <Button variant="glass" onClick={() => downloadIcs(done)}>
                  <CalendarPlus className="size-4" aria-hidden /> In Kalender speichern
                </Button>
                <Button onClick={onClose}>Fertig</Button>
              </div>
            </div>
          ) : step === 0 ? (
            <fieldset>
              <legend className="mb-3 text-[15px] font-semibold">Worum geht es?</legend>
              <div className="grid gap-2">
                {TERMIN_THEMEN.map((t) => (
                  <label
                    key={t}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-md px-4 py-3 text-[15px] shadow-[inset_0_0_0_1px_rgba(86,96,105,0.35)] transition-colors hover:bg-black/[0.03] has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink",
                      thema === t && "bg-brand-light shadow-[inset_0_0_0_2px_var(--brand)]",
                    )}
                  >
                    <input type="radio" name="thema" className="sr-only" checked={thema === t} onChange={() => setThema(t)} />
                    <span className={cn("flex size-5 items-center justify-center rounded-full border", thema === t ? "border-ink bg-ink text-white" : "border-ink-soft")}>
                      {thema === t && <Check className="size-3" aria-hidden />}
                    </span>
                    {t}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : step === 1 ? (
            <fieldset>
              <legend className="mb-3 text-[15px] font-semibold">Mit wem möchten Sie sprechen?</legend>
              <div className="grid gap-2">
                {team.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => pickPerson(p.id)}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-4 py-3 text-left shadow-[inset_0_0_0_1px_rgba(86,96,105,0.35)] transition-colors hover:bg-black/[0.03]",
                      personId === p.id && "bg-brand-light shadow-[inset_0_0_0_2px_var(--brand)]",
                    )}
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-black/8 text-[13px] font-semibold" aria-hidden>
                      {p.name.split(" ").map((x) => x[0]).join("")}
                    </span>
                    <span>
                      <span className="block text-[15px] font-semibold leading-5">{p.name}</span>
                      <span className="block text-[13px] leading-[18px] text-ink-soft">{p.rolle}</span>
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>
          ) : step === 2 ? (
            <div className="space-y-5">
              {error && (
                <p role="alert" className="rounded-sm bg-white px-3 py-2 text-[14px] leading-5 text-danger shadow-[inset_0_0_0_1.5px_var(--danger)]">
                  {error}
                </p>
              )}
              <div>
                <p className="mb-2 text-[15px] font-semibold">Datum</p>
                {!days ? (
                  <p className="flex items-center gap-2 text-[14px] text-ink-soft" role="status">
                    <Loader2 className="size-4 animate-spin" aria-hidden /> Freie Termine werden geladen
                  </p>
                ) : (
                  <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Datum wählen">
                    {days.map((d) => (
                      <button
                        key={d.date}
                        type="button"
                        disabled={d.times.length === 0}
                        aria-pressed={date === d.date}
                        onClick={() => {
                          setDate(d.date);
                          setTime("");
                        }}
                        className={cn(
                          "shrink-0 rounded-md px-3.5 py-2 text-[13px] font-semibold leading-[18px] shadow-[inset_0_0_0_1px_rgba(86,96,105,0.35)] transition-colors hover:bg-black/[0.03] disabled:opacity-40",
                          date === d.date && "bg-brand text-on-brand shadow-none",
                        )}
                      >
                        {dayFmt.format(parse(`${d.date}T00:00`))}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {day && (
                <div>
                  <p className="mb-2 text-[15px] font-semibold">Uhrzeit</p>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" role="group" aria-label="Uhrzeit wählen">
                    {day.times.map((t) => (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={time === t}
                        onClick={() => setTime(t)}
                        className={cn(
                          "rounded-md px-3 py-2 text-[14px] font-semibold shadow-[inset_0_0_0_1px_rgba(86,96,105,0.35)] transition-colors hover:bg-black/[0.03]",
                          time === t && "bg-brand text-on-brand shadow-none",
                        )}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-[12px] leading-[18px] text-ink-soft">Demo-Zeiten, die Verfügbarkeit ist simuliert.</p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <dl className="rounded-md bg-brand-light/60 p-4 text-[14px] leading-6">
                <div className="flex justify-between gap-4"><dt className="text-ink-soft">Thema</dt><dd className="font-semibold">{thema}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-ink-soft">Ansprechperson</dt><dd className="font-semibold">{person?.name}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-ink-soft">Zeitpunkt</dt><dd className="text-right font-semibold">{date && time && formatTermin(`${date}T${time}`)}</dd></div>
              </dl>
              {error && (
                <p role="alert" className="rounded-sm bg-white px-3 py-2 text-[14px] leading-5 text-danger shadow-[inset_0_0_0_1.5px_var(--danger)]">
                  {error}
                </p>
              )}
              <TextField label="E-Mail für die Bestätigung" type="email" value={email} onChange={setEmail} error={emailError} />
              <TextareaField label="Nachricht (optional)" rows={3} value={nachricht} onChange={setNachricht} hint="Was sollen wir vorab wissen?" />
            </div>
          )}
        </div>

        {!done && (
          <footer className="flex items-center justify-between gap-3 border-t border-black/8 px-6 py-4">
            <Button variant="quiet" onClick={() => (step === 0 ? onClose() : setStep(step - 1))}>
              {step === 0 ? "Abbrechen" : "Zurück"}
            </Button>
            {step === 0 && (
              <Button disabled={!thema} onClick={() => setStep(1)}>
                Weiter
              </Button>
            )}
            {step === 2 && (
              <Button disabled={!date || !time} onClick={() => setStep(3)}>
                Weiter
              </Button>
            )}
            {step === 3 && (
              <Button loading={busy} onClick={book}>
                Termin verbindlich buchen
              </Button>
            )}
          </footer>
        )}
      </div>
    </dialog>
  );
}
