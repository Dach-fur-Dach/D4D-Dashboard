import { sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { encodeCursor, type Cursor } from "../validation/pagination";

export type Page<T> = { items: T[]; nextCursor: string | null };

/** Exact to the microsecond, so the cursor compares equal to the stored value (a JS Date would cut it to milliseconds). */
export const sortKeyOf = (column: PgColumn) => sql<string>`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** Keyset condition for an ORDER BY timestamp DESC, id DESC query. */
export function olderThan(timestamp: PgColumn, id: PgColumn, cursor: Cursor | undefined): SQL | undefined {
  return cursor ? sql`(${timestamp}, ${id}) < (${cursor.key}::timestamptz, ${cursor.id}::uuid)` : undefined;
}

/** Expects limit + 1 rows: the extra row only tells whether another page exists. */
export function toPage<T extends { id: string; sortKey: string }>(rows: T[], limit: number): Page<Omit<T, "sortKey">> {
  const pageRows = rows.slice(0, limit);
  const last = pageRows.at(-1);
  return {
    items: pageRows.map(({ sortKey: _sortKey, ...item }) => item),
    nextCursor: rows.length > limit && last ? encodeCursor({ key: last.sortKey, id: last.id }) : null,
  };
}
