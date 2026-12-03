/** One figure in a flat row of figures, separated by dividers instead of boxes. Use inside a <dl>. */
export function Kennzahl({ label, wert }: { label: string; wert: React.ReactNode }) {
  return (
    <div className="py-3 first:pt-0 sm:px-6 sm:py-0 sm:first:pl-0">
      <dt className="text-[13px] leading-[18px] text-ink-muted">{label}</dt>
      <dd className="mt-1 text-[22px] font-medium leading-8 tabular-nums tracking-[-0.01em]">{wert}</dd>
    </div>
  );
}
