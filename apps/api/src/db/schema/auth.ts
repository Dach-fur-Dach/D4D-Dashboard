import { pgSchema, uuid } from "drizzle-orm/pg-core";

/** Supabase owns this table. It is only declared so foreign keys can point at it; drizzle.config.ts filters the auth schema out of migrations. */
export const authUsers = pgSchema("auth").table("users", {
  id: uuid("id").primaryKey(),
});
