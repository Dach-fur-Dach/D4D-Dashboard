"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Home } from "lucide-react";
import { MIN_PASSWORD_LENGTH } from "@d4d/shared";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { GoogleButton } from "@/components/google-button";
import { PasswordField, TextField } from "@/components/ui/fields";
import { ErrorState, LoadingBlocks } from "@/components/page-state";
import { api, ApiError } from "@/lib/api";
import { useAsync } from "@/lib/hooks";

export function RegistrierenView() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const invitation = useAsync(() => api.session.invitation(token), [token]);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function finish(run: () => Promise<unknown>) {
    setError(undefined);
    setBusy(true);
    try {
      await run();
      router.replace("/uebersicht");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.issues?.[0]?.message ?? err.message : "Registrierung fehlgeschlagen. Bitte versuchen Sie es erneut.");
    } finally {
      setBusy(false);
    }
  }

  const info = invitation.data;

  return (
    <main className="flex min-h-dvh items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-[520px] space-y-6 rounded-xl border border-white/80 bg-white/85 p-7 shadow-[0_30px_80px_rgba(28,70,100,0.14)] backdrop-blur-2xl sm:p-10">
        <Logo />
        {invitation.loading && !info && <LoadingBlocks rows={1} />}
        {invitation.error && !info && (
          <>
            <ErrorState message={invitation.error.message} />
            <Link href="/login" className="block text-center text-[15px] font-semibold hover:underline">
              Zur Anmeldung
            </Link>
          </>
        )}
        {info && (
          <div className="flex flex-col gap-5">
            <div>
              <h1 className="text-[30px] font-bold leading-[38px]">Willkommen{info.name ? `, ${info.name}` : ""}</h1>
              <p className="mt-1 text-[16px] leading-6 text-ink-soft">
                Legen Sie Ihren Zugang zum Kundenportal an. Das dauert eine Minute.
              </p>
            </div>
            <p className="flex items-center gap-2 rounded-md bg-brand-light/70 px-3 py-2.5 text-[14px] leading-5">
              <Home className="size-4 shrink-0" aria-hidden /> Ihr Projekt: {info.objekt}
            </p>

            <GoogleButton onClick={() => void finish(() => api.session.registerWithGoogle(token))} loading={busy}>
              Mit Google registrieren
            </GoogleButton>
            <div className="flex items-center gap-3 text-[13px] text-ink-soft" aria-hidden>
              <span className="h-px flex-1 bg-ink-soft/30" /> oder mit Passwort <span className="h-px flex-1 bg-ink-soft/30" />
            </div>

            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void finish(() => api.session.register(token, password));
              }}
              className="flex flex-col gap-5"
            >
              <TextField label="E-Mail" value={info.email} onChange={() => undefined} readOnly autoComplete="username" />
              <PasswordField label="Passwort wählen" value={password} onChange={setPassword} autoComplete="new-password" />
              <p className="-mt-3 text-[13px] leading-[18px] text-ink-soft">Mindestens {MIN_PASSWORD_LENGTH} Zeichen.</p>
              {error && (
                <p role="alert" className="rounded-sm bg-white/70 px-3 py-2 text-[14px] leading-5 text-danger shadow-[inset_0_0_0_1.5px_var(--danger)]">
                  {error}
                </p>
              )}
              <Button type="submit" size="lg" loading={busy}>
                Zugang anlegen
              </Button>
            </form>
          </div>
        )}
      </div>
    </main>
  );
}
