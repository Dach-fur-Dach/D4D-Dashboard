import type { AbrechnungStatus } from "@d4d/shared";
import { formatDecimal } from "@/lib/utils";

/** Once the invoices are written, the inputs behind them stay as they are. */
export const gesperrt = (status: AbrechnungStatus) => status === "erstellt" || status === "verschickt";

export const formatEuro = (n: number) => `${formatDecimal(n)} €`;

/** A positive Saldo is money back for the tenant (Gutschrift), a negative one is owed (Nachzahlung). */
export function Saldo({ wert }: { wert: number }) {
  if (wert === 0) return <span className="tabular-nums">{formatEuro(0)}</span>;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
      <span className="whitespace-nowrap">{formatEuro(Math.abs(wert))}</span>
      <span className="text-[13px] text-ink-muted">{wert > 0 ? "Gutschrift" : "Nachzahlung"}</span>
    </span>
  );
}
