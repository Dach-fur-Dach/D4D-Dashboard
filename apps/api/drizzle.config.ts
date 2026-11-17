import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  // DRIZZLE_OUT lets db/test.sh run the drift check against a copy.
  out: process.env.DRIZZLE_OUT ?? "./drizzle",
  // The auth schema belongs to Supabase and must never be created or altered by our migrations.
  schemaFilter: ["public"],
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
