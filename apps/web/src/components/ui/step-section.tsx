import * as React from "react";

interface StepSectionProps {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

/** A part of a step, separated from the one before by a divider, never by a second box. */
export function StepSection({ title, description, actions, children }: StepSectionProps) {
  const headingId = React.useId();
  return (
    <section aria-labelledby={headingId} className="border-t border-line pt-6 first:border-t-0 first:pt-0 [&+&]:mt-8">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 max-w-[80ch]">
          <h3 id={headingId} className="text-[17px] font-medium leading-6 tracking-[-0.01em]">
            {title}
          </h3>
          {description && <div className="mt-1 text-[14px] leading-[22px] text-ink-muted">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}
