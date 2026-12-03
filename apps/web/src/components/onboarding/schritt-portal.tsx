"use client";

import { ArrowRight, CalendarDays } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { StepSection } from "@/components/ui/step-section";
import { MIETERWECHSEL_FAQ, MIETER_HINZUFUEGEN_FAQ, TERMIN_BUCHEN_HREF, TERMIN_FAQ, type OnboardingFaq } from "@/lib/onboarding-content";

/** Step 5: what happens once the portal is live. Tenant access is not built yet, so this step informs and links. */
export function SchrittPortal({ onMieterwechsel }: { onMieterwechsel: () => void }) {
  return (
    <>
      <StepSection
        title="Mieter hinzufügen"
        description="Ihre Mieter erhalten später einen eigenen Zugang mit ihrem Verbrauch und ihren Abrechnungen. Sie laden sie dann hier mit ihrer E-Mail-Adresse ein, die Mieter bekommen automatisch eine E-Mail mit ihrem Zugang."
        actions={<Badge tone="muted">In Vorbereitung</Badge>}
      >
        <SectionFaq items={MIETER_HINZUFUEGEN_FAQ} />
      </StepSection>

      <StepSection
        title="Onboarding-Termin buchen (optional)"
        description="Falls gewünscht, erklären wir Ihnen das Portal in einem kurzen Termin."
        actions={
          <a href={TERMIN_BUCHEN_HREF} className={buttonVariants({ variant: "ghost" })}>
            <CalendarDays className="size-4" aria-hidden /> Termin buchen
          </a>
        }
      >
        <SectionFaq items={TERMIN_FAQ} />
      </StepSection>

      <StepSection
        title="Mieterwechsel (nur bei Bedarf)"
        description="Wenn ein Mieter auszieht oder nicht mehr am Mieterstrom teilnehmen möchte, geben Sie das an, damit wir korrekt abrechnen können."
        actions={
          <Button variant="ghost" onClick={onMieterwechsel}>
            Mieterwechsel erfassen <ArrowRight className="size-4" aria-hidden />
          </Button>
        }
      >
        <SectionFaq items={MIETERWECHSEL_FAQ} />
      </StepSection>
    </>
  );
}

function SectionFaq({ items }: { items: OnboardingFaq[] }) {
  return (
    <Accordion type="single" collapsible className="border-t border-line">
      {items.map((item, i) => (
        <AccordionItem key={item.q} value={`frage-${i}`}>
          <AccordionTrigger className="text-[15px]">{item.q}</AccordionTrigger>
          <AccordionContent>{item.a}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
