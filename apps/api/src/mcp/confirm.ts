import { createHash, randomBytes } from "node:crypto";

/** How long a preview stays confirmable. Long enough to read it and say yes, short enough that the data has not moved on. */
export const CONFIRM_TTL_MS = 5 * 60 * 1000;
const MAX_PENDING = 1000;
/** One admin flooding previews cannot push out another admin's tokens. */
const MAX_PENDING_PER_OWNER = 50;

// The key is stored as a hash: arguments can be up to 100 kB, the hash is 43 characters.
type Pending = { owner: string; keyHash: string; expires: number };

const hashOf = (key: string) => createHash("sha256").update(key).digest("base64url");

/**
 * Confirmation tokens for MCP write tools: a preview issues one, the confirming call redeems it once. A token is bound
 * to the admin, the tool and its exact arguments, so a confirmed preview cannot be swapped for a different change.
 * shortcut: kept in this process's memory, so it holds with one API instance (as the rate limit does, docs/SCALING.md);
 * move it to Redis or Postgres when a second instance runs.
 */
export function createConfirmations(now: () => number = Date.now) {
  const pending = new Map<string, Pending>();

  function prune(owner: string) {
    const t = now();
    for (const [token, entry] of pending) if (entry.expires <= t) pending.delete(token);
    // Map keeps insertion order, so the first entries are the oldest.
    const own = [...pending].filter(([, entry]) => entry.owner === owner);
    for (const [token] of own.slice(0, Math.max(0, own.length - MAX_PENDING_PER_OWNER + 1))) pending.delete(token);
    while (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value as string);
  }

  return {
    /** owner: the admin's user id. key: everything the token is bound to, owner included. */
    issue(owner: string, key: string): { token: string; expiresAt: string } {
      prune(owner);
      const token = randomBytes(24).toString("base64url");
      const expires = now() + CONFIRM_TTL_MS;
      pending.set(token, { owner, keyHash: hashOf(key), expires });
      return { token, expiresAt: new Date(expires).toISOString() };
    },
    /** True once per token, and only for the same key before it expires. A wrong key does not use the token up. */
    redeem(token: string, key: string): boolean {
      const entry = pending.get(token);
      if (!entry || entry.keyHash !== hashOf(key)) return false;
      pending.delete(token);
      return entry.expires > now();
    },
  };
}

export type Confirmations = ReturnType<typeof createConfirmations>;

/** JSON with sorted object keys, so the same arguments always give the same key whatever order a client sends them in. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
