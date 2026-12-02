"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PASSWORD_LINK_TYPES, type PasswordLinkType } from "@d4d/shared";
import { AuthCard, FormError } from "@/components/auth-card";
import { EMPTY_PASSWORD_CHOICE, NewPasswordFields, passwordChoiceErrors, type PasswordErrors } from "@/components/new-password-fields";
import { LoadingBlocks } from "@/components/page-state";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/fields";
import { api, ApiError, type LoginResult } from "@/lib/api";

type Phase = { step: "checking" } | { step: "invalid"; message: string } | { step: "password"; email: string } | { step: "totp" };

const INVALID_LINK = "Dieser Link ist ungültig oder abgelaufen. Bitte fordern Sie einen neuen Link an.";

function linkTypeOf(value: string | null): PasswordLinkType | null {
  return PASSWORD_LINK_TYPES.find((t) => t === value) ?? null;
}

const messageOf = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

export function PasswortSetzenView() {
  const router = useRouter();
  const params = useSearchParams();
  const tokenHash = params.get("token_hash");
  const type = linkTypeOf(params.get("type"));
  const [phase, setPhase] = useState<Phase>({ step: "checking" });
  const [values, setValues] = useState(EMPTY_PASSWORD_CHOICE);
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  // A link works once, so the check must not run twice (React runs effects twice in development).
  const opened = useRef(false);

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (!tokenHash || !type) {
      setPhase({ step: "invalid", message: INVALID_LINK });
      return;
    }
    api.session.openPasswordLink(tokenHash, type).then(
      ({ email }) => setPhase({ step: "password", email }),
      (err: unknown) => setPhase({ step: "invalid", message: messageOf(err, INVALID_LINK) }),
    );
  }, [tokenHash, type]);

  function go(path: string) {
    router.replace(path);
    router.refresh();
  }

  function afterPassword(r: LoginResult) {
    if (r.status === "totp_required") setPhase({ step: "totp" });
    else if (r.status === "totp_enrollment_required") go("/admin/2fa");
    else go(r.user.role === "admin" ? "/admin" : "/uebersicht");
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

  function onPassword(e: React.FormEvent) {
    e.preventDefault();
    const found = passwordChoiceErrors(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    void run(async () => afterPassword(await api.session.setPassword(values.password)), "Das Passwort konnte nicht gespeichert werden.");
  }

  function onTotp(e: React.FormEvent) {
    e.preventDefault();
    void run(async () => {
      await api.session.verifyTotp(code);
      go("/admin");
    }, "Der Code konnte nicht geprüft werden.");
  }

  return (
    <AuthCard>
      {phase.step === "checking" && <LoadingBlocks rows={1} />}

      {phase.step === "invalid" && (
        <div className="flex flex-col gap-4">
          <h1 className="text-[27px] font-bold leading-10">Link nicht gültig</h1>
          <FormError message={phase.message} />
          <Link href="/passwort-vergessen" className="text-[15px] font-semibold text-ink underline-offset-4 hover:underline">
            Neuen Link anfordern
          </Link>
          <Link href="/login" className="text-[14px] text-ink-soft hover:text-ink">
            Zur Anmeldung
          </Link>
        </div>
      )}

      {phase.step === "password" && (
        <form onSubmit={onPassword} noValidate className="flex flex-col gap-5">
          <div>
            <h1 className="text-[27px] font-bold leading-10">{type === "invite" ? "Willkommen im Kundenportal" : "Neues Passwort festlegen"}</h1>
            <p className="mt-1 text-[15px] leading-[22px] text-ink-soft">
              {type === "invite" ? "Legen Sie Ihr Passwort fest. Danach sind Sie direkt angemeldet." : "Wählen Sie ein neues Passwort für Ihr Konto."}
            </p>
          </div>
          <TextField label="E-Mail" value={phase.email} onChange={() => undefined} readOnly autoComplete="username" />
          <NewPasswordFields values={values} onChange={setValues} errors={errors} />
          <FormError message={error} />
          <Button type="submit" size="lg" loading={busy}>
            Passwort speichern
          </Button>
        </form>
      )}

      {phase.step === "totp" && (
        <form onSubmit={onTotp} noValidate className="flex flex-col gap-5">
          <div>
            <h1 className="text-[27px] font-bold leading-10">Zwei-Faktor-Code</h1>
            <p className="text-[15px] leading-[22px] text-ink-soft">
              Ihr Passwort ist gespeichert. Geben Sie jetzt den sechsstelligen Code aus Ihrer Authenticator-App ein.
            </p>
          </div>
          <TextField
            label="Code"
            value={code}
            onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456"
            autoFocus
          />
          <FormError message={error} />
          <Button type="submit" size="lg" loading={busy}>
            Bestätigen
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
