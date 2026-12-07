"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/*
 * Flat tables: rows separated by dividers, no cell borders, no outer box.
 * From md up a normal table. Below md every row stacks into a block and each
 * cell shows its `label` in front of the value.
 */

type Align = "left" | "right";

export function Table({ children, className, caption }: { children: React.ReactNode; className?: string; caption?: string }) {
  return (
    <div className="@container max-w-full overflow-x-auto">
      <table className={cn("block w-full border-collapse text-left text-[15px] leading-[22px] md:table", className)}>
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}

export function THead({ children }: { children: React.ReactNode }) {
  return (
    <thead className="hidden md:table-header-group">
      <tr className="border-b border-line">{children}</tr>
    </thead>
  );
}

export function TH({ children, align = "left", className }: { children?: React.ReactNode; align?: Align; className?: string }) {
  return (
    <th scope="col" className={cn("px-4 pb-3 text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted first:pl-0 last:pr-0", align === "right" && "text-right", className)}>
      {children}
    </th>
  );
}

export function TBody({ children }: { children: React.ReactNode }) {
  return <tbody className="block md:table-row-group">{children}</tbody>;
}

export function TRow({ children, className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr className={cn("block border-b border-line py-3 md:table-row md:py-0", className)} {...props}>
      {children}
    </tr>
  );
}

export function TCell({ children, label, align = "left", className }: { children?: React.ReactNode; label?: string; align?: Align; className?: string }) {
  return (
    <td className={cn("flex items-baseline justify-between gap-4 py-1 md:table-cell md:px-4 md:py-4 md:align-middle md:first:pl-0 md:last:pr-0", align === "right" && "md:text-right", className)}>
      {label && <span className="shrink-0 text-[13px] text-ink-muted md:hidden">{label}</span>}
      {/* display: contents keeps the box out of the layout, but children still inherit text-align from it. */}
      <span className="min-w-0 text-right md:contents md:[text-align:inherit]">{children}</span>
    </td>
  );
}

interface ExpandableRowProps {
  /** The visible cells of the row (TCell elements). */
  summary: React.ReactNode;
  /** Shown below the row while it is open. */
  children: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Accessible name of the toggle, for example "Details zu Whg 1". */
  toggleLabel?: string;
  /** Number of columns including the toggle column, so the detail row spans the table. */
  colSpan?: number;
}

/** A row with a chevron toggle in its last cell that opens a detail row underneath. */
export function ExpandableRow({ summary, children, open, onOpenChange, toggleLabel = "Details", colSpan = 100 }: ExpandableRowProps) {
  const detailId = React.useId();
  return (
    <>
      <TRow className={cn(open && "border-b-0")}>
        {summary}
        <td className="flex justify-end pt-2 md:table-cell md:w-12 md:py-4 md:pl-2 md:pr-0 md:align-middle">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={detailId}
            aria-label={toggleLabel}
            onClick={() => onOpenChange(!open)}
            className="flex size-9 items-center justify-center rounded-full text-ink-soft hover:bg-surface-grau hover:text-ink"
          >
            <ChevronDown className={cn("size-5 transition-transform", open && "rotate-180")} aria-hidden />
          </button>
        </td>
      </TRow>
      <tr id={detailId} hidden={!open} className="block border-b border-line md:table-row">
        <td colSpan={colSpan} className="block pb-5 md:table-cell md:px-0">
          {open && <div className="rounded-md bg-surface-grau p-4 md:p-5">{children}</div>}
        </td>
      </tr>
    </>
  );
}
