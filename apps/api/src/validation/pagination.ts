import { z } from "zod";
import { uuid } from "./fields";

/** Position after the last row of a page: the row's sort timestamp (ISO, microseconds, UTC) and its id as tie-breaker. */
export type Cursor = { key: string; id: string };

const cursorTuple = z.tuple([z.string().datetime({ precision: 6 }), uuid]);

/** Opaque to clients: base64url of the JSON tuple [key, id]. */
export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify([cursor.key, cursor.id])).toString("base64url");
}

function decodeCursor(raw: string): Cursor | null {
  try {
    const parsed = cursorTuple.safeParse(JSON.parse(Buffer.from(raw, "base64url").toString("utf8")));
    return parsed.success ? { key: parsed.data[0], id: parsed.data[1] } : null;
  } catch {
    return null;
  }
}

const cursor = z
  .string()
  .max(200)
  .transform((raw, ctx) => decodeCursor(raw) ?? (ctx.addIssue({ code: "custom", message: "Ungültiger Cursor" }), z.NEVER));

export const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: cursor.optional(),
});
export type PageRequest = { limit: number; cursor?: Cursor };

/** Null when the client asked for neither limit nor cursor: the route then answers with its unpaginated array as before. */
export function pageRequestOf(query: Record<string, unknown>): PageRequest | null {
  if (query.limit === undefined && query.cursor === undefined) return null;
  return pageQuery.parse(query);
}
