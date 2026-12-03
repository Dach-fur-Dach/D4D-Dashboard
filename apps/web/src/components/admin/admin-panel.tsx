import type { LucideIcon } from "lucide-react";
import { Lock } from "lucide-react";

interface AdminPanelProps {
  /** Anchor for in-page links, also the base of the heading id. */
  id: string;
  title: string;
  description?: React.ReactNode;
  icon?: LucideIcon;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

/** One flat surface of the admin Projekt page. Structure inside comes from dividers and rows, not from nested cards. */
export function AdminPanel({ id, title, description, icon: Icon, actions, children }: AdminPanelProps) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="glass-inner scroll-mt-6 rounded-xl p-5 sm:p-6 xl:p-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 items-start gap-3">
          {Icon && (
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-light text-brand-ink" aria-hidden>
              <Icon className="size-5" strokeWidth={1.75} />
            </span>
          )}
          <div className="min-w-0 max-w-[80ch]">
            <h2 id={`${id}-h`} className="text-[20px] font-medium leading-7 tracking-[-0.01em]">
              {title}
            </h2>
            {description && <div className="mt-0.5 text-[14px] leading-[22px] text-ink-muted">{description}</div>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <div className="mt-6">{children}</div>
    </section>
  );
}

/** Marks fields the landlord never sees. */
export function NurIntern() {
  return (
    <span className="inline-flex items-center gap-1 rounded-[999px] bg-brand-secondary-light px-2 py-0.5 text-[12px] font-medium leading-[18px] text-ink">
      <Lock className="size-3" aria-hidden /> Nur intern
    </span>
  );
}
