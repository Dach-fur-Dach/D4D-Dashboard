"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Copy, Send } from "lucide-react";
import { KONTO_STATUS_LABEL } from "@d4d/shared";
import { api, ApiError } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { formatDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";

export function EinladungenView() {
  const toast = useToast();
  const preselected = useSearchParams().get("projekt") ?? "";
  const projekte = useAsync(() => api.projekte.list(), []);
  const invitations = useAsync(() => api.admin.invitations(), []);
  const [projektLabel, setProjektLabel] = useState("");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<{ projektId?: string; email?: string }>({});
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string>();

  const options = useMemo(
    () =>
      (projekte.data ?? [])
        .filter((p) => p.konto !== "aktiv")
        .map((p) => ({ id: p.id, label: `${p.objekt} (${p.vermieterName})`, email: p.vermieterEmail })),
    [projekte.data],
  );

  function choose(label: string) {
    setProjektLabel(label);
    const o = options.find((x) => x.label === label);
    if (o) setEmail(o.email);
    setErrors((e) => ({ ...e, projektId: undefined }));
  }

  useEffect(() => {
    const o = options.find((x) => x.id === preselected);
    if (o && !projektLabel) choose(o.label);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, preselected]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const projektId = options.find((o) => o.label === projektLabel)?.id ?? "";
    setBusy(true);
    setErrors({});
    try {
      const inv = await api.admin.invite({ projektId, email });
      toast.push({ tone: "success", title: "Einladung versendet", description: `Simulierte E-Mail an ${inv.email}` });
      setProjektLabel("");
      setEmail("");
      invitations.reload();
      projekte.reload();
    } catch (err) {
      if (err instanceof ApiError && err.issues) {
        setErrors(Object.fromEntries(err.issues.map((i) => [i.path.join("."), i.message])));
      } else {
        toast.push({ tone: "danger", title: "Einladung konnte nicht gesendet werden", description: err instanceof Error ? err.message : undefined });
      }
    } finally {
      setBusy(false);
    }
  }

  async function copyLink(token: string) {
    const link = `${window.location.origin}/login`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(token);
      setTimeout(() => setCopied(undefined), 2000);
    } catch {
      toast.push({ tone: "danger", title: "Link konnte nicht kopiert werden", description: link });
    }
  }

  return (
    <>
      <PageHeader title="Einladungen" subtitle="Informieren Sie Vermieter, dass ihr Zugang bereit ist. Sie melden sich mit ihrer E-Mail-Adresse an und bestätigen sie beim ersten Mal mit einem Code." />
      <div className="grid items-start gap-5 xl:grid-cols-[380px_minmax(0,1fr)]">
        <form onSubmit={send} noValidate className="glass-inner space-y-4 rounded-lg p-5">
          <h2 className="text-[18px] font-bold leading-6">Neue Einladung</h2>
          <SelectField
            label="Projekt"
            value={projektLabel}
            onChange={choose}
            options={options.map((o) => o.label)}
            placeholder="Projekt wählen"
            error={errors.projektId}
            hint="Nur Projekte ohne aktives Konto."
          />
          <TextField label="E-Mail des Vermieters" type="email" value={email} onChange={setEmail} placeholder="name@beispiel.de" error={errors.email} />
          <Button type="submit" loading={busy}>
            <Send className="size-4" aria-hidden /> Einladung senden
          </Button>
        </form>

        <section className="glass-inner overflow-hidden rounded-lg" aria-labelledby="inv-h">
          <h2 id="inv-h" className="px-5 pb-3 pt-5 text-[18px] font-bold leading-6">
            Versendete Einladungen
          </h2>
          {invitations.loading && !invitations.data && <LoadingBlocks rows={1} />}
          {invitations.error && !invitations.data && <ErrorState message={invitations.error.message} onRetry={invitations.reload} />}
          {invitations.data && invitations.data.length === 0 && <p className="px-5 pb-6 text-[15px] text-ink-soft">Noch keine Einladung versendet.</p>}
          {invitations.data && invitations.data.length > 0 && (
            <ul className="divide-y divide-white/70">
              {invitations.data.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold leading-6">{i.email}</p>
                    <p className="truncate text-[13px] leading-[18px] text-ink-soft">
                      {i.objekt} · {formatDateTime(i.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {i.acceptedAt ? (
                      <Badge tone="success">
                        <Check className="size-3.5" aria-hidden /> {KONTO_STATUS_LABEL.aktiv}
                      </Badge>
                    ) : (
                      <>
                        <Badge tone="secondary">Offen</Badge>
                        <Button variant="glass" size="sm" onClick={() => void copyLink(i.token)}>
                          {copied === i.token ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                          {copied === i.token ? "Kopiert" : "Link kopieren"}
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
