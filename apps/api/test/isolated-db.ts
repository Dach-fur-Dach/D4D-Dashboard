import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const apiDir = fileURLToPath(new URL("..", import.meta.url));

/** Supabase stand-ins without the roles: those are cluster-wide and run.sh already created them in the main database. */
async function supabaseStandIns(): Promise<string> {
  const sql = await readFile(new URL("../db/setup.sql", import.meta.url), "utf8");
  return sql
    .split("\n")
    .filter((line) => !line.startsWith("CREATE ROLE"))
    .join("\n");
}

/**
 * A fresh, seeded database of its own in the test container. node --test runs test files in parallel processes,
 * so a file that writes data must not share the database whose counts and audit order api.test.ts asserts.
 */
export async function createIsolatedDatabase(name: string): Promise<{ url: string; drop: () => Promise<void> }> {
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(name)) throw new Error(`Not a safe database name: ${name}`);
  const mainUrl = process.env.DATABASE_URL;
  if (!mainUrl) throw new Error("DATABASE_URL is not set. Run the tests with: npm test -w @d4d/api");
  const url = new URL(mainUrl);
  // Same rule as the seed, checked before anything is created: never touch a hosted database.
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error(`Refusing to create a test database on ${url.hostname}: local test container only`);
  }
  url.pathname = `/${name}`;

  const admin = new pg.Client({ connectionString: mainUrl });
  await admin.connect();
  await admin.query(`create database "${name}"`);
  await admin.end();

  const pool = new pg.Pool({ connectionString: url.toString(), max: 1 });
  await pool.query(await supabaseStandIns());
  await migrate(drizzle(pool), { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
  await pool.end();
  await promisify(execFile)("npx", ["tsx", "src/db/seed.ts"], { cwd: apiDir, env: { ...process.env, DATABASE_URL: url.toString() } });

  return {
    url: url.toString(),
    drop: async () => {
      const client = new pg.Client({ connectionString: mainUrl });
      await client.connect();
      await client.query(`drop database if exists "${name}" with (force)`);
      await client.end();
    },
  };
}
