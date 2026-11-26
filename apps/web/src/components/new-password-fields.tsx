"use client";

import { Check, Circle } from "lucide-react";
import { MIN_PASSWORD_LENGTH, passwordChoiceSchema, type PasswordChoice } from "@d4d/shared";
import { PasswordField } from "@/components/ui/fields";
import { cn } from "@/lib/utils";

export type PasswordErrors = Partial<Record<keyof PasswordChoice, string>>;

export const EMPTY_PASSWORD_CHOICE: PasswordChoice = { password: "", confirm: "" };

/** Field errors for a new password typed twice; empty when both are fine. */
export function passwordChoiceErrors(values: PasswordChoice): PasswordErrors {
  const result = passwordChoiceSchema.safeParse(values);
  if (result.success) return {};
  const errors: PasswordErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0] as keyof PasswordChoice;
    errors[key] ??= issue.message;
  }
  return errors;
}

function Rule({ met, children }: { met: boolean; children: React.ReactNode }) {
  const Icon = met ? Check : Circle;
  return (
    <li className={cn("flex items-center gap-2", met ? "text-success" : "text-ink-soft")}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
      <span className="sr-only">{met ? "(erfüllt)" : "(noch nicht erfüllt)"}</span>
    </li>
  );
}

/** New password, its repetition and the rules, which tick as they are met. */
export function NewPasswordFields({
  values,
  onChange,
  errors,
}: {
  values: PasswordChoice;
  onChange: (next: PasswordChoice) => void;
  errors: PasswordErrors;
}) {
  return (
    <>
      <PasswordField
        label="Neues Passwort"
        value={values.password}
        onChange={(password) => onChange({ ...values, password })}
        error={errors.password}
        autoComplete="new-password"
      />
      <PasswordField
        label="Neues Passwort wiederholen"
        value={values.confirm}
        onChange={(confirm) => onChange({ ...values, confirm })}
        error={errors.confirm}
        autoComplete="new-password"
      />
      <ul className="-mt-2 space-y-1 text-[13px] leading-[18px]" aria-label="Regeln für das Passwort">
        <Rule met={values.password.length >= MIN_PASSWORD_LENGTH}>Mindestens {MIN_PASSWORD_LENGTH} Zeichen</Rule>
        <Rule met={values.password.length > 0 && values.password === values.confirm}>Beide Eingaben stimmen überein</Rule>
        <li className="pl-[22px] text-ink-soft">Tipp: mehrere Wörter ergeben ein langes, gut merkbares Passwort. Nutzen Sie es nur hier.</li>
      </ul>
    </>
  );
}
