"use client";

import * as React from "react";
import { AlertCircle, ChevronDown, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

/** Size, type and focus of every text control, without its surface. */
export const controlBase =
  "w-full rounded-sm px-3.5 py-2.5 text-[15px] leading-[22px] text-ink placeholder:text-ink-muted disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink";
const control = cn("glass-field", controlBase);

export function Field({
  label,
  htmlFor,
  hint,
  error,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: React.ReactNode;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-[13px] font-semibold leading-[18px] text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-msg`} role="alert" className="flex items-start gap-1.5 text-[13px] leading-[18px] text-danger">
          <AlertCircle className="mt-px size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-msg`} className="text-[13px] leading-[18px] text-ink-soft">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

interface BaseProps {
  label: string;
  error?: string;
  hint?: React.ReactNode;
  className?: string;
}

export function TextField({
  label,
  value,
  onChange,
  error,
  hint,
  className,
  suffix,
  type = "text",
  ...rest
}: BaseProps & {
  value: string;
  onChange: (v: string) => void;
  suffix?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "className">) {
  const id = React.useId();
  return (
    <Field label={label} htmlFor={id} hint={hint} error={error} className={className}>
      <div className="relative">
        <input
          id={id}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-msg` : undefined}
          className={cn(control, suffix && "pr-16")}
          {...rest}
        />
        {suffix && (
          <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-[13px] text-ink-soft">{suffix}</span>
        )}
      </div>
    </Field>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  error,
  hint,
  className,
  suffix,
  ...rest
}: BaseProps & {
  value: number | null;
  onChange: (v: number | null) => void;
  suffix?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "className" | "type">) {
  const id = React.useId();
  return (
    <Field label={label} htmlFor={id} hint={hint} error={error} className={className}>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step="0.01"
          min={0}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-msg` : undefined}
          className={cn(control, suffix && "pr-20")}
          {...rest}
        />
        {suffix && (
          <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-[13px] text-ink-soft">{suffix}</span>
        )}
      </div>
    </Field>
  );
}

export function TextareaField({
  label,
  value,
  onChange,
  error,
  hint,
  className,
  rows = 4,
}: BaseProps & { value: string; onChange: (v: string) => void; rows?: number }) {
  const id = React.useId();
  return (
    <Field label={label} htmlFor={id} hint={hint} error={error} className={className}>
      <textarea
        id={id}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-msg` : undefined}
        className={cn(control, "resize-y")}
      />
    </Field>
  );
}

/** An option whose shown label may repeat, for example two landlords with the same name. */
export type SelectOption = { value: string; label: string };

export function SelectField({
  label,
  value,
  onChange,
  error,
  hint,
  className,
  options,
  placeholder,
}: BaseProps & { value: string; onChange: (v: string) => void; options: readonly (string | SelectOption)[]; placeholder?: string }) {
  const id = React.useId();
  return (
    <Field label={label} htmlFor={id} hint={hint} error={error} className={className}>
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-msg` : undefined}
          className={cn(control, "appearance-none pr-10")}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((o) => {
            const { value: v, label: l } = typeof o === "string" ? { value: o, label: o } : o;
            return (
              <option key={v} value={v}>
                {l}
              </option>
            );
          })}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" aria-hidden />
      </div>
    </Field>
  );
}

export function PasswordField({
  label,
  value,
  onChange,
  error,
  autoComplete = "current-password",
}: BaseProps & { value: string; onChange: (v: string) => void; autoComplete?: string }) {
  const id = React.useId();
  const [shown, setShown] = React.useState(false);
  return (
    <Field label={label} htmlFor={id} error={error}>
      <div className="relative">
        <input
          id={id}
          type={shown ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-msg` : undefined}
          className={cn(control, "pr-11")}
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? "Passwort verbergen" : "Passwort anzeigen"}
          className="absolute inset-y-0 right-1 flex w-10 items-center justify-center rounded-sm text-ink-soft hover:text-ink"
        >
          {shown ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
        </button>
      </div>
    </Field>
  );
}

export function SwitchField({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const id = React.useId();
  return (
    <div className="flex items-start gap-3">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-l`}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-6 w-11 shrink-0 rounded-[999px] transition-colors focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink",
          checked ? "bg-brand" : "bg-white/70 shadow-[inset_0_0_0_1px_rgba(86,96,105,0.55)]",
        )}
      >
        <span
          className={cn(
            "absolute left-0 top-0.5 size-5 rounded-full bg-white shadow-soft transition-transform",
            checked ? "translate-x-[22px]" : "translate-x-0.5",
          )}
        />
      </button>
      <div>
        <p id={`${id}-l`} className="text-[15px] font-semibold leading-6">
          {label} <span className="sr-only">{checked ? "(an)" : "(aus)"}</span>
        </p>
        {description && <p className="text-[13px] leading-[18px] text-ink-soft">{description}</p>}
      </div>
    </div>
  );
}
