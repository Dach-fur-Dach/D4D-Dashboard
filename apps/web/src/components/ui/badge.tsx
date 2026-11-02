import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/* Status is always word + icon, never color alone (D4D badge rule). */
const badgeVariants = cva("inline-flex items-center gap-1.5 rounded-[999px] px-3 py-1 text-[12px] leading-[18px] font-semibold", {
  variants: {
    tone: {
      default: "bg-brand-light/90 text-ink",
      secondary: "bg-brand-secondary text-on-secondary",
      success: "bg-white/60 text-success shadow-[inset_0_0_0_1.5px_var(--success)]",
      danger: "bg-white/60 text-danger shadow-[inset_0_0_0_1.5px_var(--danger)]",
      muted: "bg-white/60 text-ink-soft shadow-[inset_0_0_0_1px_rgba(86,96,105,0.4)]",
    },
  },
  defaultVariants: { tone: "default" },
});

export function Badge({ className, tone, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
