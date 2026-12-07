"use client";

import { useState } from "react";
import { Bell, Check, Download, Upload } from "lucide-react";
import {
  INSTALLATION_STATUS,
  INSTALLATION_STATUS_LABEL,
  INSTALLATION_TODOS,
  type Installation,
  type InstallationKundeInput,
  type InstallationStatus,
  type InstallationTodoKey,
} from "@d4d/shared";
import { api } from "@/lib/api";
import { INSTALLATION_DOWNLOADS } from "@/lib/onboarding-content";
import { cn, formatDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { TextField } from "@/components/ui/fields";
import { StepSection } from "@/components/ui/step-section";
import { useToast } from "@/components/ui/toast";
import { ErrorState } from "@/components/page-state";
import type { Teil } from "./use-onboarding";

const errorText = (e: unknown) => (e instanceof Error ? e.message : undefined);
const isDate = (v: string) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v);

interface Props {
  projektId: string;
  installation: Teil<Installation>;
  onChange: (i: Installation) => void;
  onRetry: () => void;
}

/** Step 4: the landlord keeps the date and the to-dos (saved on every change) and reports completion; D4D keeps the status. */
export function SchrittInstallation({ projektId, installation, onChange, onRetry }: Props) {
  const toast = useToast();
  const [melden, setMelden] = useState(false);

  if (installation.error) return <ErrorState message={installation.error} onRetry={onRetry} />;
  if (!installation.data) return <div className="h-40 animate-pulse rounded-md bg-surface-grau" role="status" aria-label="Wird geladen" />;
  const current = installation.data;
  const alleErledigt = INSTALLATION_TODOS.every((t) => current.todos.includes(t.key));

  /** Optimistic: the screen follows the click, a failed save puts the old state back. */
  async function save(input: InstallationKundeInput) {
    onChange({ ...current, termin: input.termin || null, todos: input.todos });
    try {
      onChange(await api.installation.save(projektId, input));
    } catch (e) {
      onChange(current);
      toast.push({ tone: "danger", title: "Speichern fehlgeschlagen", description: errorText(e) });
    }
  }

  function toggle(key: InstallationTodoKey) {
    const todos = current.todos.includes(key) ? current.todos.filter((t) => t !== key) : [...current.todos, key];
    void save({ termin: current.termin ?? "", todos });
  }

  async function benachrichtigen() {
    setMelden(true);
    try {
      onChange(await api.installation.melden(projektId));
      toast.push({ tone: "success", title: "Dach für Dach ist benachrichtigt" });
    } catch (e) {
      toast.push({ tone: "danger", title: "Benachrichtigung fehlgeschlagen", description: errorText(e) });
    } finally {
      setMelden(false);
    }
  }

  return (
    <>
      <StepSection title="Geplanter Termin für Zählerinstallation oder -tausch" description="Sobald Ihr Fachbetrieb einen Termin nennt, tragen Sie ihn hier ein.">
        <TerminFeld termin={current.termin ?? ""} onSave={(termin) => void save({ termin, todos: current.todos })} />
      </StepSection>

      <StepSection title="To-Dos: Mit Fachbetrieb abklären" description="Haken Sie die Punkte ab, sobald sie erledigt sind. Rechts steht, wer zuständig ist.">
        <ul className="divide-y divide-line border-y border-line">
          {INSTALLATION_TODOS.map((t) => (
            <li key={t.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-[15px] leading-6">
                <input type="checkbox" className="size-4 shrink-0 accent-ink" checked={current.todos.includes(t.key)} onChange={() => toggle(t.key)} />
                {t.label}
              </label>
              {t.key === "dokumentation" && (
                <Button variant="ghost" size="sm" disabled title="Das Hochladen im Portal folgt in Kürze">
                  <Upload className="size-4" aria-hidden /> Upload folgt
                </Button>
              )}
              <span className="w-full text-[13px] leading-[18px] text-ink-muted sm:w-auto sm:min-w-44 sm:text-right">{t.zustaendig}</span>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[14px] leading-5 text-ink-muted" aria-live="polite">
            {current.gemeldetAt ? (
              <span className="inline-flex items-center gap-2 text-success">
                <Check className="size-4" aria-hidden /> Dach für Dach wurde am {formatDateTime(current.gemeldetAt)} benachrichtigt.
              </span>
            ) : alleErledigt ? (
              "Alle Punkte erledigt? Sagen Sie uns Bescheid."
            ) : (
              "Sobald alle Punkte abgehakt sind, können Sie uns Bescheid sagen."
            )}
          </p>
          <Button variant="ghost" onClick={benachrichtigen} loading={melden} disabled={!alleErledigt}>
            {!melden && <Bell className="size-4" aria-hidden />}
            {current.gemeldetAt ? "Erneut benachrichtigen" : "D4D benachrichtigen"}
          </Button>
        </div>
      </StepSection>

      <StepSection title="Ablauf der Installation" actions={<Badge tone="muted">Status wird von Dach für Dach gepflegt</Badge>}>
        <Ablauf status={current.status} sendungsnummer={current.sendungsnummer ?? null} />
      </StepSection>
    </>
  );
}

/** Saves once a full date is entered or the field is cleared, not on every keystroke inside the date picker. */
function TerminFeld({ termin, onSave }: { termin: string; onSave: (termin: string) => void }) {
  const [value, setValue] = useState(termin);
  return (
    <TextField
      className="max-w-xs"
      label="Datum"
      type="date"
      value={value}
      onChange={(v) => {
        setValue(v);
        if (isDate(v) && v !== termin) onSave(v);
      }}
    />
  );
}

type Phase = "erledigt" | "in_arbeit" | "offen";

const PHASE_BADGE: Record<Phase, { tone: "success" | "default" | "muted"; text: string }> = {
  erledigt: { tone: "success", text: "Erledigt" },
  in_arbeit: { tone: "default", text: "In Arbeit" },
  offen: { tone: "muted", text: "Offen" },
};

/** The status names the last finished stage; the stage after it is in progress. */
function phaseOf(stage: number, status: InstallationStatus | null): Phase {
  const done = status ? INSTALLATION_STATUS.indexOf(status) : -1;
  if (stage <= done) return "erledigt";
  return stage === done + 1 && done >= 0 ? "in_arbeit" : "offen";
}

function Ablauf({ status, sendungsnummer }: { status: InstallationStatus | null; sendungsnummer: string | null }) {
  return (
    <ol className="divide-y divide-line border-y border-line">
      {INSTALLATION_STATUS.map((s, i) => {
        const phase = phaseOf(i, status);
        const badge = PHASE_BADGE[phase];
        return (
          <li key={s} className="py-4">
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full text-[13px] font-medium tabular-nums",
                  phase === "erledigt" ? "bg-brand text-on-brand" : phase === "in_arbeit" ? "bg-ink text-white" : "bg-surface text-ink-muted shadow-[inset_0_0_0_1px_var(--line-strong)]",
                )}
                aria-hidden
              >
                {phase === "erledigt" ? <Check className="size-4" strokeWidth={2.25} /> : i + 1}
              </span>
              <span className={cn("text-[15px] leading-6", phase === "in_arbeit" ? "font-medium text-ink" : "text-ink-soft")}>{INSTALLATION_STATUS_LABEL[s]}</span>
              <Badge tone={badge.tone}>{badge.text}</Badge>
            </div>
            {s === "hardware_verschickt" && (
              <div className="mt-3 flex flex-wrap gap-2 pl-11">
                {INSTALLATION_DOWNLOADS.map((d) => (
                  <a key={d.href} href={d.href} download className={buttonVariants({ variant: "ghost", size: "sm" })}>
                    <Download className="size-4" aria-hidden /> {d.label}
                  </a>
                ))}
                {sendungsnummer && (
                  <p className="basis-full text-[14px] leading-5 text-ink-soft">
                    Sendungsnummer: <span className="font-medium tabular-nums text-ink [overflow-wrap:anywhere]">{sendungsnummer}</span>
                  </p>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
