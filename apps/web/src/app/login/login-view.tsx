"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, FlaskConical } from "lucide-react";
import { FormError } from "@/components/auth-card";
import { Logo } from "@/components/logo";
import { EMPTY_PASSWORD_CHOICE, NewPasswordFields, passwordChoiceErrors, type PasswordErrors } from "@/components/new-password-fields";
import { Button } from "@/components/ui/button";
import { PasswordField, TextField } from "@/components/ui/fields";
import { api, ApiError, type LoginResult } from "@/lib/api";
import { DEMO_ACCOUNTS } from "@/lib/mock/seed";
import { HTTP_DEMO_ACCOUNTS } from "@/lib/api/http-demo-accounts";

/** Email first, then what the email needs: the password, or (first login, forgotten password) an emailed code and a new password. */
type Phase = "email" | "password" | "confirm" | "code" | "newPassword" | "totp";

const messageOf = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);
const digitsOnly = (v: string) => v.replace(/\D/g, "").slice(0, 6);

export function LoginView() {
  const router = useRouter();
  const params = useSearchParams();
  const [phase, setPhase] = useState<Phase>("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState(EMPTY_PASSWORD_CHOICE);
  const [passwordErrors, setPasswordErrors] = useState<PasswordErrors>({});
  const [code, setCode] = useState("");
  const [demoCode, setDemoCode] = useState<string>();
  const [forgot, setForgot] = useState(false);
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

  function show(next: Phase) {
    setError(undefined);
    setCode("");
    setPhase(next);
  }

  async function run(action: () => Promise<void>, fallback: string) {
    setError(undefined);
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(messageOf(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  async function sendCode(reason: "first" | "forgot") {
    const { demoCode: sent } = await api.session.sendLoginCode(email);
    setForgot(reason === "forgot");
    setDemoCode(sent);
    show("code");
  }

  function onEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return setError("Bitte geben Sie Ihre E-Mail-Adresse ein.");
    void run(async () => {
      const status = await api.session.checkEmail(email);
      if (status === "unbekannt") throw new ApiError("forbidden", "Für diese E-Mail-Adresse ist kein Zugang hinterlegt. Bitte wenden Sie sich an Dach für Dach.");
      show(status === "passwort" ? "password" : "confirm");
    }, "Die E-Mail-Adresse konnte nicht geprüft werden. Bitte versuchen Sie es erneut.");
  }

  function onPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!password) return setError("Bitte geben Sie Ihr Passwort ein.");
    void run(async () => afterFirstFactor(await api.session.login(email, password)), "Anmeldung fehlgeschlagen. Bitte versuchen Sie es erneut.");
  }

  function onCode(e: React.FormEvent) {
    e.preventDefault();
    void run(async () => {
      await api.session.verifyLoginCode(email, code);
      show("newPassword");
    }, "Der Code konnte nicht geprüft werden.");
  }

  function onNewPassword(e: React.FormEvent) {
    e.preventDefault();
    const found = passwordChoiceErrors(newPassword);
    setPasswordErrors(found);
    if (Object.keys(found).length > 0) return;
    void run(async () => afterFirstFactor(await api.session.setPassword(newPassword.password)), "Das Passwort konnte nicht gespeichert werden.");
  }

  function onTotp(e: React.FormEvent) {
    e.preventDefault();
    void run(async () => {
      await api.session.verifyTotp(code);
      go("/admin");
    }, "Code konnte nicht geprüft werden.");
  }

  function changeEmail() {
    setPassword("");
    setNewPassword(EMPTY_PASSWORD_CHOICE);
    show("email");
  }

  const back = (onClick: () => void, label = "Zurück") => (
    <button type="button" onClick={onClick} className="flex w-fit items-center gap-1.5 text-[14px] font-medium text-ink-soft hover:text-ink">
      <ArrowLeft className="size-4" aria-hidden /> {label}
    </button>
  );
  const signedEmail = <span className="font-semibold text-ink">{email.trim()}</span>;

  const formClass = "mx-auto flex w-full max-w-sm flex-col gap-5";

  return (
    <main className="flex min-h-dvh items-center justify-center p-3 sm:p-6">
      <div className="grid w-full max-w-[1040px] overflow-hidden rounded-xl border border-white/80 bg-white/25 shadow-[0_30px_80px_rgba(28,70,100,0.14)] backdrop-blur-2xl lg:grid-cols-[1.05fr_1fr]">
        {/* Left: welcome */}
        <section className="relative flex flex-col justify-between gap-10 p-7 sm:p-10 lg:min-h-[640px] lg:border-r lg:border-white/80">
          <Logo />
          <div>
            <h1 className="text-[36px] font-bold leading-[42px] tracking-[-0.02em] sm:text-[46px] sm:leading-[52px]">
              Willkommen im Kundenportal
            </h1>
            <p className="mt-4 max-w-md text-[16px] leading-6 text-ink/80">
              Hier pflegen Sie die Daten Ihres Mieterstrom-Projekts und sehen, wie es weitergeht. Der Zugang ist nur für Kundinnen und Kunden von Dach für Dach möglich.
            </p>
          </div>
        </section>

        {/* Right: form */}
        <section className="flex flex-col justify-center bg-white/85 p-7 sm:p-12">
          {phase === "email" && (
            <form onSubmit={onEmail} noValidate className={formClass}>
              <div className="text-center">
                <h2 className="text-[27px] font-bold leading-10">Anmelden</h2>
                <p className="text-[15px] leading-[22px] text-ink-soft">Geben Sie Ihre E-Mail-Adresse ein.</p>
              </div>
              <TextField label="E-Mail" type="email" autoComplete="username" value={email} onChange={setEmail} placeholder="name@beispiel.de" autoFocus />
              <FormError message={error} />
              <Button type="submit" size="lg" loading={busy}>
                Weiter
              </Button>
              <p className="text-center text-[13px] leading-[18px] text-ink-soft">
                Noch keinen Zugang? Wenden Sie sich an Dach für Dach, sobald Ihr Projekt so weit ist.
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
                    {!httpMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setEmail(DEMO_FIRST_LOGIN_EMAIL);
                          setError(undefined);
                        }}
                        className="rounded-sm bg-white/80 px-3 py-1.5 text-left text-[13px] leading-[18px] transition-colors hover:bg-white"
                      >
                        <span className="font-semibold">Erste Anmeldung</span>
                        <span className="block text-ink-soft">{DEMO_FIRST_LOGIN_EMAIL}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </form>
          )}

          {phase === "password" && (
            <form onSubmit={onPassword} noValidate className={formClass}>
              {back(changeEmail, "Andere E-Mail")}
              <div>
                <h2 className="text-[27px] font-bold leading-10">Passwort</h2>
                <p className="text-[15px] leading-[22px] text-ink-soft">Melden Sie sich als {signedEmail} an.</p>
              </div>
              <PasswordField label="Passwort" value={password} onChange={setPassword} />
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => sendCode("forgot"), "Der Code konnte nicht gesendet werden.")}
                className="-mt-3 self-end text-[13px] font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline"
              >
                Passwort vergessen?
              </button>
              <FormError message={error} />
              <Button type="submit" size="lg" loading={busy}>
                Anmelden
              </Button>
            </form>
          )}

          {phase === "confirm" && (
            <div className={formClass}>
              {back(changeEmail, "Andere E-Mail")}
              <div>
                <h2 className="text-[27px] font-bold leading-10">Erste Anmeldung</h2>
                <p className="text-[15px] leading-[22px] text-ink-soft">
                  Für {signedEmail} ist noch kein Passwort festgelegt. Wir senden Ihnen einen sechsstelligen Code, mit dem Sie Ihre E-Mail-Adresse bestätigen.
                </p>
              </div>
              <FormError message={error} />
              <Button size="lg" loading={busy} onClick={() => void run(() => sendCode("first"), "Der Code konnte nicht gesendet werden.")}>
                Code senden
              </Button>
            </div>
          )}

          {phase === "code" && (
            <form onSubmit={onCode} noValidate className={formClass}>
              {back(() => show(forgot ? "password" : "confirm"))}
              <div>
                <h2 className="text-[27px] font-bold leading-10">Code eingeben</h2>
                <p className="text-[15px] leading-[22px] text-ink-soft">
                  Wir haben einen sechsstelligen Code an {signedEmail} gesendet. Bitte prüfen Sie auch Ihren Spam-Ordner.
                </p>
              </div>
              {demoCode && (
                <p className="flex items-center gap-2 rounded-md bg-brand-light/70 px-3 py-2.5 text-[14px] font-semibold leading-5">
                  <FlaskConical className="size-4 shrink-0" aria-hidden /> Demo: Code aus der simulierten E-Mail: {demoCode}
                </p>
              )}
              <TextField
                label="Code"
                value={code}
                onChange={(v) => setCode(digitsOnly(v))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                autoFocus
                className="[&_input]:text-center [&_input]:text-[22px] [&_input]:tracking-[0.4em]"
              />
              <FormError message={error} />
              <Button type="submit" size="lg" loading={busy} disabled={code.length !== 6}>
                Code bestätigen
              </Button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => sendCode(forgot ? "forgot" : "first"), "Der Code konnte nicht gesendet werden.")}
                className="self-start text-[14px] text-ink-soft underline-offset-4 hover:text-ink hover:underline"
              >
                Code erneut senden
              </button>
            </form>
          )}

          {phase === "newPassword" && (
            <form onSubmit={onNewPassword} noValidate className={formClass}>
              <div>
                <h2 className="text-[27px] font-bold leading-10">{forgot ? "Neues Passwort festlegen" : "Passwort festlegen"}</h2>
                <p className="text-[15px] leading-[22px] text-ink-soft">Ihre E-Mail-Adresse ist bestätigt. Mit diesem Passwort melden Sie sich künftig an.</p>
              </div>
              <TextField label="E-Mail" value={email.trim()} onChange={() => undefined} readOnly autoComplete="username" />
              <NewPasswordFields values={newPassword} onChange={setNewPassword} errors={passwordErrors} />
              <FormError message={error} />
              <Button type="submit" size="lg" loading={busy}>
                Passwort speichern
              </Button>
            </form>
          )}

          {phase === "totp" && (
            <form onSubmit={onTotp} noValidate className={formClass}>
              {back(changeEmail)}
              <div>
                <h2 className="text-[27px] font-bold leading-10">Zwei-Faktor-Code</h2>
                <p className="text-[15px] leading-[22px] text-ink-soft">Geben Sie den sechsstelligen Code aus Ihrer Authenticator-App ein.</p>
              </div>
              <TextField
                label="Code"
                value={code}
                onChange={(v) => setCode(digitsOnly(v))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                autoFocus
                className="[&_input]:text-center [&_input]:text-[22px] [&_input]:tracking-[0.4em]"
                hint={demo ? "Demo: jeder sechsstellige Code wird akzeptiert." : undefined}
              />
              <FormError message={error} />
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

/** The mock landlord who has no login yet (seed.ts, Cora Neu). */
const DEMO_FIRST_LOGIN_EMAIL = "cora.neu@example.test";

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
