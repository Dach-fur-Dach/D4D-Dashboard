"use client";

import { useState } from "react";
import { KeyRound } from "lucide-react";
import { FormError } from "@/components/auth-card";
import { EMPTY_PASSWORD_CHOICE, NewPasswordFields, passwordChoiceErrors, type PasswordErrors } from "@/components/new-password-fields";
import { PageHeader } from "@/components/page-state";
import { Button } from "@/components/ui/button";
import { PasswordField, TextField } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";

export function KontoView({ email }: { email: string }) {
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [currentError, setCurrentError] = useState<string>();
  const [values, setValues] = useState(EMPTY_PASSWORD_CHOICE);
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  function validate(): boolean {
    const found = passwordChoiceErrors(values);
    setErrors(found);
    setCurrentError(current ? undefined : "Bitte geben Sie Ihr aktuelles Passwort ein.");
    return Boolean(current) && Object.keys(found).length === 0;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    if (!validate()) return;
    setBusy(true);
    try {
      await api.session.changePassword(current, values.password);
      setCurrent("");
      setValues(EMPTY_PASSWORD_CHOICE);
      toast.push({ tone: "success", title: "Passwort geändert", description: "Ab sofort melden Sie sich mit dem neuen Passwort an." });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Das Passwort konnte nicht geändert werden. Bitte versuchen Sie es erneut.";
      if (err instanceof ApiError && err.issues?.[0]?.path[0] === "current") setCurrentError(message);
      else setError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Konto" subtitle="Ihre Anmeldedaten für das Kundenportal." />
      <section className="glass-inner max-w-xl rounded-lg p-5 sm:p-6" aria-labelledby="passwort-h">
        <h2 id="passwort-h" className="mb-4 flex items-center gap-2 text-[20px] font-bold leading-7">
          <KeyRound className="size-5" aria-hidden /> Passwort ändern
        </h2>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
          <TextField
            label="E-Mail"
            value={email}
            onChange={() => undefined}
            readOnly
            autoComplete="username"
            hint="Ihre E-Mail-Adresse ändert Dach für Dach für Sie."
          />
          <PasswordField label="Aktuelles Passwort" value={current} onChange={setCurrent} error={currentError} autoComplete="current-password" />
          <NewPasswordFields values={values} onChange={setValues} errors={errors} />
          <FormError message={error} />
          <Button type="submit" loading={busy} className="self-start">
            Passwort ändern
          </Button>
        </form>
      </section>
    </>
  );
}
