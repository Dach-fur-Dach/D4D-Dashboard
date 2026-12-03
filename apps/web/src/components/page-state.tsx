import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[30px] font-medium leading-[38px] tracking-[-0.02em] xl:text-[34px] xl:leading-[42px]">{title}</h1>
        {subtitle && <p className="mt-1 text-[16px] leading-6 text-ink-muted">{subtitle}</p>}
      </div>
      {actions}
    </header>
  );
}

export function LoadingBlocks({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-4" role="status" aria-label="Wird geladen">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="glass-inner h-40 animate-pulse rounded-lg" />
      ))}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="glass-inner flex flex-col items-center gap-3 rounded-lg px-6 py-12 text-center">
      <AlertCircle className="size-8 text-danger" aria-hidden />
      <p className="max-w-md text-[16px] leading-6">{message}</p>
      {onRetry && (
        <Button variant="glass" onClick={onRetry}>
          Erneut versuchen
        </Button>
      )}
    </div>
  );
}
