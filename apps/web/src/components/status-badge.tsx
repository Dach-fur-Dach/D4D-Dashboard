import { CheckCircle2, CircleDashed, CircleDot, MailCheck, UserX } from "lucide-react";
import { KONTO_STATUS_LABEL, VERTRAGSSTATUS, VERTRAGSSTATUS_LABEL, type BereitschaftSummary, type KontoStatus, type Vertragsstatus } from "@d4d/shared";
import { Badge } from "@/components/ui/badge";

export function StatusBadge({ status }: { status: Vertragsstatus | null }) {
  if (status === null)
    return (
      <Badge tone="muted">
        <CircleDashed className="size-3.5" aria-hidden />
        Nicht gesetzt
      </Badge>
    );
  const idx = VERTRAGSSTATUS.indexOf(status);
  const last = status === "jahresabrechnung";
  return (
    <Badge tone={last ? "success" : "default"}>
      {last ? <CheckCircle2 className="size-3.5" aria-hidden /> : <CircleDot className="size-3.5" aria-hidden />}
      Schritt {idx + 1}: {VERTRAGSSTATUS_LABEL[status]}
    </Badge>
  );
}

export function KontoBadge({ konto }: { konto: KontoStatus }) {
  const Icon = konto === "aktiv" ? CheckCircle2 : konto === "eingeladen" ? MailCheck : UserX;
  return (
    <Badge tone={konto === "aktiv" ? "success" : konto === "eingeladen" ? "secondary" : "muted"}>
      <Icon className="size-3.5" aria-hidden />
      {KONTO_STATUS_LABEL[konto]}
    </Badge>
  );
}

/**
 * Abrechnungsbereitschaft: open blockers only, warnings do not count. `labelled` names the topic for places without a
 * heading of their own, such as a column of mixed status badges.
 */
export function BereitschaftBadge({ bereitschaft, labelled = false }: { bereitschaft: BereitschaftSummary; labelled?: boolean }) {
  return bereitschaft.status === "bereit" ? (
    <Badge tone="success">
      <CheckCircle2 className="size-3.5" aria-hidden />
      {labelled ? "Abrechnungsbereit" : "Bereit"}
    </Badge>
  ) : (
    <Badge tone="muted">
      <CircleDashed className="size-3.5" aria-hidden />
      {labelled ? `Abrechnung: ${bereitschaft.offeneBlocker} offen` : `${bereitschaft.offeneBlocker} offen`}
    </Badge>
  );
}
