import { pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Supabase owns this table; drizzle.config.ts filters the auth schema out of migrations. Declared for foreign keys and for
 * account linking, which reads the confirmed email from here because user_metadata in a token is writable by the user.
 * `encryptedPassword` is the bcrypt hash: only ever read as "is a password set", never selected as a value.
 */
export const authUsers = pgSchema("auth").table("users", {
  id: uuid("id").primaryKey(),
  email: text("email"),
  emailConfirmedAt: timestamp("email_confirmed_at", { withTimezone: true }),
  encryptedPassword: text("encrypted_password"),
});
