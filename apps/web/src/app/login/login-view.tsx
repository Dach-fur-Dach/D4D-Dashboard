"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, FlaskConical } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { GoogleButton } from "@/components/google-button";
import { PasswordField, TextField } from "@/components/ui/fields";
import { api, ApiError, type LoginResult } from "@/lib/api";
import { DEMO_ACCOUNTS, DEMO_INVITE_TOKEN } from "@/lib/mock/seed";
import { HTTP_DEMO_ACCOUNTS } from "@/lib/api/http-demo-accounts";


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
  const httpMode = process.env.NEXT_PUBLIC_API_MODE === "http";
  const demo = !httpMode || process.env.NEXT_PUBLIC_DEMO_LOGINS === "true";
  const accounts = httpMode ? HTTP_DEMO_ACCOUNTS : DEMO_ACCOUNTS;

  function go(path: string) {
    const next = sameSitePath(params.get("next"));
    router.replace(next && path !== "/admin/2fa" ? next : path);
    router.refresh();
  }

  function afterFirstFactor(r: LoginResult) {
    if (r.status === "totp_required") setPhase("totp");
    else if (r.status === "totp_enrollment_required") go("/admin/2fa");
    else go("/uebersicht");
  }

  async function signIn(run: () => Promise<LoginResult>) {
    setError(undefined);
    setBusy(true);
    try {
      afterFirstFactor(await run());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Anmeldung fehlgeschlagen. Bitte versuchen Sie es erneut.");
    } finally {
      setBusy(false);
    }
  }

  function onCredentials(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) return setError("Bitte E-Mail und Passwort eingeben.");
    void signIn(() => api.session.login(email, password));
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
                <p className="text-[15px] leading-[22px] text-ink-soft">Wählen Sie, wie Sie sich anmelden möchten.</p>
              </div>
              {!httpMode && (
                <>
                  <GoogleButton onClick={() => void signIn(() => api.session.loginWithGoogle())} loading={busy}>
                    Mit Google anmelden
                  </GoogleButton>
                  <div className="flex items-center gap-3 text-[13px] text-ink-soft" aria-hidden>
                    <span className="h-px flex-1 bg-ink-soft/30" /> oder mit E-Mail <span className="h-px flex-1 bg-ink-soft/30" />
                  </div>
                </>
              )}
              <TextField label="E-Mail" type="email" autoComplete="username" value={email} onChange={setEmail} placeholder="name@beispiel.de" />
              <PasswordField label="Passwort" value={password} onChange={setPassword} />
              <Link href="/passwort-vergessen" className="-mt-3 self-end text-[13px] font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline">
                Passwort vergessen?
              </Link>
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
                    {accounts.map((a) => (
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
                    {!httpMode && <Link
                      href={`/registrieren?token=${DEMO_INVITE_TOKEN}`}
                      className="rounded-sm bg-white/80 px-3 py-1.5 text-left text-[13px] leading-[18px] transition-colors hover:bg-white"
                    >
                      <span className="font-semibold">Einladungslink öffnen</span>
                      <span className="block text-ink-soft">Registrierung einer neuen Vermieterin</span>
                    </Link>}
                  </div>
                  {!httpMode && <p className="mt-2 text-[12px] leading-[18px] text-ink-soft">Demo: „Mit Google anmelden“ meldet Bernd Beispiel an.</p>}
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

/**
 * Only a path on this site. The URL parser drops tabs and newlines, reads "\\" as "/" and resolves dot segments, so
 * "/\t/host", "/\\host" and "/.//host" are all checked as the browser will read them. A resolved path that still
 * starts with "//" would be protocol-relative when handed to the router, so it is refused too.
 */
function sameSitePath(next: string | null): string | null {
  if (!next?.startsWith("/")) return null;
  const url = new URL(next, window.location.origin);
  if (url.origin !== window.location.origin || url.pathname.startsWith("//")) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}
