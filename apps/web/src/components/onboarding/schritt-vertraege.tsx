"use client";

import type { KundeProjekt } from "@d4d/shared";
import { StepSection } from "@/components/ui/step-section";

/**
 * Seam for step 3. The onboarding page renders it inside StepCard number 3, so it returns StepSections only.
 * This placeholder is replaced by the contracts step (standard conditions, contract table, downloads).
 */
export function SchrittVertraege({ projekt }: { projekt: KundeProjekt }) {
  return (
    <StepSection title="Mieterstromverträge" description="Dieser Schritt wird gerade vorbereitet.">
      <p className="text-[15px] text-ink-muted" data-projekt={projekt.id}>
        Hier legen Sie bald je Zähler einen Mieterstromvertrag an.
      </p>
    </StepSection>
  );
}
