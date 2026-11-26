import { CheckCircle2, CircleAlert, CircleDot, MailCheck, UserX } from "lucide-react";
import { KONTO_STATUS_LABEL, VERTRAGSSTATUS, VERTRAGSSTATUS_LABEL, type BereitschaftSummary, type KontoStatus, type Vertragsstatus } from "@d4d/shared";
import { Badge } from "@/components/ui/badge";

export function StatusBadge({ status }: { status: Vertragsstatus | null }) {
  if (status === null) return <Badge tone="danger">Status nicht gesetzt</Badge>;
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

/** Abrechnungsbereitschaft in the admin list: open blockers only, warnings do not count. */
export function BereitschaftBadge({ bereitschaft }: { bereitschaft: BereitschaftSummary }) {
  return bereitschaft.status === "bereit" ? (
    <Badge tone="success">
      <CheckCircle2 className="size-3.5" aria-hidden />
      Bereit
    </Badge>
  ) : (
    <Badge tone="danger">
      <CircleAlert className="size-3.5" aria-hidden />
      {bereitschaft.offeneBlocker} offen
    </Badge>
  );
}
