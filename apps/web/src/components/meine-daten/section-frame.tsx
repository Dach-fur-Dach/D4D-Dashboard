"use client";

import type { LucideIcon } from "lucide-react";
import { Check, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface SectionHeading {
  id: string;
  icon: LucideIcon;
  title: string;
  description: string;
}

export function SectionHeader({ id, icon: Icon, title, description, action }: SectionHeading & { action?: React.ReactNode }) {
  return (
    <header className="flex items-start gap-4 p-5 pb-0 sm:p-6 sm:pb-0">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-brand-light" aria-hidden>
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id={`h-${id}`} className="text-[20px] font-bold leading-7">
          {title}
        </h2>
        <p className="text-[14px] leading-5 text-ink-soft">{description}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}

/** One saveable block: header, body, and a footer that always says whether anything is unsaved. */
export function SectionFrame({
  dirty,
  saving,
  onSave,
  onCancel,
  children,
  ...heading
}: SectionHeading & {
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  /** Only set where the form is opened from a read-only view (admin). */
  onCancel?: () => void;
  children: React.ReactNode;
}) {
  return (
    <section id={`section-${heading.id}`} aria-labelledby={`h-${heading.id}`} className="glass-inner scroll-mt-6 rounded-lg">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <SectionHeader {...heading} />
        <div className="space-y-5 p-5 sm:p-6">{children}</div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/70 px-5 py-4 sm:px-6">
          <p className="flex items-center gap-2 text-[13px] leading-[18px] text-ink-soft" aria-live="polite">
            {dirty ? (
              <>
                <Circle className="size-3 fill-brand-secondary text-ink" aria-hidden /> Ungespeicherte Änderungen
              </>
            ) : (
              <>
                <Check className="size-4 text-success" aria-hidden /> Alle Änderungen gespeichert
              </>
            )}
          </p>
          <div className="flex items-center gap-2">
            {onCancel && (
              <Button type="button" variant="quiet" onClick={onCancel} disabled={saving}>
                Abbrechen
              </Button>
            )}
            <Button type="submit" loading={saving} disabled={!dirty}>
              Speichern
            </Button>
          </div>
        </footer>
      </form>
    </section>
  );
}
