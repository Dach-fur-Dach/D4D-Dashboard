"use client";

import { useEffect, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Which list rows show their fields. All rows fold again once the section is saved (dirty turns false). */
export function useOpenRows(dirty: boolean) {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!dirty) setIds(new Set());
  }, [dirty]);
  return {
    isOpen: (id: string) => ids.has(id),
    open: (id: string) => setIds((cur) => new Set(cur).add(id)),
  };
}

/** Two-step remove: the first click asks, the second removes. Avoids losing a row to a stray click. */
export function ConfirmRemove({ label, onConfirm, compact }: { label: string; onConfirm: () => void; compact?: boolean }) {
  const [asking, setAsking] = useState(false);
  if (asking) {
    return (
      <span className="flex items-center gap-1.5" role="group" aria-label={`${label}?`}>
        <span className="text-[13px] font-semibold">Wirklich entfernen?</span>
        <Button type="button" variant="quiet" size="sm" className="text-danger" onClick={onConfirm}>
          Ja, entfernen
        </Button>
        <Button type="button" variant="quiet" size="sm" onClick={() => setAsking(false)}>
          Nein
        </Button>
      </span>
    );
  }
  return (
    <Button type="button" variant="quiet" size={compact ? "icon" : "sm"} aria-label={label} title={label} onClick={() => setAsking(true)}>
      <Trash2 className="size-5" aria-hidden />
      {!compact && "Entfernen"}
    </Button>
  );
}

/** Folded view of a list row: one line of what was entered, plus a button to open the fields. */
export function RowSummary({ title, details, onEdit, actions }: { title: string; details: string[]; onEdit: () => void; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold leading-6">{title}</p>
        <p className="truncate text-[14px] leading-5 text-ink-soft">{details.filter(Boolean).join(" · ") || "Noch keine Angaben"}</p>
      </div>
      <Button type="button" variant="glass" size="sm" onClick={onEdit}>
        <Pencil className="size-4" aria-hidden /> Bearbeiten
      </Button>
      {actions}
    </div>
  );
}
