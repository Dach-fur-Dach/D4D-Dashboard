import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import { and, eq } from "drizzle-orm";
import type { Express } from "express";
import type pg from "pg";
import { createApp } from "../src/app";
import { createTokenVerifier, signLocalToken } from "../src/auth/token";
import { loadConfig, type Config } from "../src/config";
import { createDb, type Db } from "../src/db/client";
import { DEMO_PERSONAS } from "../src/db/demo-personas";
import { belegung, kunde, projekt, stromvertrag, wohnung, zaehler, zaehlerstand } from "../src/db/schema";
import { createIsolatedDatabase } from "./isolated-db";

/*
 * Every registered API route, called by every principal. Kunde A owns the ids in each request; kunde B is another
 * landlord and must get the same 404 as for an id that does not exist. The guard at the end fails when a route is
 * registered on the app but missing from ROUTES, so a new route cannot skip the matrix.
 */

const PRINCIPALS = ["anonym", "kundeA", "kundeB", "adminAal1", "adminAal2"] as const;
type PrincipalName = (typeof PRINCIPALS)[number];

/** An HTTP status, or a 403 whose error code says the admin session lacks MFA. */
type Outcome = number | "mfa_required";
type Expected = Record<PrincipalName, Outcome>;
type Call = { path: string; body?: unknown };
type RouteCase = { route: string; expected: Expected; call: () => Promise<Call> };

const everyone = (status: number): Expected => ({ anonym: status, kundeA: status, kundeB: status, adminAal1: status, adminAal2: status });
const ownKunde = (ok: number): Expected => ({ anonym: 401, kundeA: ok, kundeB: ok, adminAal1: 403, adminAal2: 403 });
const projektScoped = (ok: number): Expected => ({ anonym: 401, kundeA: ok, kundeB: 404, adminAal1: "mfa_required", adminAal2: ok });
const adminOnly = (ok: number): Expected => ({ anonym: 401, kundeA: 403, kundeB: 403, adminAal1: "mfa_required", adminAal2: ok });

let config: Config;
let db: Db;
let pool: pg.Pool;
let server: Server;
let base: string;
let dropDatabase: () => Promise<void>;
const tokens: Partial<Record<PrincipalName, string>> = {};
const ids = { kundeA: "", kundeB: "", projektA: "", projektB: "" };

/** Every /api route also answers under /api/v1 (the same router). The matrix runs on both, so neither mount can lose a guard. */
const PREFIXES = ["/api", "/api/v1"] as const;
const underPrefix = (path: string, prefix: string) => (path.startsWith("/api/") ? `${prefix}${path.slice("/api".length)}` : path);
/** "METHOD /api/x" as registered under each prefix; routes outside /api (health) once. */
const withAllPrefixes = (routes: string[]) =>
  routes.flatMap((r) => {
    const [method, path] = r.split(" ");
    return path.startsWith("/api/") ? PREFIXES.map((prefix) => `${method} ${underPrefix(path, prefix)}`) : [r];
  });

let counter = 0;
const unique = (prefix: string) => `${prefix} ${++counter}`;

async function newProjekt(): Promise<string> {
  const [row] = await db.insert(projekt).values({ kundeId: ids.kundeA, projektname: unique("Matrix Projekt") }).returning({ id: projekt.id });
  return row.id;
}

async function newWohnung(projektId = ids.projektA): Promise<string> {
  const [row] = await db.insert(wohnung).values({ projektId, bezeichnung: unique("Matrix WE") }).returning({ id: wohnung.id });
  return row.id;
}

async function newZaehler(projektId = ids.projektA): Promise<string> {
  const [row] = await db.insert(zaehler).values({ projektId, bezeichnung: unique("Matrix Zähler"), art: "allgemeinstrom" }).returning({ id: zaehler.id });
  return row.id;
}

async function newZaehlerstand(): Promise<string> {
  const [row] = await db.insert(zaehlerstand).values({ zaehlerId: await newZaehler(), datum: "2026-12-31", stand: 100 }).returning({ id: zaehlerstand.id });
  return row.id;
}

