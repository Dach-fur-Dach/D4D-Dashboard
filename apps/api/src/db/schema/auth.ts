import { pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Supabase owns this table; drizzle.config.ts filters the auth schema out of migrations. Declared for foreign keys only.
 * The API role cannot read it: the login check and account linking go through the functions in migration 0006.
 */
export const authUsers = pgSchema("auth").table("users", {
  id: uuid("id").primaryKey(),
  email: text("email"),
  emailConfirmedAt: timestamp("email_confirmed_at", { withTimezone: true }),
});
