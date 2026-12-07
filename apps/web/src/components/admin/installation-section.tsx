"use client";

import { useState } from "react";
import { Check, Circle, Wrench } from "lucide-react";
import { INSTALLATION_STATUS, INSTALLATION_STATUS_LABEL, INSTALLATION_TODOS, type Installation, type InstallationStatus } from "@d4d/shared";
import { api } from "@/lib/api";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { AdminPanel } from "./admin-panel";

interface Props {
  projektId: string;
  installation: Installation;
  onChanged: () => void;
}

/** Admin only: D4D maintains the "Ablauf der Installation"; date, to-dos and the notification come from the landlord. */
export function InstallationSection({ projektId, installation, onChanged }: Props) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const statusLabel = installation.status ? INSTALLATION_STATUS_LABEL[installation.status] : "";
  const sendungsnummer = installation.sendungsnummer ?? "";
  const [statusEntwurf, setStatusEntwurf] = useState(statusLabel);
  const [nummerEntwurf, setNummerEntwurf] = useState(sendungsnummer);
  const dirty = statusEntwurf !== statusLabel || nummerEntwurf.trim() !== sendungsnummer;

  async function speichern() {
    const status = INSTALLATION_STATUS.find((s) => INSTALLATION_STATUS_LABEL[s] === statusEntwurf);
    setSaving(true);
    try {
      if (status && status !== installation.status) await api.installation.setStatus(projektId, status);
      if (nummerEntwurf.trim() !== sendungsnummer) await api.installation.setSendungsnummer(projektId, nummerEntwurf.trim());
      toast.push({ tone: "success", title: "Installation gespeichert" });
      onChanged();
    } catch (e) {
      toast.push({ tone: "danger", title: "Nicht gespeichert", description: e instanceof Error ? e.message : undefined });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminPanel
      id="installation"
      icon={Wrench}
      title="Installation"
      description="Termin und To-Dos pflegt der Vermieter in Schritt 4. Den Ablauf der Installation setzt Dach für Dach; mit „Installation abgeschlossen“ ist Schritt 4 erledigt."
    >
      <div className="grid gap-8 xl:grid-cols-2 xl:gap-12">
        <div className="space-y-6">
          <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            <div>
              <dt className="text-[13px] text-ink-muted">Geplanter Termin</dt>
              <dd className="text-[17px] font-medium leading-7">{installation.termin ? formatDate(installation.termin) : "Noch nicht angegeben"}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-ink-muted">D4D benachrichtigt</dt>
              <dd className="text-[17px] font-medium leading-7">
                {installation.gemeldetAt ? formatDateTime(installation.gemeldetAt) : <span className="text-ink-muted">Noch nicht gemeldet</span>}
              </dd>
            </div>
          </dl>
          <div>
            <h3 className="text-[15px] font-medium">To-Dos mit dem Fachbetrieb</h3>
            <ul className="mt-2 divide-y divide-line">
              {INSTALLATION_TODOS.map((t) => {
                const done = installation.todos.includes(t.key);
                return (
                  <li key={t.key} className="flex items-center gap-3 py-2.5">
                    {done ? <Check className="size-4 shrink-0 text-success" aria-hidden /> : <Circle className="size-4 shrink-0 text-ink-faint" aria-hidden />}
                    <span className={cn("flex-1 text-[15px]", !done && "text-ink-soft")}>
                      {t.label}
                      <span className="sr-only">{done ? " (erledigt)" : " (offen)"}</span>
                    </span>
                    <span className="hidden text-[13px] text-ink-muted sm:inline">{t.zustaendig}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <form
          noValidate
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void speichern();
          }}
        >
          <SelectField
            label="Ablauf der Installation"
            value={statusEntwurf}
            onChange={setStatusEntwurf}
            options={INSTALLATION_STATUS.map((s) => INSTALLATION_STATUS_LABEL[s])}
            placeholder={installation.status ? undefined : "Noch nicht begonnen"}
            hint="Der Vermieter sieht diesen Stand in Schritt 4."
          />
          <TextField
            label="Sendungsnummer der Hardware"
            value={nummerEntwurf}
            onChange={setNummerEntwurf}
            maxLength={100}
            hint="Der Vermieter sieht sie in Schritt 4 neben dem Lieferschein."
          />
          <div className="flex justify-end">
            <Button type="submit" variant="dark" loading={saving} disabled={!dirty}>
              Speichern
            </Button>
          </div>
          <Ablauf status={installation.status} />
        </form>
      </div>
    </AdminPanel>
  );
}

function Ablauf({ status }: { status: InstallationStatus | null }) {
  const aktuell = status ? INSTALLATION_STATUS.indexOf(status) : -1;
  return (
    <ol className="divide-y divide-line" aria-label="Ablauf der Installation">
      {INSTALLATION_STATUS.map((s, i) => {
        const erledigt = i < aktuell || (s === "abgeschlossen" && i === aktuell);
        const laeuft = i === aktuell && !erledigt;
        return (
          <li key={s} className="flex items-center gap-3 py-2.5" aria-current={laeuft ? "step" : undefined}>
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-full text-[12px] font-medium",
                erledigt ? "bg-brand text-on-brand" : laeuft ? "bg-ink text-white" : "bg-surface-grau text-ink-muted shadow-[inset_0_0_0_1px_var(--line)]",
              )}
              aria-hidden
            >
              {erledigt ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className="flex-1 text-[15px]">{INSTALLATION_STATUS_LABEL[s]}</span>
            {erledigt ? <Badge tone="success">Erledigt</Badge> : laeuft ? <Badge tone="default">In Arbeit</Badge> : <Badge tone="muted">Offen</Badge>}
          </li>
        );
      })}
    </ol>
  );
}
