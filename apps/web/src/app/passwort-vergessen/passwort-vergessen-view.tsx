"use client";

import { useState } from "react";
import Link from "next/link";
import { FlaskConical, MailCheck } from "lucide-react";
import { AuthCard, FormError } from "@/components/auth-card";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/fields";
import { api, ApiError } from "@/lib/api";

/** One message whether or not the address has an account, so the page cannot be used to probe for customers. */
const SENT =
  "Wenn zu dieser E-Mail-Adresse ein Konto besteht, haben wir Ihnen einen Link zum Zurücksetzen geschickt. Bitte prüfen Sie auch Ihren Spam-Ordner. Der Link ist eine Stunde gültig.";

export function PasswortVergessenView() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [demoLink, setDemoLink] = useState<string>();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return setError("Bitte geben Sie Ihre E-Mail-Adresse ein.");
    setError(undefined);
    setBusy(true);
    try {
      setDemoLink((await api.session.requestPasswordReset(email)).demoLink);
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Das hat nicht geklappt. Bitte versuchen Sie es erneut.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard>
      {sent ? (
        <div className="flex flex-col gap-4">
          <h1 className="flex items-center gap-2 text-[27px] font-bold leading-10">
            <MailCheck className="size-7 text-success" aria-hidden /> E-Mail unterwegs
          </h1>
          <p role="status" className="text-[15px] leading-[22px]">
            {SENT}
          </p>
          {demoLink && (
            <Link href={demoLink} className="flex items-center gap-2 rounded-md bg-brand-light/70 px-3 py-2.5 text-[14px] font-semibold leading-5">
              <FlaskConical className="size-4 shrink-0" aria-hidden /> Demo: Link aus der simulierten E-Mail öffnen
            </Link>
          )}
          <Link href="/login" className="text-[14px] text-ink-soft hover:text-ink">
            Zur Anmeldung
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
          <div>
            <h1 className="text-[27px] font-bold leading-10">Passwort vergessen?</h1>
            <p className="mt-1 text-[15px] leading-[22px] text-ink-soft">
              Geben Sie die E-Mail-Adresse Ihres Kontos ein. Wir senden Ihnen einen Link, mit dem Sie ein neues Passwort festlegen.
            </p>
          </div>
          <TextField label="E-Mail" type="email" autoComplete="username" value={email} onChange={setEmail} placeholder="name@beispiel.de" />
          <FormError message={error} />
          <Button type="submit" size="lg" loading={busy}>
            Link anfordern
          </Button>
          <Link href="/login" className="text-center text-[14px] text-ink-soft hover:text-ink">
            Zurück zur Anmeldung
          </Link>
        </form>
      )}
    </AuthCard>
  );
}