/** A tenant (Belegung) with a contract on a fresh Zähler of Projekt A, both ending on `bis`. */
async function newMieter(bis: string | null = null): Promise<{ zaehlerId: string; belegungId: string; vertragId: string }> {
  const zaehlerId = await newZaehler();
  const [tenancy] = await db
    .insert(belegung)
    .values({ zaehlerId, vorname: "Mia", nachname: "Matrix", von: "2025-01-01", bis })
    .returning({ id: belegung.id });
  const [row] = await db
    .insert(stromvertrag)
    .values({ zaehlerId, belegungId: tenancy.id, status: "unterschrieben", von: "2025-01-01", bis })
    .returning({ id: stromvertrag.id });
  return { zaehlerId, belegungId: tenancy.id, vertragId: row.id };
}

const newStromvertrag = async (bis: string | null = null) => (await newMieter(bis)).vertragId;

const neuerMieter = { vorname: "Noah", nachname: "Matrix", email: "", rechnungsadresse: "", von: "2026-03-01" };

const A = (suffix = "") => `/api/projekte/${ids.projektA}${suffix}`;

const ROUTES: RouteCase[] = [
  { route: "GET /health", expected: everyone(200), call: async () => ({ path: "/health" }) },

  /* ---------- the login page, before a session exists ---------- */
  {
    route: "POST /api/anmeldung/status",
    expected: everyone(200),
    call: async () => ({ path: "/api/anmeldung/status", body: { email: "jonas.schmidt@example.test" } }),
  },
  {
    route: "POST /api/anmeldung/code",
    // The matrix config has no Supabase service role key. A fresh email per call keeps the per-email limit out of it.
    expected: everyone(503),
    call: async () => ({ path: "/api/anmeldung/code", body: { email: `matrix-${randomUUID().slice(0, 8)}@example.test` } }),
  },

  /* ---------- the signed-in user ---------- */
  {
    route: "POST /api/konto/verknuepfen",
    // Every login here already has a profile, so linking refuses before it looks for a Kunde.
    expected: { anonym: 401, kundeA: 409, kundeB: 409, adminAal1: 409, adminAal2: 409 },
    call: async () => ({ path: "/api/konto/verknuepfen" }),
  },
  {
    route: "POST /api/konto/anmeldung",
    expected: { anonym: 401, kundeA: 204, kundeB: 204, adminAal1: "mfa_required", adminAal2: 204 },
    call: async () => ({ path: "/api/konto/anmeldung" }),
  },
  {
    route: "POST /api/konto/passwort",
    // The matrix config has no Supabase service role key, so every allowed caller gets the not-configured answer.
    expected: { anonym: 401, kundeA: 503, kundeB: 503, adminAal1: "mfa_required", adminAal2: 503 },
    call: async () => ({ path: "/api/konto/passwort", body: { aktuellesPasswort: "altes-passwort-1", neuesPasswort: "neues-passwort-2" } }),
  },
  {
    route: "GET /api/me",
    expected: { anonym: 401, kundeA: 200, kundeB: 200, adminAal1: "mfa_required", adminAal2: 200 },
    call: async () => ({ path: "/api/me" }),
  },
  { route: "GET /api/kunde", expected: ownKunde(200), call: async () => ({ path: "/api/kunde" }) },
  { route: "PATCH /api/kunde", expected: ownKunde(200), call: async () => ({ path: "/api/kunde", body: { telefon: "+49 30 0000099" } }) },
  { route: "GET /api/projekte", expected: ownKunde(200), call: async () => ({ path: "/api/projekte" }) },

  /* ---------- one building, owned by kunde A ---------- */
  { route: "GET /api/projekte/:projektId", expected: projektScoped(200), call: async () => ({ path: A() }) },
  {
    route: "PATCH /api/projekte/:projektId",
    expected: projektScoped(200),
    call: async () => ({ path: A(), body: { kundeNotiz: unique("Matrix Notiz") } }),
  },
  { route: "GET /api/projekte/:projektId/wohnungen", expected: projektScoped(200), call: async () => ({ path: A("/wohnungen") }) },
  {
    route: "POST /api/projekte/:projektId/wohnungen",
    expected: projektScoped(201),
    call: async () => ({ path: A("/wohnungen"), body: { bezeichnung: unique("Matrix neu") } }),
  },
  {
    route: "PATCH /api/projekte/:projektId/wohnungen/:wohnungId",
    expected: projektScoped(200),
    call: async () => ({ path: A(`/wohnungen/${await newWohnung()}`), body: { bezeichnung: unique("Matrix umbenannt") } }),
  },
  {
    route: "DELETE /api/projekte/:projektId/wohnungen/:wohnungId",
    expected: projektScoped(204),
    call: async () => ({ path: A(`/wohnungen/${await newWohnung()}`) }),
  },
  { route: "GET /api/projekte/:projektId/zaehler", expected: projektScoped(200), call: async () => ({ path: A("/zaehler") }) },
  {
    route: "POST /api/projekte/:projektId/zaehler",
    expected: projektScoped(201),
    call: async () => ({ path: A("/zaehler"), body: { bezeichnung: "Allgemeinstrom" } }),
  },
  {
    route: "PATCH /api/projekte/:projektId/zaehler/:zaehlerId",
    expected: projektScoped(200),
    call: async () => ({ path: A(`/zaehler/${await newZaehler()}`), body: { lageZaehlerschrank: "Keller" } }),
  },
  {
    route: "DELETE /api/projekte/:projektId/zaehler/:zaehlerId",
    expected: projektScoped(204),
    call: async () => ({ path: A(`/zaehler/${await newZaehler()}`) }),
  },
  { route: "GET /api/projekte/:projektId/stromvertraege", expected: projektScoped(200), call: async () => ({ path: A("/stromvertraege") }) },
  {
    route: "POST /api/projekte/:projektId/stromvertraege",
    expected: projektScoped(201),
    call: async () => ({
      path: A("/stromvertraege"),
      body: { zaehlerId: await newZaehler(), von: "2026-12-01" },
    }),
  },
  {
    route: "PATCH /api/projekte/:projektId/stromvertraege/:vertragId",
    expected: projektScoped(200),
    call: async () => ({ path: A(`/stromvertraege/${await newStromvertrag()}`), body: { monatlicherAbschlag: 55 } }),
  },
  {
    route: "DELETE /api/projekte/:projektId/stromvertraege/:vertragId",
    // The matrix contract is signed: kunde A owns it but may delete only unsigned ones.
    expected: { anonym: 401, kundeA: 409, kundeB: 404, adminAal1: "mfa_required", adminAal2: 204 },
    call: async () => ({ path: A(`/stromvertraege/${await newStromvertrag()}`) }),
  },
  {
    route: "POST /api/projekte/:projektId/stromvertraege/:vertragId/anonymisieren",
    // The role check runs before the ownership check, so kunde B gets the same 403 as kunde A: nothing to probe.
    expected: adminOnly(200),
    call: async () => ({ path: A(`/stromvertraege/${await newStromvertrag("2026-01-31")}/anonymisieren`) }),
  },
  { route: "GET /api/projekte/:projektId/abrechnungen", expected: projektScoped(200), call: async () => ({ path: A("/abrechnungen") }) },
  { route: "GET /api/projekte/:projektId/belegungen", expected: projektScoped(200), call: async () => ({ path: A("/belegungen") }) },
  {
    route: "POST /api/projekte/:projektId/zaehler/:zaehlerId/belegungen",
    expected: projektScoped(201),
    call: async () => ({ path: A(`/zaehler/${await newZaehler()}/belegungen`), body: neuerMieter }),
  },
  {
    route: "PATCH /api/projekte/:projektId/belegungen/:belegungId",
    expected: projektScoped(200),
    call: async () => ({ path: A(`/belegungen/${(await newMieter()).belegungId}`), body: { rechnungsadresse: "Matrixweg 1, 10115 Berlin" } }),
  },
  {
    route: "POST /api/projekte/:projektId/belegungen/:belegungId/beenden",
    expected: projektScoped(200),
    call: async () => ({ path: A(`/belegungen/${(await newMieter()).belegungId}/beenden`), body: { bis: "2026-02-28" } }),
  },
  {
    route: "POST /api/projekte/:projektId/zaehler/:zaehlerId/mieterwechsel",
    expected: projektScoped(201),
    call: async () => ({ path: A(`/zaehler/${(await newMieter()).zaehlerId}/mieterwechsel`), body: { bis: "2026-02-28", neu: neuerMieter } }),
  },
  { route: "POST /api/projekte/:projektId/konditionen/uebernehmen", expected: projektScoped(200), call: async () => ({ path: A("/konditionen/uebernehmen"), body: {} }) },
  { route: "POST /api/projekte/:projektId/installation/melden", expected: projektScoped(200), call: async () => ({ path: A("/installation/melden") }) },

  /* ---------- D4D staff ---------- */
  { route: "GET /api/admin/kunden", expected: adminOnly(200), call: async () => ({ path: "/api/admin/kunden" }) },
  {
    route: "POST /api/admin/kunden",
    expected: adminOnly(201),
    call: async () => ({
      path: "/api/admin/kunden",
      body: { vorname: "Max", nachname: "Matrix", email: `matrix-${randomUUID().slice(0, 8)}@example.test` },
    }),
  },
  { route: "GET /api/admin/kunden/:kundeId", expected: adminOnly(200), call: async () => ({ path: `/api/admin/kunden/${ids.kundeA}` }) },
  {
    route: "PATCH /api/admin/kunden/:kundeId",
    expected: adminOnly(200),
    call: async () => ({ path: `/api/admin/kunden/${ids.kundeA}`, body: { telefon: "+49 30 0000098" } }),
  },
  {
    route: "POST /api/admin/kunden/:kundeId/einladen",
    // The matrix config has no Supabase service role key, so even the admin gets the not-configured answer.
    expected: adminOnly(503),
    call: async () => ({ path: `/api/admin/kunden/${ids.kundeA}/einladen` }),
  },
  {
    route: "POST /api/admin/kunden/:kundeId/projekte",
    expected: adminOnly(201),
    call: async () => ({ path: `/api/admin/kunden/${ids.kundeA}/projekte`, body: { projektname: unique("Matrix Projekt") } }),
  },
  { route: "GET /api/admin/projekte", expected: adminOnly(200), call: async () => ({ path: "/api/admin/projekte" }) },
  {
    route: "POST /api/admin/projekte",
    expected: adminOnly(201),
    call: async () => ({
      path: "/api/admin/projekte",
      body: { kunde: { vorname: "Matrix", nachname: "Kunde", email: `${unique("matrix").replace(/\W/g, "")}@example.test` }, projekt: { projektname: unique("Matrix Projekt") } },
    }),
  },
  {
    route: "DELETE /api/admin/projekte/:projektId",
    expected: adminOnly(204),
    call: async () => ({ path: `/api/admin/projekte/${await newProjekt()}` }),
  },
  { route: "GET /api/admin/uebersicht", expected: adminOnly(200), call: async () => ({ path: "/api/admin/uebersicht" }) },
  {
    route: "GET /api/admin/projekte/:projektId/abrechnungsbereitschaft",
    expected: adminOnly(200),
    call: async () => ({ path: `/api/admin/projekte/${ids.projektA}/abrechnungsbereitschaft` }),
  },
  { route: "GET /api/admin/abrechnung", expected: adminOnly(200), call: async () => ({ path: "/api/admin/abrechnung?jahr=2026" }) },
  {
    route: "GET /api/admin/projekte/:projektId/abrechnung/:jahr",
    expected: adminOnly(200),
    call: async () => ({ path: `/api/admin/projekte/${ids.projektA}/abrechnung/2026` }),
  },
  {
    route: "PATCH /api/admin/projekte/:projektId/abrechnung/:jahr",
    expected: adminOnly(200),
    call: async () => ({ path: `/api/admin/projekte/${ids.projektA}/abrechnung/2026`, body: { notiz: unique("Matrix Notiz") } }),
  },
  {
    route: "PUT /api/admin/projekte/:projektId/abrechnung/:jahr/zaehler/:zaehlerId",
    expected: adminOnly(200),
    call: async () => ({
      path: `/api/admin/projekte/${ids.projektA}/abrechnung/2026/zaehler/${await newZaehler()}`,
      body: { autarkieProzent: 40, abschlaegeAnzahl: null },
    }),
  },
  {
    route: "POST /api/admin/projekte/:projektId/abrechnung/:jahr/erstellen",
    // Projekt A has no contract in 2026, so even the admin is refused; the refusal must not leave the year's row behind.
    expected: adminOnly(409),
    call: async () => ({ path: `/api/admin/projekte/${ids.projektA}/abrechnung/2026/erstellen` }),
  },
  {
    route: "POST /api/admin/projekte/:projektId/zaehlerstaende",
    expected: adminOnly(201),
    call: async () => ({ path: `/api/admin/projekte/${ids.projektA}/zaehlerstaende`, body: { zaehlerId: await newZaehler(), datum: "2026-01-01", stand: 12.5 } }),
  },
  {
    route: "POST /api/admin/projekte/:projektId/zaehlerstaende/import",
    expected: adminOnly(200),
    call: async () => ({ path: `/api/admin/projekte/${ids.projektA}/zaehlerstaende/import`, body: { zeilen: [{ zaehlernummer: "UNBEKANNT", datum: "2026-01-01", stand: 1 }] } }),
  },
  {
    route: "DELETE /api/admin/projekte/:projektId/zaehlerstaende/:standId",
    expected: adminOnly(204),
    call: async () => ({ path: `/api/admin/projekte/${ids.projektA}/zaehlerstaende/${await newZaehlerstand()}` }),
  },
  {
    route: "GET /api/admin/projekte/:projektId/audit",
    expected: adminOnly(200),
    call: async () => ({ path: `/api/admin/projekte/${ids.projektA}/audit` }),
  },
  { route: "GET /api/admin/audit", expected: adminOnly(200), call: async () => ({ path: "/api/admin/audit" }) },

  /* ---------- demo logins (mounted only when DEMO_LOGINS=true, which production refuses) ---------- */
  { route: "GET /api/demo/personas", expected: everyone(200), call: async () => ({ path: "/api/demo/personas" }) },
  { route: "GET /api/openapi.json", expected: everyone(200), call: async () => ({ path: "/api/openapi.json" }) },
  { route: "GET /api/docs", expected: everyone(200), call: async () => ({ path: "/api/docs" }) },
  { route: "POST /api/demo/login", expected: everyone(200), call: async () => ({ path: "/api/demo/login", body: { persona: "berger" } }) },
];

