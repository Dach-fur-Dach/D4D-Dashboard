import { Badge } from "@/components/ui/badge";

/** "aktiv" marks the step the user is on; its data is still open, so it reads "offen". */
export type StepState = "offen" | "erledigt" | "aktiv";

export function StepStatePill({ state, className }: { state: StepState; className?: string }) {
  const done = state === "erledigt";
  return (
    <Badge tone={done ? "success" : "warning"} className={className}>
      {done ? "erledigt" : "offen"}
    </Badge>
  );
}
