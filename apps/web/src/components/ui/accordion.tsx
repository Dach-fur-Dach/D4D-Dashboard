"use client";

import * as React from "react";
import * as A from "@radix-ui/react-accordion";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export const Accordion = A.Root;

export function AccordionItem({ className, ...props }: React.ComponentProps<typeof A.Item>) {
  return <A.Item className={cn("glass-inner overflow-hidden rounded-md", className)} {...props} />;
}

export function AccordionTrigger({ className, children, ...props }: React.ComponentProps<typeof A.Trigger>) {
  return (
    <A.Header className="flex">
      <A.Trigger
        className={cn(
          "group flex flex-1 items-center justify-between gap-4 px-5 py-4 text-left text-[16px] font-semibold leading-6 hover:bg-white/40 focus-visible:outline-[3px] focus-visible:-outline-offset-3 focus-visible:outline-ink",
          className,
        )}
        {...props}
      >
        {children}
        <ChevronDown className="size-5 shrink-0 text-ink-soft transition-transform group-data-[state=open]:rotate-180" aria-hidden />
      </A.Trigger>
    </A.Header>
  );
}

export function AccordionContent({ className, children, ...props }: React.ComponentProps<typeof A.Content>) {
  return (
    <A.Content className="acc-content overflow-hidden" {...props}>
      <div className={cn("px-5 pb-5 text-[15px] leading-6 text-ink-soft", className)}>{children}</div>
    </A.Content>
  );
}
