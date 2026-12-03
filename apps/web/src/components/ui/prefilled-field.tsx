"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Field, controlBase } from "@/components/ui/fields";

interface PrefilledTextFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "className" | "placeholder"> {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** The value used while the field is empty, shown as ghost text (e.g. "Standard: Objektadresse"). */
  suggestion: string;
  hint?: React.ReactNode;
  error?: string;
  className?: string;
}

/**
 * An optional field that falls back to a suggested value. Empty, it is grey
 * with the suggestion as ghost text; once the user types it turns white like
 * every other field. Saving an empty value keeps the suggestion.
 */
export function PrefilledTextField({ label, value, onChange, suggestion, hint, error, className, ...rest }: PrefilledTextFieldProps) {
  const id = React.useId();
  const empty = value === "";
  return (
    <Field label={label} htmlFor={id} hint={hint} error={error} className={className}>
      <input
        id={id}
        type="text"
        value={value}
        placeholder={suggestion}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-msg` : undefined}
        className={cn(
          controlBase,
          "transition-colors",
          error ? "shadow-[inset_0_0_0_1.5px_var(--danger)]" : empty ? "shadow-[inset_0_0_0_1px_var(--line)]" : "shadow-[inset_0_0_0_1px_var(--line-strong)]",
          empty ? "bg-surface-grau focus:bg-surface" : "bg-surface",
        )}
        {...rest}
      />
    </Field>
  );
}
