import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/* Pills for CTAs per the D4D system. Text on brand colours is always ink, never white; only `dark` uses white text on ink. */
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap rounded-[999px] cursor-pointer select-none transition-[filter,background-color,box-shadow] disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink",
  {
    variants: {
      variant: {
        primary: "bg-brand text-on-brand hover:brightness-95",
        dark: "bg-ink text-white hover:bg-[#1b2b3b]",
        secondary: "bg-brand-secondary text-on-secondary hover:brightness-95",
        ghost: "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-surface-grau",
        glass: "glass-field text-ink hover:bg-surface-grau",
        quiet: "bg-transparent text-ink hover:bg-surface-grau",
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
