"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ROLE_LABEL, ROLES, type AuditEntry, type Role } from "@d4d/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { AuditEntryDetails } from "@/components/audit-entry";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";
import { Button } from "@/components/ui/button";

type RoleFilter = Role | "alle";

/** Every change and sign-in across the portal, newest first, loaded one page at a time. */
export function ProtokollView() {
  const [role, setRole] = useState<RoleFilter>("alle");
  const [entries, setEntries] = useState<AuditEntry[]>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(false);
  // A page that arrives after the filter changed belongs to the old filter and is dropped.
  const request = useRef(0);

  async function load(from: string | null, keep: AuditEntry[]) {
    const current = ++request.current;
    setLoading(true);
    setError(undefined);
    try {
      const page = await api.admin.audit({ actorRole: role === "alle" ? undefined : role, cursor: from ?? undefined });
      if (current !== request.current) return;
      setEntries([...keep, ...page.items]);
      setCursor(page.nextCursor);
    } catch (e) {
      if (current === request.current) setError(e instanceof Error ? e : new Error("Das Protokoll konnte nicht geladen werden."));
    } finally {
      if (current === request.current) setLoading(false);
    }
  }

  useEffect(() => {
    setEntries(undefined);
    setCursor(null);
    void load(null, []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  return (
    <>
      <PageHeader title="Protokoll" subtitle="Alle Änderungen und Anmeldungen im Portal, die neuesten zuerst." />
      <div className="space-y-4">
        <div role="group" aria-label="Nach Rolle filtern" className="glass-inner flex flex-wrap gap-2 rounded-lg p-4">
          {(["alle", ...ROLES] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              aria-pressed={role === r}
              className={cn(
                "rounded-[999px] px-3.5 py-1.5 text-[13px] font-semibold transition-colors",
                role === r ? "bg-brand text-on-brand shadow-soft" : "bg-white/60 text-ink hover:bg-white/90 shadow-[inset_0_0_0_1px_rgba(86,96,105,0.35)]",
              )}
            >
              {r === "alle" ? "Alle" : ROLE_LABEL[r]}
            </button>
          ))}
        </div>

        {!entries && loading && <LoadingBlocks rows={2} />}
        {error && <ErrorState message={error.message} onRetry={() => load(cursor, entries ?? [])} />}
        {entries && (
          <div className="glass-inner rounded-lg p-4">
            {entries.length === 0 ? (
              <p className="py-8 text-center text-[15px] text-ink-soft">Keine Einträge für diese Auswahl.</p>
            ) : (
              <ul className="divide-y divide-white/70">
                {entries.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                    <AuditEntryDetails entry={entry} />
                    {entry.projektId && (
                      <Link href={`/admin/projekte/${entry.projektId}`} className="text-[13px] font-semibold text-ink-soft hover:text-ink">
                        Projekt öffnen
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {cursor && (
              <div className="mt-4 flex justify-center">
                <Button variant="glass" size="sm" loading={loading} onClick={() => load(cursor, entries)}>
                  Weitere laden
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
