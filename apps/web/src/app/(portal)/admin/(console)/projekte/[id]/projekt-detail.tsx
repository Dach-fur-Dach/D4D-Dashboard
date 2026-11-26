"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, History, Mail, Send } from "lucide-react";
import { SECTION_LABEL, VERTRAGSSTATUS, VERTRAGSSTATUS_LABEL, isAdminProjekt, projektProgress, type Projekt, type SectionKey, type Vertragsstatus } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { formatDateTime } from "@/lib/utils";
import { ErrorState, LoadingBlocks } from "@/components/page-state";
import { KontoBadge } from "@/components/status-badge";
import { ProgressMeter } from "@/components/progress-meter";
import { Button } from "@/components/ui/button";
import { ProjectHero } from "@/components/meine-daten/project-hero";
import { AdminSections } from "@/components/meine-daten/admin-sections";
import { SectionNav } from "@/components/meine-daten/section-nav";
import { SelectField } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";

export function ProjektDetail({ id }: { id: string }) {
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(() => api.projekte.get(id), [id]);
  const audit = useAsync(() => api.projekte.audit(id), [id]);
  const outbox = useAsync(() => api.admin.outbox(), []);
  const konto = useAsync(() => api.projekte.list(), [id]);
  const [projekt, setProjekt] = useState<Projekt>();
  const [inviting, setInviting] = useState(false);
  const [invited, setInvited] = useState(false);

  useEffect(() => {
    if (data && isAdminProjekt(data)) setProjekt(data);
  }, [data]);

  async function changeStatus(status: string) {
    if (!projekt) return;
    try {
      const r = await api.projekte.setStatus(projekt.id, status as Vertragsstatus);
      setProjekt(r.projekt);
      toast.push(
        r.inviteSentTo
          ? { tone: "success", title: "Status geändert, Einladung versendet", description: `Simulierte E-Mail an ${r.inviteSentTo}` }
          : { tone: "success", title: "Status geändert" },
      );
      if (r.inviteSentTo) outbox.reload();
    } catch (e) {
      toast.push({ tone: "danger", title: "Status konnte nicht geändert werden", description: e instanceof Error ? e.message : undefined });
    }
  }

  /** The API cannot tell "invited" from "not invited" (no stored state), so the label follows this page's own send. */
  async function sendInvite() {
    setInviting(true);
    try {
      const { email } = await api.admin.sendInvite(id);
      setInvited(true);
      toast.push({ tone: "success", title: "Einladung versendet", description: `Die E-Mail geht an ${email}.` });
      konto.reload();
      outbox.reload();
    } catch (e) {
      toast.push({ tone: "danger", title: "Einladung nicht versendet", description: e instanceof Error ? e.message : undefined });
    } finally {
      setInviting(false);
    }
  }

  const mails = (outbox.data ?? []).filter((m) => m.projektId === id);
  const progress = projekt ? projektProgress(projekt) : undefined;
  const kontoStatus = konto.data?.find((p) => p.id === id)?.konto;

  return (
    <>
      <Link href="/admin" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Alle Projekte
      </Link>
      {loading && !projekt && <LoadingBlocks />}
      {error && !projekt && <ErrorState message={error.message} onRetry={reload} />}
      {projekt && (
        <div className="space-y-5">
          <ProjectHero projekt={projekt} cta={false} />

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className="order-2 min-w-0 xl:order-1">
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

            <div className="order-1 space-y-5 xl:sticky xl:top-5 xl:order-2">
              <section className="glass-inner rounded-lg p-4">
                <SelectField
                  label="Vertragsstatus"
                  value={projekt.vertragsstatus ? VERTRAGSSTATUS_LABEL[projekt.vertragsstatus] : ""}
                  onChange={(label) => {
                    const s = VERTRAGSSTATUS.find((x) => VERTRAGSSTATUS_LABEL[x] === label);
                    if (s && s !== projekt.vertragsstatus) changeStatus(s);
                  }}
                  options={VERTRAGSSTATUS.map((s) => VERTRAGSSTATUS_LABEL[s])}
                  hint="Nur Dach für Dach kann den Status ändern. Die Einladung an den Vermieter senden Sie unter Fortschritt mit „Einladen“."
                />
                <p className="mt-3 text-[12px] text-ink-soft">Zuletzt geändert: {formatDateTime(projekt.updatedAt)}</p>
              </section>

              <section className="glass-inner space-y-4 rounded-lg p-4" aria-labelledby="fortschritt-h">
                <h2 id="fortschritt-h" className="text-[15px] font-bold">
                  Fortschritt
                </h2>
                <ProgressMeter done={projekt.vertragsstatus ? Math.max(VERTRAGSSTATUS.indexOf(projekt.vertragsstatus), 1) : 0} total={VERTRAGSSTATUS.length} label="Vertragsschritte" />
                {progress && (
                  <>
                    <ProgressMeter done={progress.complete} total={progress.required} label="Pflichtbereiche ausgefüllt" />
                    {progress.open.length > 0 && (
                      <p className="text-[13px] leading-[18px] text-ink-soft">Noch offen: {progress.open.map((k) => SECTION_LABEL[k]).join(", ")}</p>
                    )}
                  </>
                )}
                <div className="flex flex-wrap items-center gap-2 border-t border-white/70 pt-3">
                  {kontoStatus && <KontoBadge konto={kontoStatus} />}
                  {kontoStatus && kontoStatus !== "aktiv" && (
                    <Button variant="glass" size="sm" loading={inviting} onClick={() => void sendInvite()}>
                      {!inviting && <Send className="size-3.5" aria-hidden />} {kontoStatus === "eingeladen" || invited ? "Erneut einladen" : "Einladen"}
                    </Button>
                  )}
                </div>
              </section>

              <SectionNav projekt={projekt} />

              <section className="glass-inner rounded-lg p-4" aria-labelledby="audit-h">
                <h2 id="audit-h" className="mb-3 flex items-center gap-2 text-[15px] font-bold">
                  <History className="size-4" aria-hidden /> Änderungsprotokoll
                </h2>
                {!audit.data?.length ? (
                  <p className="text-[13px] text-ink-soft">Noch keine Änderungen an Preisen oder Steuerdaten.</p>
                ) : (
                  <ul className="space-y-3">
                    {audit.data.map((a) => (
                      <li key={a.id} className="text-[13px] leading-[18px]">
                        <p className="font-semibold">
                          {a.section === "preise" ? "Preise" : "Steuer"} · {a.actorEmail}
                        </p>
                        <p className="text-ink-soft">{formatDateTime(a.at)}</p>
                        <ul className="mt-1 list-disc pl-4">
                          {a.changes.map((c) => (
                            <li key={c}>{c}</li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="glass-inner rounded-lg p-4" aria-labelledby="mail-h">
                <h2 id="mail-h" className="mb-3 flex items-center gap-2 text-[15px] font-bold">
                  <Mail className="size-4" aria-hidden /> Einladungen (simuliert)
                </h2>
                {mails.length === 0 ? (
                  <p className="text-[13px] text-ink-soft">Noch keine Einladung versendet.</p>
                ) : (
                  <ul className="space-y-2">
                    {mails.map((m) => (
                      <li key={m.id} className="text-[13px] leading-[18px]">
                        <p className="font-semibold">{m.to}</p>
                        <p className="text-ink-soft">
                          {m.subject} · {formatDateTime(m.at)}
                        </p>
                        {m.link && (
                          <Link href={m.link} className="font-medium underline-offset-4 hover:underline">
                            Link aus der E-Mail öffnen (Demo)
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
