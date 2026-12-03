import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface StepNavProps {
  onBack?: () => void;
  onNext?: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
  current: number;
  total: number;
}

/** "Zurück / Schritt N von M / Weiter" under a step. A missing handler hides its button but keeps the layout. */
export function StepNav({ onBack, onNext, nextLabel = "Weiter", nextDisabled, current, total }: StepNavProps) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-2">
      <div>
        {onBack && (
          <Button variant="ghost" onClick={onBack}>
            <ChevronLeft className="size-4" aria-hidden />
            Zurück
          </Button>
        )}
      </div>
      <p className="text-center text-[14px] leading-5 text-ink-muted tabular-nums">
        Schritt {current} von {total}
      </p>
      <div className="flex justify-end">
        {onNext && (
          <Button variant="dark" onClick={onNext} disabled={nextDisabled}>
            {nextLabel}
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        )}
      </div>
    </div>
  );
}
