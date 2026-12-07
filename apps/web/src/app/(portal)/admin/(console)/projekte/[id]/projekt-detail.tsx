"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, History, Mail, Send } from "lucide-react";
import { VERTRAGSSTATUS, VERTRAGSSTATUS_LABEL, isAdminProjekt, type KontoStatus, type Projekt, type SectionKey, type Vertragsstatus } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { onboardingStates, useOnboardingDaten } from "@/lib/onboarding-stand";
import { formatDateTime } from "@/lib/utils";
import { AuditEntryDetails } from "@/components/audit-entry";
import { ErrorState, LoadingBlocks } from "@/components/page-state";
import { KontoBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { AdminSections } from "@/components/meine-daten/admin-sections";
import { InstallationSection } from "@/components/admin/installation-section";
import { KonditionenSection } from "@/components/admin/konditionen-section";
import { NetzdatenSection } from "@/components/admin/netzdaten-section";
import { OnboardingPanel } from "@/components/admin/onboarding-panel";
import { VertraegeSection } from "@/components/admin/vertraege-section";
import { ZaehlerSection } from "@/components/admin/zaehler-section";
import { BereitschaftCard } from "./bereitschaft-card";
import { ProjektLoeschen } from "./projekt-loeschen";

const SPRUNGMARKEN: [href: string, label: string][] = [
  ["#onboarding", "Onboarding"],
  ["#bereitschaft", "Abrechnungsbereitschaft"],
  ["#konditionen", "Standardkonditionen"],
  ["#netzdaten", "Netz, Messung und Reststrom"],
  ["#zaehler", "Zähler"],
  ["#vertraege", "Stromverträge"],
  ["#installation", "Installation"],
  ["#section-basisdaten", "Basisdaten"],
  ["#section-steuer", "Steuerliche Angaben"],
  ["#section-bemerkung", "Bemerkungen"],
];

function adresse(p: Projekt) {
  const a = p.basisdaten.objektadresse;
  const strasse = [a?.strasse, a?.hausnummer].filter(Boolean).join(" ");
  const ort = [a?.plz, a?.ort].filter(Boolean).join(" ");
  return [strasse, ort].filter(Boolean).join(", ") || "Projekt ohne Adresse";
}

export function ProjektDetail({ id }: { id: string }) {
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(() => api.projekte.get(id), [id]);
  const audit = useAsync(() => api.projekte.audit(id), [id]);
  const outbox = useAsync(() => api.admin.outbox(), []);
  const liste = useAsync(() => api.projekte.list(), [id]);
  const [projekt, setProjekt] = useState<Projekt>();
  const [datenStand, setDatenStand] = useState(0);

  useEffect(() => {
    if (data && isAdminProjekt(data)) setProjekt(data);
  }, [data]);

  const eintrag = liste.data?.find((p) => p.id === id);

  async function changeStatus(status: Vertragsstatus) {
    if (!projekt) return;
    try {
      const r = await api.projekte.setStatus(projekt.id, status);
      setProjekt(r.projekt);
      toast.push(
        r.inviteSentTo
          ? { tone: "success", title: "Status geändert, Einladung versendet", description: `Simulierte E-Mail an ${r.inviteSentTo}` }
          : { tone: "success", title: "Status geändert" },
      );
      if (r.inviteSentTo) outbox.reload();
      audit.reload();
    } catch (e) {
      toast.push({ tone: "danger", title: "Status konnte nicht geändert werden", description: e instanceof Error ? e.message : undefined });
    }
  }

  return (
    <>
      <Link href="/admin" className="mb-6 inline-flex items-center gap-1.5 text-[14px] font-medium text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Alle Projekte
      </Link>
      {loading && !projekt && <LoadingBlocks />}
      {error && !projekt && <ErrorState message={error.message} onRetry={reload} />}
      {projekt && (
        <>
          <Kopf
            projekt={projekt}
            objekt={eintrag?.objekt ?? adresse(projekt)}
            konto={eintrag?.konto}
            onInvited={() => {
              liste.reload();
              outbox.reload();
            }}
          />
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_400px] 2xl:gap-8">
            <div className="order-2 min-w-0 space-y-6 xl:order-1">
              <OnboardingBereich
                projekt={projekt}
                version={`${projekt.updatedAt}-${datenStand}`}
                onChanged={() => {
                  setDatenStand((n) => n + 1);
                  audit.reload();
                }}
              />
              <AdminSections
                key={projekt.id}
                projekt={projekt}
                onSave={async (key: SectionKey, d: unknown) => {
                  const next = await api.projekte.saveSection(projekt.id, key, d);
                  if (isAdminProjekt(next)) setProjekt(next);
                  audit.reload();
                }}
              />
            </div>

            <aside className="order-1 space-y-6 xl:order-2" aria-label="Projektverwaltung">
              <SeitenPanel id="vertragsstatus" title="Vertragsstatus">
                <SelectField
                  label="Schritt im Vertrag"
                  value={projekt.vertragsstatus ? VERTRAGSSTATUS_LABEL[projekt.vertragsstatus] : ""}
                  placeholder={projekt.vertragsstatus ? undefined : "Nicht gesetzt"}
                  onChange={(label) => {
                    const s = VERTRAGSSTATUS.find((x) => VERTRAGSSTATUS_LABEL[x] === label);
                    if (s && s !== projekt.vertragsstatus) void changeStatus(s);
                  }}
                  options={VERTRAGSSTATUS.map((s) => VERTRAGSSTATUS_LABEL[s])}
                  hint="Nur Dach für Dach kann den Status ändern. Ab Kundenportal ist das Portal für den Vermieter freigeschaltet."
                />
                <p className="mt-3 text-[13px] text-ink-muted">Zuletzt geändert: {formatDateTime(projekt.updatedAt)}</p>
              </SeitenPanel>

              <nav aria-label="Auf dieser Seite" className="hidden xl:block">
                <p className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-brand-ink">Auf dieser Seite</p>
                <ul className="space-y-0.5">
                  {SPRUNGMARKEN.map(([href, label]) => (
                    <li key={href}>
                      <a href={href} className="block rounded-sm px-2 py-1 text-[14px] text-ink-soft hover:bg-surface-grau hover:text-ink">
                        {label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>

              <Protokoll eintraege={audit.data} />
              <Einladungen mails={(outbox.data ?? []).filter((m) => m.projektId === id)} />
              <ProjektLoeschen id={projekt.id} objekt={eintrag?.objekt ?? adresse(projekt)} />
            </aside>
          </div>
        </>
      )}
    </>
  );
}

function Kopf({ projekt, objekt, konto, onInvited }: { projekt: Projekt; objekt: string; konto?: KontoStatus; onInvited: () => void }) {
  const { vorname, nachname, email } = projekt.basisdaten.kontakt;
  const name = [vorname, nachname].filter(Boolean).join(" ");
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <p className="text-[12px] font-medium uppercase tracking-[0.09em] text-brand-ink">Projekt</p>
        <h1 className="mt-1 text-[30px] font-medium leading-[38px] tracking-[-0.02em] xl:text-[34px] xl:leading-[42px]">{objekt}</h1>
        <p className="mt-1 text-[16px] leading-6 text-ink-muted">{[name || "Vermieter ohne Namen", email].filter(Boolean).join(" · ")}</p>
      </div>
      {konto && (
        <div className="flex flex-wrap items-center gap-3">
          <KontoBadge konto={konto} />
          {konto !== "aktiv" && <EinladenButton projektId={projekt.id} wiederholt={konto === "eingeladen"} onInvited={onInvited} />}
        </div>
      )}
    </header>
  );
}

/** The API cannot tell "invited" from "not invited" for sure (no stored state), so the label also follows this page's own send. */
function EinladenButton({ projektId, wiederholt, onInvited }: { projektId: string; wiederholt: boolean; onInvited: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [gesendet, setGesendet] = useState(false);

  async function senden() {
    setBusy(true);
    try {
      const { email } = await api.admin.sendInvite(projektId);
      setGesendet(true);
      toast.push({ tone: "success", title: "Einladung versendet", description: `Die E-Mail geht an ${email}.` });
      onInvited();
    } catch (e) {
      toast.push({ tone: "danger", title: "Einladung nicht versendet", description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="dark" loading={busy} onClick={() => void senden()}>
      {!busy && <Send className="size-4" aria-hidden />} {wiederholt || gesendet ? "Erneut einladen" : "Vermieter einladen"}
    </Button>
  );
}

/** Loads Zähler, Belegungen, contracts and installation once and hands them to the panels; a change reloads all of them. */
function OnboardingBereich({ projekt, version, onChanged }: { projekt: Projekt; version: string; onChanged: () => void }) {
  const daten = useOnboardingDaten(projekt.id);
  const belegungen = useAsync(() => api.belegungen.list(projekt.id), [projekt.id]);
  const geaendert = () => {
    daten.reload();
    belegungen.reload();
    onChanged();
  };

  const fehler = daten.error ?? belegungen.error;
  const bereit = daten.data && belegungen.data;

  return (
    <>
      {bereit && <OnboardingPanel states={onboardingStates(projekt, daten.data!)} />}
      <BereitschaftCard projektId={projekt.id} version={version} />
      <KonditionenSection projektId={projekt.id} onChanged={geaendert} />
      <NetzdatenSection projektId={projekt.id} onChanged={onChanged} />
      {!bereit && !fehler && <LoadingBlocks rows={2} />}
      {fehler && !bereit && (
        <ErrorState
          message={`Zähler, Verträge und Installation konnten nicht geladen werden: ${fehler.message}`}
          onRetry={() => {
            daten.reload();
            belegungen.reload();
          }}
        />
      )}
      {daten.data && belegungen.data && (
        <>
          <ZaehlerSection projektId={projekt.id} zaehler={daten.data.zaehler} belegungen={belegungen.data} onChanged={geaendert} />
          <VertraegeSection projektId={projekt.id} zaehler={daten.data.zaehler} belegungen={belegungen.data} vertraege={daten.data.vertraege} onChanged={geaendert} />
          <InstallationSection projektId={projekt.id} installation={daten.data.installation} onChanged={geaendert} />
        </>
      )}
    </>
  );
}

function SeitenPanel({ id, title, icon: Icon, children }: { id: string; title: string; icon?: typeof History; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="glass-inner scroll-mt-6 rounded-xl p-5">
      <h2 id={`${id}-h`} className="mb-4 flex items-center gap-2 text-[16px] font-medium leading-6">
        {Icon && <Icon className="size-4 text-brand-ink" aria-hidden />} {title}
      </h2>
      {children}
    </section>
  );
}

function Protokoll({ eintraege }: { eintraege?: Parameters<typeof AuditEntryDetails>[0]["entry"][] }) {
  return (
    <SeitenPanel id="protokoll" title="Änderungsprotokoll" icon={History}>
      {!eintraege?.length ? (
        <p className="text-[14px] text-ink-muted">Noch keine Änderungen oder Anmeldungen.</p>
      ) : (
        <ul className="max-h-[560px] space-y-3 overflow-y-auto pr-1">
          {eintraege.map((a) => (
            <li key={a.id}>
              <AuditEntryDetails entry={a} />
            </li>
          ))}
        </ul>
      )}
    </SeitenPanel>
  );
}

function Einladungen({ mails }: { mails: { id: string; to: string; subject: string; at: string; link?: string }[] }) {
  if (mails.length === 0) return null;
  return (
    <SeitenPanel id="einladungen" title="Einladungen (simuliert)" icon={Mail}>
      <ul className="space-y-3">
        {mails.map((m) => (
          <li key={m.id} className="text-[14px] leading-5">
            <p className="font-medium">{m.to}</p>
            <p className="text-ink-muted">
              {m.subject} · {formatDateTime(m.at)}
            </p>
            {m.link && (
              <Link href={m.link} className="font-medium text-brand-ink underline-offset-4 hover:underline">
                Link aus der E-Mail öffnen (Demo)
              </Link>
            )}
          </li>
        ))}
      </ul>
    </SeitenPanel>
  );
}
