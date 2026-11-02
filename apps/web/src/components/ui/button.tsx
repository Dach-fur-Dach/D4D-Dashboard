import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/* Pills for CTAs per the D4D system. Text is always on-brand / on-secondary (#1C1C1C), never white. */
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap rounded-[999px] cursor-pointer select-none transition-[filter,background-color,box-shadow] disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink",
  {
    variants: {
      variant: {
        primary: "bg-brand text-on-brand hover:brightness-95 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_6px_18px_rgba(61,184,235,0.35)]",
        secondary: "bg-brand-secondary text-on-secondary hover:brightness-95 shadow-[inset_0_1px_0_rgba(255,255,255,0.5),0_6px_18px_rgba(252,215,139,0.5)]",
        ghost: "bg-transparent text-ink shadow-[inset_0_0_0_2px_var(--ink)] hover:bg-white/50",
        glass: "glass-field text-ink hover:bg-white/80",
        quiet: "bg-transparent text-ink hover:bg-white/55",
      },
      size: {
        sm: "text-[14px] leading-5 px-4 py-1.5",
        md: "text-[15px] leading-[22px] px-5 py-2.5",
        lg: "text-[18px] leading-[26px] px-8 py-3",
        icon: "size-10 p-0",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading, disabled, children, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  ),
);
Button.displayName = "Button";
