import { CheckCircle2, CircleDot } from "lucide-react";
import { VERTRAGSSTATUS, VERTRAGSSTATUS_LABEL, type Vertragsstatus } from "@d4d/shared";
import { Badge } from "@/components/ui/badge";

export function StatusBadge({ status }: { status: Vertragsstatus }) {
  const idx = VERTRAGSSTATUS.indexOf(status);
  const last = status === "jahresabrechnung";
  return (
    <Badge tone={last ? "success" : "default"}>
      {last ? <CheckCircle2 className="size-3.5" aria-hidden /> : <CircleDot className="size-3.5" aria-hidden />}
      Schritt {idx + 1}: {VERTRAGSSTATUS_LABEL[status]}
    </Badge>
  );
}