async function send(method: string, path: string, auth?: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...(auth ? { authorization: `Bearer ${auth}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const isJson = res.headers.get("content-type")?.includes("application/json");
  return { status: res.status, body: text && isJson ? JSON.parse(text) : null };
}

/** Every base table of the public schema plus auth.users, read in before(), so a new table is covered without an edit. */
let snapshotTables: string[] = [];

async function listSnapshotTables(): Promise<string[]> {
  const { rows } = await pool.query<{ name: string }>(
    "select quote_ident(table_name) as name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'",
  );
  return ["auth.users", ...rows.map((r) => r.name)];
}

/** One digest over every row the API can write, to prove that a refused request changed nothing. */
async function snapshot(): Promise<string> {
  const digests = snapshotTables.map((t) => `(select coalesce(md5(string_agg(r::text, '|' order by r::text)), '') from ${t} r)`);
  const { rows } = await pool.query<{ digest: string }>(`select ${digests.join(" || ',' || ")} as digest`);
  return rows[0].digest;
}

async function assertOutcome(res: { status: number; body: { error?: string } | null }, expected: Outcome) {
  if (expected === "mfa_required") {
    assert.deepEqual([res.status, res.body?.error], [403, "mfa_required"]);
    return;
  }
  assert.equal(res.status, expected, `body: ${JSON.stringify(res.body)}`);
  if (expected === 404) assert.equal(res.body?.error, "not_found");
  if (expected === 403) assert.equal(res.body?.error, "forbidden");
}

before(async () => {
  const isolated = await createIsolatedDatabase(`authz_matrix_${process.pid}`);
  dropDatabase = isolated.drop;
  config = loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: isolated.url,
    SUPABASE_JWT_SECRET: "test-secret-test-secret-test-secret-1234",
    DEMO_LOGINS: "true",
    // Every strict route runs for five personas under two prefixes from one IP; rate limits have their own test.
    RATE_LIMIT_STRICT_MAX: "1000",
  });
  ({ db, pool } = createDb(config.DATABASE_URL));
  const app = createApp(config, db, createTokenVerifier(config));
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  // Real Supabase logins have a confirmed email, so account linking reaches its own checks instead of stopping there.
  await pool.query("update auth.users set email_confirmed_at = now()");
  snapshotTables = await listSnapshotTables();

  const { admin, mueller, berger } = DEMO_PERSONAS;
  const sign = (userId: string, email: string, aal2: boolean) => signLocalToken(config, { userId, email, aal2 });
  tokens.kundeA = await sign(mueller.userId, mueller.email, false);
  tokens.kundeB = await sign(berger.userId, berger.email, false);
  tokens.adminAal1 = await sign(admin.userId, admin.email, false);
  tokens.adminAal2 = await sign(admin.userId, admin.email, true);

  const [a] = await db
    .select({ kundeId: kunde.id, projektId: projekt.id })
    .from(kunde)
    .innerJoin(projekt, eq(projekt.kundeId, kunde.id))
    .where(eq(kunde.userId, mueller.userId));
  const [b] = await db
    .select({ kundeId: kunde.id, projektId: projekt.id })
    .from(kunde)
    .innerJoin(projekt, eq(projekt.kundeId, kunde.id))
    .where(and(eq(kunde.userId, berger.userId), eq(projekt.projektname, "Isarstraße 40")));
  Object.assign(ids, { kundeA: a.kundeId, kundeB: b.kundeId, projektA: a.projektId, projektB: b.projektId });
});

after(async () => {
  server.close();
  await pool.end();
  await dropDatabase();
});

describe("authorization matrix", () => {
  for (const prefix of PREFIXES) {
    for (const c of ROUTES) {
      const [method, routePath] = c.route.split(" ");
      if (prefix !== "/api" && !routePath.startsWith("/api/")) continue;
      describe(`${method} ${underPrefix(routePath, prefix)}`, () => {
        for (const who of PRINCIPALS) {
          test(`${who}: ${c.expected[who]}`, async () => {
            const { path, body } = await c.call();
            const before = await snapshot();
            const res = await send(method, underPrefix(path, prefix), tokens[who], body);
            await assertOutcome(res, c.expected[who]);
            if (res.status >= 400) assert.equal(await snapshot(), before, "a refused request changed data");
          });
        }
      });
    }
  }
});

describe("child ids of kunde A's Projekt, sent under kunde B's Projekt", () => {
  const B = (suffix: string) => `/api/projekte/${ids.projektB}${suffix}`;

  // Otherwise the 404s below could come from kunde B losing access to its own Projekt, not from the child ids.
  test("kunde B reaches its own Projekt", async () => {
    assert.equal((await send("GET", B(""), tokens.kundeB)).status, 200);
  });

  const cases: { name: string; method: string; call: () => Promise<Call> }[] = [
    { name: "PATCH a Wohnung", method: "PATCH", call: async () => ({ path: B(`/wohnungen/${await newWohnung()}`), body: { bezeichnung: "gekapert" } }) },
    { name: "DELETE a Wohnung", method: "DELETE", call: async () => ({ path: B(`/wohnungen/${await newWohnung()}`) }) },
    { name: "PATCH a Zähler", method: "PATCH", call: async () => ({ path: B(`/zaehler/${await newZaehler()}`), body: { lageZaehlerschrank: "gekapert" } }) },
    { name: "DELETE a Zähler", method: "DELETE", call: async () => ({ path: B(`/zaehler/${await newZaehler()}`) }) },
    { name: "PATCH a Stromvertrag", method: "PATCH", call: async () => ({ path: B(`/stromvertraege/${await newStromvertrag()}`), body: { monatlicherAbschlag: 1 } }) },
    {
      name: "POST a Stromvertrag for a Zähler",
      method: "POST",
      call: async () => ({ path: B("/stromvertraege"), body: { zaehlerId: await newZaehler() } }),
    },
    { name: "POST a Belegung for a Zähler", method: "POST", call: async () => ({ path: B(`/zaehler/${await newZaehler()}/belegungen`), body: neuerMieter }) },
    { name: "PATCH a Belegung", method: "PATCH", call: async () => ({ path: B(`/belegungen/${(await newMieter()).belegungId}`), body: { vorname: "gekapert" } }) },
    { name: "end a Belegung", method: "POST", call: async () => ({ path: B(`/belegungen/${(await newMieter()).belegungId}/beenden`), body: { bis: "2026-02-28" } }) },
    {
      name: "change the tenant of a Zähler",
      method: "POST",
      call: async () => ({ path: B(`/zaehler/${(await newMieter()).zaehlerId}/mieterwechsel`), body: { bis: "2026-02-28", neu: neuerMieter } }),
    },
  ];

  // Kunde B owns Projekt B; the admin may see it, but a child id must still belong to the Projekt in the path.
  for (const who of ["kundeB", "adminAal2"] as const) {
    for (const c of cases) {
      test(`${who}, ${c.name}: 404, nothing changed`, async () => {
        const { path, body } = await c.call();
        const before = await snapshot();
        await assertOutcome(await send(c.method, path, tokens[who], body), 404);
        assert.equal(await snapshot(), before);
      });
    }
  }

  // A foreign Wohnung gets the same 400 as a missing one and reveals nothing, also when it already has a meter.
  const sameAsMissingWohnung = async (method: string, path: string, body: (wohnungId: string) => object) => {
    const foreign = await newWohnung();
    await db.insert(zaehler).values({ projektId: ids.projektA, bezeichnung: unique("Belegt"), art: "unterzaehler", wohnungId: foreign });
    const before = await snapshot();
    const toForeign = await send(method, path, tokens.kundeB, body(foreign));
    const toMissing = await send(method, path, tokens.kundeB, body(randomUUID()));
    assert.deepEqual(toForeign, toMissing);
    assert.deepEqual([toForeign.status, toForeign.body?.error], [400, "validation"]);
    assert.equal(await snapshot(), before);
  };

  test("POST a Zähler for kunde A's Wohnung: same answer as for a missing Wohnung, nothing changed", async () => {
    await sameAsMissingWohnung("POST", B("/zaehler"), (wohnungId) => ({ bezeichnung: "WE", art: "unterzaehler", wohnungId }));
  });

  test("PATCH kunde B's own Zähler onto kunde A's Wohnung: same answer as for a missing Wohnung, nothing changed", async () => {
    await sameAsMissingWohnung("PATCH", B(`/zaehler/${await newZaehler(ids.projektB)}`), (wohnungId) => ({ art: "unterzaehler", wohnungId }));
  });

  test("kunde A's Projekt answers like a Projekt that does not exist", async () => {
    assert.deepEqual(await send("GET", A(), tokens.kundeB), await send("GET", `/api/projekte/${randomUUID()}`, tokens.kundeB));
  });

  test("an admin anonymising a contract under the wrong Projekt gets 404, nothing changed", async () => {
    const path = B(`/stromvertraege/${await newStromvertrag("2026-01-31")}/anonymisieren`);
    const before = await snapshot();
    await assertOutcome(await send("POST", path, tokens.adminAal2), 404);
    assert.equal(await snapshot(), before);
  });
});

describe("kunde B's own-data routes answer with kunde B's data", () => {
  test("GET /api/kunde and /api/me return kunde B", async () => {
    assert.equal((await send("GET", "/api/kunde", tokens.kundeB)).body.id, ids.kundeB);
    assert.equal((await send("GET", "/api/me", tokens.kundeB)).body.kunde.id, ids.kundeB);
  });

  test("GET /api/projekte lists exactly kunde B's buildings", async () => {
    const own = await db.select({ id: projekt.id }).from(projekt).where(eq(projekt.kundeId, ids.kundeB));
    const listed = (await send("GET", "/api/projekte", tokens.kundeB)).body as { id: string }[];
    assert.deepEqual(listed.map((p) => p.id).sort(), own.map((p) => p.id).sort());
  });

  test("PATCH /api/kunde changes kunde B and leaves kunde A alone", async () => {
    const rowOf = async (id: string) => (await db.select().from(kunde).where(eq(kunde.id, id)))[0];
    const aBefore = await rowOf(ids.kundeA);
    const telefon = "+49 89 0000097";
    assert.equal((await send("PATCH", "/api/kunde", tokens.kundeB, { telefon })).status, 200);
    assert.equal((await rowOf(ids.kundeB)).telefon, telefon);
    assert.deepEqual(await rowOf(ids.kundeA), aBefore);
  });
});

describe("existence probes through unique values", () => {
  // Bug #15: zaehler_d4d_nummer_key and zaehler_melo_key are unique across all landlords, so a 409 would confirm that
  // another landlord uses the number. Kunden may not set either field, so both requests are refused alike.
  test("kunde B gets the same answer for kunde A's D4D Zählernummer as for an unused one", async () => {
    const [{ nummer }] = await db
      .select({ nummer: zaehler.zaehlernummerD4d })
      .from(zaehler)
      .where(and(eq(zaehler.projektId, ids.projektA), eq(zaehler.art, "allgemeinstrom")))
      .limit(1);
    const B = `/api/projekte/${ids.projektB}/zaehler`;
    const used = await send("POST", B, tokens.kundeB, { bezeichnung: "Allgemeinstrom", zaehlernummerD4d: nummer });
    const unused = await send("POST", B, tokens.kundeB, { bezeichnung: "Allgemeinstrom", zaehlernummerD4d: `1D4D${randomUUID().slice(0, 7)}` });
    assert.equal(used.status, unused.status, `used: ${JSON.stringify(used.body)}`);
  });
});

describe("admin-only fields on Zähler and Stromvertrag", () => {
  test("kunde assigns a Zähler to an own Wohnung, never to another landlord's", async () => {
    const B = `/api/projekte/${ids.projektB}/zaehler`;
    const own = await send("POST", B, tokens.kundeB, { bezeichnung: "Whg", art: "unterzaehler", wohnungId: await newWohnung(ids.projektB) });
    const foreign = await send("POST", B, tokens.kundeB, { bezeichnung: "Whg", art: "unterzaehler", wohnungId: await newWohnung(ids.projektA) });
    assert.equal(own.status, 201, JSON.stringify(own.body));
    assert.equal(foreign.status, 400, JSON.stringify(foreign.body));
  });

  test("kunde cannot set or relabel a PV-Erzeugung or Summenzähler", async () => {
    const B = `/api/projekte/${ids.projektB}/zaehler`;
    const create = await send("POST", B, tokens.kundeB, { bezeichnung: "PV", art: "pv_erzeugung" });
    assert.equal(create.status, 400, JSON.stringify(create.body));
    const [pv] = await db.insert(zaehler).values({ projektId: ids.projektB, bezeichnung: unique("PV"), art: "pv_erzeugung" }).returning({ id: zaehler.id });
    const relabel = await send("PATCH", `${B}/${pv.id}`, tokens.kundeB, { art: "allgemeinstrom" });
    assert.equal(relabel.status, 403, JSON.stringify(relabel.body));
  });

  test("kunde cannot set the Service-Modell of a Stromvertrag", async () => {
    const res = await send("POST", `/api/projekte/${ids.projektB}/stromvertraege`, tokens.kundeB, {
      zaehlerId: randomUUID(),
      serviceModell: "premium",
    });
    assert.equal(res.status, 400, JSON.stringify(res.body));
  });
});

test("the snapshot's only fixed entry, auth.users, is the whole auth schema", async () => {
  const { rows } = await pool.query<{ name: string }>("select tablename as name from pg_tables where schemaname = 'auth'");
  assert.deepEqual(rows.map((r) => r.name), ["users"]);
  assert.ok(snapshotTables.includes("audit_log") && snapshotTables.length > 2, `tables: ${snapshotTables.join(", ")}`);
});

/** Express 5 keeps its routing table on app.router; the public types do not describe the layers, hence the casts. */
type Layer = { route?: { path: string; methods: Record<string, boolean> }; handle: { stack?: Layer[] }; match(path: string): boolean };

function mountPath(layer: Layer): string {
  if (layer.match("/")) return "";
  // Mounts match by prefix, so the /api layer also matches /api/v1. A path outside /api/v1 tells them apart.
  if (layer.match("/api/guard-probe")) return "/api";
  if (layer.match("/api/v1")) return "/api/v1";
  throw new Error("A router is mounted at a path this guard does not know. Add it to mountPath().");
}

function registeredRoutes(app: Express): string[] {
  const found: string[] = [];
  const walk = (stack: Layer[], prefix: string) => {
    for (const layer of stack) {
      if (layer.route) {
        for (const method of Object.keys(layer.route.methods)) found.push(`${method.toUpperCase()} ${prefix}${layer.route.path}`);
      } else if (layer.handle.stack) {
        walk(layer.handle.stack, prefix + mountPath(layer));
      } else if (!layer.match("/guard-probe")) {
        // Global middleware runs on every path. A handler mounted on one path could answer requests outside the matrix.
        throw new Error(`A handler is mounted on a path under "${prefix || "/"}" without a route. Make it a route so the matrix covers it.`);
      }
    }
  };
  walk((app as unknown as { router: { stack: Layer[] } }).router.stack, "");
  return found;
}

test("every registered route is in the matrix, and the matrix lists no route that does not exist", () => {
  const app = createApp(config, db, createTokenVerifier(config));
  assert.deepEqual(registeredRoutes(app).sort(), withAllPrefixes(ROUTES.map((r) => r.route)).sort());
});

test("without DEMO_LOGINS the demo routes are not registered", () => {
  const withoutDemo = { ...config, DEMO_LOGINS: false };
  const app = createApp(withoutDemo, db, createTokenVerifier(withoutDemo));
  const expected = withAllPrefixes(ROUTES.map((r) => r.route).filter((r) => !r.includes(" /api/demo/")));
  assert.deepEqual(registeredRoutes(app).sort(), expected.sort());
});
