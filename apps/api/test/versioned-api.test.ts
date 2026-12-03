import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, describe, test } from "node:test";
import { createApp } from "../src/app";
import { createTokenVerifier, signLocalToken } from "../src/auth/token";
import { loadConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { DEMO_PERSONAS } from "../src/db/demo-personas";

const config = loadConfig({
  NODE_ENV: "test",
  DATABASE_URL: process.env.DATABASE_URL,
  SUPABASE_JWT_SECRET: "test-secret-test-secret-test-secret-1234",
  DEMO_LOGINS: "true",
});
const { db, pool } = createDb(config.DATABASE_URL);
const app = createApp(config, db, createTokenVerifier(config));
const server = app.listen(0);
const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

type Row = { id: string };
type Page = { items: Row[]; nextCursor: string | null };

async function call(method: string, path: string, auth?: string, body?: unknown) {
  const res = await fetch(`${origin}${path}`, {
    method,
    headers: { ...(auth ? { authorization: `Bearer ${auth}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const isJson = res.headers.get("content-type")?.includes("json");
  return { status: res.status, headers: res.headers, body: text && isJson ? JSON.parse(text) : text };
}

async function allPages(path: string, auth: string, limit: number): Promise<Row[][]> {
  const pages: Row[][] = [];
  let cursor: string | null = null;
  do {
    const query: string = `limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const res = await call("GET", `${path}?${query}`, auth);
    assert.equal(res.status, 200);
    const page = res.body as Page;
    pages.push(page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return pages;
}

let admin: string;
let mueller: string;
let muellerProjektId: string;
let auditProjektId: string;

before(async () => {
  admin = await signLocalToken(config, { userId: DEMO_PERSONAS.admin.userId, email: DEMO_PERSONAS.admin.email, aal2: true });
  mueller = await signLocalToken(config, { userId: DEMO_PERSONAS.mueller.userId, email: DEMO_PERSONAS.mueller.email, aal2: false });
  muellerProjektId = (await call("GET", "/api/projekte", mueller)).body[0].id;

  const kundeId = (await call("POST", "/api/admin/kunden", admin, { vorname: "Paula", nachname: "Seiten", email: "paula.seiten@example.test" })).body.id;
  auditProjektId = (await call("POST", `/api/admin/kunden/${kundeId}/projekte`, admin, { projektname: "Blättern" })).body.id;
  // With the Kunde and Projekt creation entries, the Projekt log holds 9 entries.
  for (let i = 1; i <= 7; i++) {
    assert.equal((await call("PATCH", `/api/projekte/${auditProjektId}`, admin, { pvAnteilPrognose: i / 10 })).status, 200);
  }
});

after(async () => {
  server.close();
  await pool.end();
});

describe("versioned prefix", () => {
  for (const path of ["/me", "/projekte", "/admin/projekte", "/admin/kunden"]) {
    test(`/api/v1${path} answers like /api${path}`, async () => {
      const auth = path.startsWith("/admin") ? admin : mueller;
      const [legacy, v1] = await Promise.all([call("GET", `/api${path}`, auth), call("GET", `/api/v1${path}`, auth)]);
      assert.equal(v1.status, 200);
      assert.deepEqual(v1.body, legacy.body);
    });
  }

  test("guards apply under /api/v1 as well", async () => {
    assert.equal((await call("GET", "/api/v1/me")).status, 401);
    assert.equal((await call("GET", "/api/v1/admin/projekte", mueller)).status, 403);
  });
});

describe("cursor pagination", () => {
  test("without limit or cursor the audit route keeps its plain array", async () => {
    const res = await call("GET", `/api/admin/projekte/${auditProjektId}/audit`, admin);
    assert.ok(Array.isArray(res.body));
    assert.equal(res.body.length, 9);
  });

  test("audit pages return every entry exactly once, in the unpaginated order", async () => {
    const all = (await call("GET", `/api/v1/admin/projekte/${auditProjektId}/audit`, admin)).body as Row[];
    const pages = await allPages(`/api/v1/admin/projekte/${auditProjektId}/audit`, admin, 3);
    assert.deepEqual(pages.map((p) => p.length), [3, 3, 3]);
    assert.deepEqual(pages.flat().map((r) => r.id), all.map((r) => r.id));
  });

  test("admin Projekt pages return every Projekt exactly once", async () => {
    const all = (await call("GET", "/api/admin/projekte", admin)).body as Row[];
    const ids = (await allPages("/api/admin/projekte", admin, 2)).flat().map((r) => r.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual([...ids].sort(), all.map((r) => r.id).sort());
  });

  test("a page response is items plus nextCursor, the last page has none", async () => {
    const res = await call("GET", `/api/admin/projekte/${auditProjektId}/audit?limit=200`, admin);
    assert.deepEqual(Object.keys(res.body).sort(), ["items", "nextCursor"]);
    assert.equal(res.body.items.length, 9);
    assert.equal(res.body.nextCursor, null);
  });

  test("limit defaults to 50 when only a cursor is given", async () => {
    const first = (await call("GET", "/api/admin/projekte?limit=1", admin)).body as Page;
    const rest = await call("GET", `/api/admin/projekte?cursor=${first.nextCursor}`, admin);
    assert.equal(rest.status, 200);
    assert.ok(rest.body.items.length <= 50);
  });

  const tampered = {
    "not base64 json": "abc",
    "wrong tuple": Buffer.from(JSON.stringify(["x", "y"])).toString("base64url"),
    "extra fields": Buffer.from(JSON.stringify(["2026-01-01T00:00:00.000000Z", "00000000-0000-4000-8000-000000000000", 1])).toString("base64url"),
  };
  for (const [name, cursor] of Object.entries(tampered)) {
    test(`a tampered cursor (${name}) is 400`, async () => {
      const res = await call("GET", `/api/admin/projekte/${auditProjektId}/audit?cursor=${cursor}`, admin);
      assert.deepEqual([res.status, res.body.error], [400, "validation"]);
    });
  }

  for (const limit of ["0", "201", "abc", "1.5"]) {
    test(`limit=${limit} is 400`, async () => {
      assert.equal((await call("GET", `/api/admin/projekte?limit=${limit}`, admin)).status, 400);
    });
  }

  test("a kunde still cannot page the admin lists", async () => {
    assert.equal((await call("GET", "/api/admin/projekte?limit=1", mueller)).status, 403);
    assert.equal((await call("GET", `/api/admin/projekte/${muellerProjektId}/audit?limit=1`, mueller)).status, 403);
  });
});

/** Every route Express knows, as [METHOD, path] with the API prefix the doc uses. */
function expressRoutes(): string[][] {
  type Layer = { route?: { path: string; methods: Record<string, boolean> }; handle?: { stack?: Layer[] } };
  const walk = (stack: Layer[], prefix: string): string[][] =>
    stack.flatMap((layer) => {
      if (layer.route) return Object.keys(layer.route.methods).map((m) => [m.toUpperCase(), `${prefix}${layer.route!.path}`]);
      return layer.handle?.stack ? walk(layer.handle.stack, "/api/v1") : [];
    });
  return walk((app as unknown as { router: { stack: Layer[] } }).router.stack, "");
}

describe("OpenAPI document", () => {
  test("is public, valid JSON and OpenAPI 3.1", async () => {
    const res = await call("GET", "/api/openapi.json");
    assert.equal(res.status, 200);
    assert.match(res.body.openapi, /^3\.1\./);
  });

  test("lists every registered route with its method", async () => {
    const doc = (await call("GET", "/api/openapi.json")).body as { paths: Record<string, Record<string, unknown>> };
    const routes = expressRoutes();
    assert.ok(routes.length > 20);
    for (const [method, path] of routes) {
      const openApiPath = path.replace(/:(\w+)/g, "{$1}");
      assert.ok(doc.paths[openApiPath]?.[method.toLowerCase()], `${method} ${openApiPath} missing from openapi.json`);
    }
  });

  test("/api/docs serves the Swagger UI page with a scoped CSP", async () => {
    const res = await call("GET", "/api/docs");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /text\/html/);
    assert.match(res.body, /swagger-ui/);
    assert.match(res.headers.get("content-security-policy") ?? "", /script-src/);
  });

  test("other routes get no relaxed CSP", async () => {
    assert.equal((await call("GET", "/api/openapi.json")).headers.get("content-security-policy"), null);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : path.endsWith(".ts") ? [path] : [];
  });
}

describe("error catalogue", () => {
  test("docs/API.md lists every error code src/ can return", () => {
    const apiDoc = readFileSync(new URL("../../../docs/API.md", import.meta.url), "utf8");
    const section = apiDoc.split(/^## 3\. Errors$/m)[1].split(/^## /m)[0];
    const documented = new Set([...section.matchAll(/^\| [\d, ]+ \| `([a-z_]+)` \|/gm)].map((m) => m[1]));

    const patterns = [/HttpError\(\d{3}, "([a-z_]+)"\)/g, /conflict\("([a-z_]+)"\)/g, /error: "([a-z_]+)"/g];
    const src = sourceFiles(fileURLToPath(new URL("../src", import.meta.url))).map((f) => readFileSync(f, "utf8")).join("\n");
    const thrown = new Set(patterns.flatMap((p) => [...src.matchAll(p)].map((m) => m[1])));

    assert.ok(thrown.size >= 10, "the grep found too few codes, check the patterns");
    const missing = [...thrown].filter((code) => !documented.has(code));
    assert.deepEqual(missing, [], `error codes missing from docs/API.md Section 3: ${missing.join(", ")}`);
  });
});
