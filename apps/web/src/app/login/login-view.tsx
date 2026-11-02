"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, FlaskConical } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { PasswordField, TextField } from "@/components/ui/fields";
import { api, ApiError } from "@/lib/api";
import { DEMO_ACCOUNTS } from "@/lib/mock/seed";


type Phase = "credentials" | "totp";

export function LoginView() {
  const router = useRouter();
  const params = useSearchParams();
  const [phase, setPhase] = useState<Phase>("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const demo = process.env.NEXT_PUBLIC_API_MODE !== "http";

  function go(path: string) {
    const next = params.get("next");
    router.replace(next && next.startsWith("/") && path !== "/admin/2fa" ? next : path);
    router.refresh();
  }

  async function onCredentials(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    if (!email.trim() || !password) return setError("Bitte E-Mail und Passwort eingeben.");
    setBusy(true);
    try {
      const r = await api.session.login(email, password);
      if (r.status === "totp_required") setPhase("totp");
      else if (r.status === "totp_enrollment_required") go("/admin/2fa");
      else go("/uebersicht");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Anmeldung fehlgeschlagen. Bitte versuchen Sie es erneut.");
    } finally {
      setBusy(false);
    }
  }

  async function onTotp(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    setBusy(true);
    try {
      await api.session.verifyTotp(code);
      go("/admin");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Code konnte nicht geprüft werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center p-3 sm:p-6">
      <div className="grid w-full max-w-[1040px] overflow-hidden rounded-xl border border-white/80 bg-white/25 shadow-[0_30px_80px_rgba(28,70,100,0.14)] backdrop-blur-2xl lg:grid-cols-[1.05fr_1fr]">
        {/* Left: welcome + steps */}
        <section className="relative flex flex-col justify-between gap-10 p-7 sm:p-10 lg:min-h-[640px] lg:border-r lg:border-white/80">
          <Logo />
          <div>
            <h1 className="text-[36px] font-bold leading-[42px] tracking-[-0.02em] sm:text-[46px] sm:leading-[52px]">
              Willkommen im Kundenportal
            </h1>
            <p className="mt-4 max-w-md text-[16px] leading-6 text-ink/80">
              Hier pflegen Sie die Daten Ihres Mieterstrom-Projekts und sehen, wie es weitergeht. Der Zugang ist nur auf Einladung möglich.
            </p>
          </div>
          
        </section>

        {/* Right: form */}
        <section className="flex flex-col justify-center bg-white/85 p-7 sm:p-12">
          {phase === "credentials" ? (
            <form onSubmit={onCredentials} noValidate className="mx-auto flex w-full max-w-sm flex-col gap-5">
              <div className="text-center">
                <h2 className="text-[27px] font-bold leading-10">Anmelden</h2>
                <p className="text-[15px] leading-[22px] text-ink-soft">Melden Sie sich mit Ihrer E-Mail-Adresse an.</p>
              </div>
              <TextField label="E-Mail" type="email" autoComplete="username" value={email} onChange={setEmail} placeholder="name@beispiel.de" />
              <PasswordField label="Passwort" value={password} onChange={setPassword} />
              {error && (
                <p role="alert" className="rounded-sm bg-white/70 px-3 py-2 text-[14px] leading-5 text-danger shadow-[inset_0_0_0_1.5px_var(--danger)]">
                  {error}
                </p>
              )}
              <Button type="submit" size="lg" loading={busy}>
                Anmelden
              </Button>
              <p className="text-center text-[13px] leading-[18px] text-ink-soft">
                Noch keinen Zugang? Sie erhalten eine Einladung per E-Mail, sobald Ihr Projekt so weit ist.
              </p>

              {demo && (
                <div className="mt-1 rounded-md bg-brand-light/70 p-3">
                  <p className="flex items-center gap-2 text-[13px] font-semibold">
                    <FlaskConical className="size-4" aria-hidden /> Demo-Zugänge
                  </p>
                  <div className="mt-2 flex flex-col gap-1.5">
                    {DEMO_ACCOUNTS.map((a) => (
                      <button
                        key={a.email}
                        type="button"
                        onClick={() => {
                          setEmail(a.email);
                          setPassword(a.password);
                          setError(undefined);
                        }}
                        className="rounded-sm bg-white/80 px-3 py-1.5 text-left text-[13px] leading-[18px] transition-colors hover:bg-white"
                      >
                        <span className="font-semibold">{a.label}</span>
                        <span className="block text-ink-soft">{a.email}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </form>
          ) : (
            <form onSubmit={onTotp} noValidate className="mx-auto flex w-full max-w-sm flex-col gap-5">
              <button
                type="button"
                onClick={() => {
                  setPhase("credentials");
                  setCode("");
                  setError(undefined);
                }}
                className="flex w-fit items-center gap-1.5 text-[14px] font-medium text-ink-soft hover:text-ink"
              >
                <ArrowLeft className="size-4" aria-hidden /> Zurück
              </button>
              <div>
                <h2 className="text-[27px] font-bold leading-10">Zwei-Faktor-Code</h2>
                <p className="text-[15px] leading-[22px] text-ink-soft">Geben Sie den sechsstelligen Code aus Ihrer Authenticator-App ein.</p>
              </div>
              <TextField
                label="Code"
                value={code}
                onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                autoFocus
                className="[&_input]:text-center [&_input]:text-[22px] [&_input]:tracking-[0.4em]"
                hint={demo ? "Demo: jeder sechsstellige Code wird akzeptiert." : undefined}
              />
              {error && (
                <p role="alert" className="rounded-sm bg-white/70 px-3 py-2 text-[14px] leading-5 text-danger shadow-[inset_0_0_0_1.5px_var(--danger)]">
                  {error}
                </p>
              )}
              <Button type="submit" size="lg" loading={busy}>
                Bestätigen
              </Button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
