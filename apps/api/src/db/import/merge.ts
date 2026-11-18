import type { Issue } from "./cells";
import type { Draft } from "./drafts";

/** One sheet row folded into another. Both rows count as repeated and are marked in the sheet. */
export interface MergeEntry {
  table: string;
  keptTab: string;
  keptRow: number;
  mergedTab: string;
  mergedRow: number;
  reason: string;
}

export const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** "Musterstr. 1" and "Musterstraße 1" are the same street. */
export const normStreet = (v: string | null | undefined) => norm(v).replace(/stra(ss|ß)e|str\./g, "str").replace(/[^a-z0-9äöüß]/g, "");

/** A value of the merged row that differs from the kept row's value and is therefore not imported. */
export interface Conflict {
  column: string;
  value: unknown;
}

/** Main tabs win (decided with the human 2026-11-18): the other row only fills fields the kept row leaves empty. */
export function fillNulls<V extends object>(target: V, source: V): Conflict[] {
  const conflicts: Conflict[] = [];
  for (const key of Object.keys(source) as (keyof V)[]) {
    if (target[key] == null && source[key] != null) target[key] = source[key];
    else if (source[key] != null && source[key] !== target[key]) conflicts.push({ column: String(key), value: source[key] });
  }
  return conflicts;
}

const snakeCase = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`).replace(/([a-z])(\d)/g, "$1_$2");

const primaryFirst = <D extends Draft<unknown>>(a: D, b: D) =>
  a.source === b.source ? a.rowNumber - b.rowNumber : a.source === "main" ? -1 : 1;

/** Follows the merge chain to the ref that survives. */
export function resolve(canon: Map<string, string>, ref: string): string {
  let current = ref;
  while (canon.has(current)) current = canon.get(current)!;
  return current;
}

interface MergeOptions<D> {
  table: string;
  reason: string;
  log: MergeEntry[];
  issues: Issue[];
  canon: Map<string, string>;
  /** Folds `other` into `kept` and returns the values of `other` that lost. Defaults to filling empty values. */
  absorb?: (kept: D, other: D) => Conflict[];
}

function fold<D extends Draft<object>>(kept: D, other: D, opts: MergeOptions<D>) {
  const conflicts = (opts.absorb ?? ((k, o) => fillNulls(k.values, o.values)))(kept, other);
  for (const c of conflicts) {
    opts.issues.push({
      tab: other.tab, rowNumber: other.rowNumber, column: snakeCase(c.column), value: String(c.value),
      reason: `differs from ${kept.tab} row ${kept.rowNumber}, whose value was kept`,
    });
  }
  opts.canon.set(other.ref, kept.ref);
  opts.log.push({ table: opts.table, keptTab: kept.tab, keptRow: kept.rowNumber, mergedTab: other.tab, mergedRow: other.rowNumber, reason: opts.reason });
}

/** Merges drafts that share a key. A null key never matches. Returns the surviving drafts. */
export function mergeByKey<D extends Draft<object>>(drafts: D[], keyOf: (d: D) => string | null, opts: MergeOptions<D>): D[] {
  const groups = new Map<string, D[]>();
  for (const d of drafts) {
    const key = keyOf(d);
    if (key === null) continue;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const dropped = new Set<D>();
  for (const group of groups.values()) {
    const [kept, ...others] = [...group].sort(primaryFirst);
    for (const other of others) {
      fold(kept, other, opts);
      dropped.add(other);
    }
  }
  return drafts.filter((d) => !dropped.has(d));
}

/** Merges explicit pairs (kept ref, merged ref). Pairs whose rows were already merged are skipped. */
export function mergePairs<D extends Draft<object>>(drafts: D[], pairs: [string, string][], opts: MergeOptions<D>): D[] {
  const byRef = new Map(drafts.map((d) => [d.ref, d]));
  const dropped = new Set<D>();
  for (const [keepRef, dropRef] of pairs) {
    const kept = byRef.get(resolve(opts.canon, keepRef));
    const other = byRef.get(resolve(opts.canon, dropRef));
    if (!kept || !other || kept === other || dropped.has(other)) continue;
    fold(kept, other, opts);
    dropped.add(other);
  }
  return drafts.filter((d) => !dropped.has(d));
}
