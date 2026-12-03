import { STROMVERTRAG_STATUS_LABEL, type StromvertragStatus } from "@d4d/shared";
import { Badge } from "@/components/ui/badge";

const TONE = { unterschrieben: "success", wartet_auf_unterschrift: "warning", nicht_erstellt: "muted" } as const;

export function VertragStatusBadge({ status }: { status: StromvertragStatus }) {
  return <Badge tone={TONE[status]}>{STROMVERTRAG_STATUS_LABEL[status]}</Badge>;
}
