"use client";

import * as React from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

export interface FaqItem {
  q: string;
  a: React.ReactNode;
}

/** The FAQ under a step: a small uppercase heading and one question open at a time. */
export function FaqBlock({ title = "Häufige Fragen", items }: { title?: string; items: FaqItem[] }) {
  const headingId = React.useId();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="border-t border-line pt-8">
      <h2 id={headingId} className="text-[12.5px] font-medium uppercase tracking-[0.09em] text-brand-ink">
        {title}
      </h2>
      <Accordion type="single" collapsible className="mt-3">
        {items.map((item, i) => (
          <AccordionItem key={item.q} value={`faq-${i}`}>
            <AccordionTrigger className="text-[15px]">{item.q}</AccordionTrigger>
            <AccordionContent>{item.a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}
