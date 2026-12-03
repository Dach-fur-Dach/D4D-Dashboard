import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/* Status is always word + icon, never color alone (D4D badge rule). */
const badgeVariants = cva("inline-flex items-center gap-1.5 rounded-[999px] px-2.5 py-0.5 text-[12px] leading-[18px] font-medium", {
  variants: {
    tone: {
      default: "bg-brand-light text-brand-ink",
      secondary: "bg-brand-secondary text-on-secondary",
      success: "bg-success-light text-success",
      warning: "bg-warning-light text-warning",
      danger: "bg-danger-light text-danger",
      muted: "bg-surface-grau text-ink-muted shadow-[inset_0_0_0_1px_var(--line)]",
    },
  },
  defaultVariants: { tone: "default" },
});

export function Badge({ className, tone, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
