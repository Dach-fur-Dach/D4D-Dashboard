import { ROLE_LABEL, auditLabel, type AuditEntry } from "@d4d/shared";
import { formatDateTime } from "@/lib/utils";

/** One change log entry: what changed, who changed it, when, and the names of the changed fields. */
export function AuditEntryDetails({ entry }: { entry: AuditEntry }) {
  return (
    <div className="text-[13px] leading-[18px]">
      <p className="font-semibold">{auditLabel(entry)}</p>
      <p className="text-ink-soft">
        {entry.actorEmail} ({ROLE_LABEL[entry.actorRole]}){entry.source === "claude" && " über Claude"} · {formatDateTime(entry.at)}
      </p>
      {entry.changes.length > 0 && (
        <ul className="mt-1 list-disc pl-4" aria-label="Geänderte Felder">
          {entry.changes.map((field) => (
            <li key={field}>{field}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
