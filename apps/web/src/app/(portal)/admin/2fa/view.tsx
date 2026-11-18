"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TextField } from "@/components/ui/fields";
import { PageHeader } from "@/components/page-state";
import { useToast } from "@/components/ui/toast";

export function TwoFactorView({ mfa }: { mfa: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [enrollment, setEnrollment] = useState<{ secret: string; qrCode?: string }>();
  const mockMode = process.env.NEXT_PUBLIC_API_MODE !== "http";
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function start() {
    setError(undefined);
    setBusy(true);
    try {
      setEnrollment(await api.session.enrollTotp());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Die Einrichtung konnte nicht gestartet werden.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    setBusy(true);
    try {
      await api.session.confirmTotp(code);
      toast.push({ tone: "success", title: "Zwei-Faktor-Authentifizierung aktiviert" });
      router.replace("/admin");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Code konnte nicht geprüft werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Sicherheit (2FA)" subtitle="Für den Admin-Zugang ist ein zweiter Faktor (TOTP) Pflicht." />
      <div className="max-w-2xl space-y-5">
        <section className="glass-inner flex items-start gap-4 rounded-lg p-6">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-brand-light" aria-hidden>
            {mfa ? <ShieldCheck className="size-5" /> : <ShieldAlert className="size-5" />}
          </span>
          <div className="space-y-2">
            <h2 className="text-[20px] font-bold leading-7">Authenticator-App</h2>
            <Badge tone={mfa ? "success" : "danger"}>{mfa ? "Aktiv für diese Sitzung" : "Einrichtung erforderlich"}</Badge>
            <p className="text-[15px] leading-6 text-ink-soft">
              {mfa
                ? "Ihre Sitzung ist durch einen zweiten Faktor geschützt."
                : "Bis die Einrichtung abgeschlossen ist, sind alle Admin-Bereiche gesperrt."}
            </p>
          </div>
        </section>

        {!mfa && (
          <section className="glass-inner space-y-5 rounded-lg p-6">
            {!enrollment ? (
              <div className="space-y-3">
                <Button onClick={start} loading={busy}>
                  Einrichtung starten
                </Button>
                {error && <p role="alert" className="text-[14px] leading-5 text-danger">{error}</p>}
              </div>
            ) : (
              <form onSubmit={confirm} noValidate className="space-y-5">
                <ol className="list-decimal space-y-2 pl-5 text-[15px] leading-6">
                  <li>Öffnen Sie Ihre Authenticator-App und fügen Sie ein neues Konto hinzu.</li>
                  <li>
                    {enrollment.qrCode ? "Scannen Sie diesen QR-Code oder geben Sie den Schlüssel ein:" : "Geben Sie diesen Einrichtungsschlüssel ein:"}
                    {enrollment.qrCode && (
                      // A data URL from Supabase, so next/image adds nothing here.
                      <img src={enrollment.qrCode} alt="QR-Code für die Authenticator-App" className="mt-2 size-44 rounded-sm bg-white p-2" />
                    )}
                    <code className="mt-2 block rounded-sm bg-white/70 px-3 py-2 text-[16px] font-semibold tracking-[0.12em] select-all">
                      {enrollment.secret.match(/.{1,4}/g)?.join(" ")}
                    </code>
                  </li>
                  <li>Tragen Sie den sechsstelligen Code aus der App ein.</li>
                </ol>
                <TextField
                  className="max-w-xs"
                  label="Code"
                  value={code}
                  onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  error={error}
                  hint={mockMode ? "Demo: jeder sechsstellige Code wird akzeptiert." : undefined}
                />
                <Button type="submit" loading={busy}>
                  Bestätigen und aktivieren
                </Button>
              </form>
            )}
          </section>
        )}
      </div>
    </>
  );
}
