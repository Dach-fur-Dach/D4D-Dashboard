import type { LucideIcon } from "lucide-react";
import { StepStatePill, type StepState } from "@/components/ui/step-state-pill";

interface StepCardProps {
  number: number;
  title: string;
  state: StepState;
  icon?: LucideIcon;
  children: React.ReactNode;
}

/** The surface of one onboarding step: heading "Schritt N: Titel" with its state, then flat StepSections. On phones it drops its frame so it is not a box inside the content surface. */
export function StepCard({ number, title, state, icon: Icon, children }: StepCardProps) {
  const headingId = `schritt-${number}-titel`;
  return (
    <section aria-labelledby={headingId} className="bg-surface sm:rounded-xl sm:p-7 sm:shadow-[inset_0_0_0_1px_var(--line)] xl:p-9">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {Icon && (
          <span className="flex size-10 items-center justify-center rounded-full bg-brand-light text-brand-ink" aria-hidden>
            <Icon className="size-5" strokeWidth={1.75} />
          </span>
        )}
        <h2 id={headingId} className="text-[22px] font-medium leading-[30px] tracking-[-0.01em] sm:text-[24px] sm:leading-8">
          Schritt {number}: {title}
        </h2>
        <StepStatePill state={state} />
      </header>
      <div className="mt-6 sm:mt-8">{children}</div>
    </section>
  );
}
