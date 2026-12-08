import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import type pg from "pg";
import { createApp } from "../src/app";
import { createTokenVerifier, signLocalToken } from "../src/auth/token";
import { loadConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { DEMO_PERSONAS } from "../src/db/demo-personas";
import { CONFIRM_TTL_MS, createConfirmations, stableJson } from "../src/mcp/confirm";
import { createIsolatedDatabase } from "./isolated-db";

/* The Claude connection at /api/v1/mcp on its own seeded database: guard, kill switch, read and write tools. */

const env = { NODE_ENV: "test", SUPABASE_JWT_SECRET: "test-secret-test-secret-test-secret-1234", DEMO_LOGINS: "true" } as const;

let pool: pg.Pool;
let server: Server;
let base: string;
let dropDatabase: () => Promise<void>;
let admin: string;
let adminAal1: string;
let mueller: string;
let rpcId = 0;

async function post(auth: string | null, body: unknown, url = `${base}/api/v1/mcp`) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text && res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text };
}

const rpc = (method: string, params: object = {}) => ({ jsonrpc: "2.0", id: ++rpcId, method, params });

/** Calls a tool as the MFA-verified admin and returns its parsed JSON result, or the error text. */
async function tool(name: string, args: object) {
  const res = await post(admin, rpc("tools/call", { name, arguments: args }));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const result = res.body.result as { isError?: boolean; content: { text: string }[] };
  const text = result.content[0].text;
  if (!result.isError) return { data: JSON.parse(text) };
  // Our handlers answer {"error": code}; the SDK's own input validation answers in plain text.
  return { error: text.startsWith("{") ? (JSON.parse(text).error as string) : text };
}

before(async () => {
  const isolated = await createIsolatedDatabase("d4d_mcp_test");
  dropDatabase = isolated.drop;
  const config = loadConfig({ ...env, DATABASE_URL: isolated.url, MCP_ENABLED: "true" });
  const created = createDb(config.DATABASE_URL);
  pool = created.pool;
  server = createApp(config, created.db, createTokenVerifier(config)).listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  admin = await signLocalToken(config, { userId: DEMO_PERSONAS.admin.userId, email: DEMO_PERSONAS.admin.email, aal2: true });
  adminAal1 = await signLocalToken(config, { userId: DEMO_PERSONAS.admin.userId, email: DEMO_PERSONAS.admin.email, aal2: false });
  mueller = await signLocalToken(config, { userId: DEMO_PERSONAS.mueller.userId, email: DEMO_PERSONAS.mueller.email, aal2: false });
});

after(async () => {
  server.close();
  await pool.end();
  await dropDatabase();
});

describe("mcp guard", () => {
  test("only an MFA-verified admin gets in", async () => {
    assert.equal((await post(null, rpc("tools/list"))).status, 401);
    assert.equal((await post(mueller, rpc("tools/list"))).status, 403);
    const aal1 = await post(adminAal1, rpc("tools/list"));
    assert.equal(aal1.status, 403);
    assert.equal(aal1.body.error, "mfa_required");
    assert.equal((await post(admin, rpc("tools/list"))).status, 200);
  });

  test("GET answers 405, so clients know there is no event stream", async () => {
    const res = await fetch(`${base}/api/v1/mcp`);
    assert.equal(res.status, 405);
    assert.equal(res.headers.get("allow"), "POST");
  });

  test("the route does not exist while MCP_ENABLED is off", async () => {
    const config = loadConfig({ ...env, DATABASE_URL: process.env.DATABASE_URL });
    const { db, pool: offPool } = createDb(config.DATABASE_URL);
    const off = createApp(config, db, createTokenVerifier(config)).listen(0);
    try {
      const url = `http://127.0.0.1:${(off.address() as AddressInfo).port}/api/v1/mcp`;
      assert.equal((await post(admin, rpc("tools/list"), url)).status, 404);
    } finally {
      off.close();
      await offPool.end();
    }
  });
});

/** A write as the admin: preview, then confirm with the token. Returns the confirmed result. */
async function confirmed(name: string, args: object) {
  const preview = await tool(name, args);
  assert.ok(preview.data?.confirmToken, `no preview for ${name}: ${JSON.stringify(preview)}`);
  return tool(name, { ...args, confirmToken: preview.data.confirmToken });
}

async function muellerProjekt(): Promise<{ id: string; kundeId: string }> {
  return (await tool("search_projekte", { text: "Müller" })).data[0];
}

describe("mcp read tools", () => {
  test("lists read tools as read-only and write tools as destructive", async () => {
    const res = await post(admin, rpc("tools/list"));
    const tools = res.body.result.tools as { name: string; annotations: { readOnlyHint: boolean; destructiveHint?: boolean } }[];
    const byName = Object.fromEntries(tools.map((t) => [t.name, t.annotations]));
    assert.equal(byName.search_projekte.readOnlyHint, true);
    assert.equal(byName.get_abrechnung_jahr.readOnlyHint, true);
    for (const name of ["create_projekt_mit_kunde", "delete_projekt", "erstelle_abrechnungen", "invite_kunde"]) {
      assert.equal(byName[name].readOnlyHint, false, name);
      assert.equal(byName[name].destructiveHint, true, name);
    }
  });

  test("search finds Müller's building by the landlord's name, and a % matches literally", async () => {
    const { data } = await tool("search_projekte", { text: "Müller" });
    assert.ok(data.length >= 1);
    assert.ok(data.every((p: { kundeName: string }) => p.kundeName.includes("Müller")));
    assert.deepEqual((await tool("search_projekte", { text: "%" })).data, []);
  });

  test("reads a Projekt with its Kunde, meters, contracts and billing year", async () => {
    const first = await muellerProjekt();
    const { data } = await tool("get_projekt", { projektId: first.id });
    assert.equal(data.projekt.id, first.id);
    assert.equal(data.kunde.id, first.kundeId);
    assert.ok(Array.isArray((await tool("list_zaehler", { projektId: first.id })).data));
    assert.ok(Array.isArray((await tool("list_vertraege", { projektId: first.id })).data.belegungen));
    assert.ok(Array.isArray((await tool("get_abrechnung_jahr", { projektId: first.id, jahr: 2026 })).data.positionen));
  });

  test("an unknown Projekt is not_found", async () => {
    assert.deepEqual(await tool("get_projekt", { projektId: "00000000-0000-4000-8000-000000000000" }), { error: "not_found" });
  });
});

describe("mcp write tools: preview then confirm", () => {
  test("the preview shows old and new values and changes nothing", async () => {
    const first = await muellerProjekt();
    const before = (await tool("get_projekt", { projektId: first.id })).data.projekt;
    const preview = (await tool("update_projekt", { projektId: first.id, changes: { netzbetreiber: "Vorschau Netz GmbH" } })).data;
    assert.deepEqual(preview.vorschau.aenderung.changes, { netzbetreiber: "Vorschau Netz GmbH" });
    assert.equal(preview.vorschau.aktuell.netzbetreiber, before.netzbetreiber);
    assert.equal((await tool("get_projekt", { projektId: first.id })).data.projekt.netzbetreiber, before.netzbetreiber);
  });

  test("a confirmed write lands in the change history under the admin, marked as Claude", async () => {
    const first = await muellerProjekt();
    const { data } = await confirmed("update_projekt", { projektId: first.id, changes: { netzbetreiber: "Netz Beispiel GmbH" } });
    assert.equal(data.netzbetreiber, "Netz Beispiel GmbH");
    const [newest] = (await tool("get_change_history", { projektId: first.id, limit: 1 })).data;
    assert.equal(newest.actorEmail, DEMO_PERSONAS.admin.email);
    assert.equal(newest.source, "claude");
    assert.deepEqual(newest.changes, ["netzbetreiber"]);
  });

  test("a token works once, only for the same arguments and the same tool", async () => {
    const first = await muellerProjekt();
    const args = { projektId: first.id, changes: { netzbetreiber: "Einmal Netz GmbH" } };
    const { confirmToken } = (await tool("update_projekt", args)).data;
    const other = { projektId: first.id, changes: { netzbetreiber: "Anders Netz GmbH" } };
    assert.deepEqual(await tool("update_projekt", { ...other, confirmToken }), { error: "bestaetigung_ungueltig" });
    assert.deepEqual(await tool("update_kunde", { kundeId: first.kundeId, changes: { telefon: "0" }, confirmToken }), { error: "bestaetigung_ungueltig" });
    assert.equal((await tool("update_projekt", { ...args, confirmToken })).data.netzbetreiber, "Einmal Netz GmbH");
    assert.deepEqual(await tool("update_projekt", { ...args, confirmToken }), { error: "bestaetigung_ungueltig" });
  });

  test("creates a Kunde with a Projekt, adds a Wohnung, then deletes the Projekt", async () => {
    const neu = {
      kunde: { vorname: "Clara", nachname: "Claude", email: "clara.claude@example.test" },
      projekt: { projektname: "Claude Haus", objektStrasse: "Testweg", objektHausnummer: "1" },
    };
    const projekt = (await confirmed("create_projekt_mit_kunde", { neu })).data;
    assert.equal(projekt.projektname, "Claude Haus");
    const wohnung = (await confirmed("create_wohnung", { projektId: projekt.id, wohnung: { bezeichnung: "Whg 1" } })).data;
    assert.equal(wohnung.bezeichnung, "Whg 1");
    assert.deepEqual((await confirmed("delete_projekt", { projektId: projekt.id })).data, { geloescht: projekt.id });
    assert.deepEqual(await tool("get_projekt", { projektId: projekt.id }), { error: "not_found" });
  });

  test("a database error answers with its code, never the raw query", async () => {
    const first = await muellerProjekt();
    const zaehler = (await tool("list_zaehler", { projektId: first.id })).data as { id: string }[];
    assert.ok(zaehler.length >= 2, "seed needs two Zähler in Müller's building");
    const change = (zaehlerId: string) => confirmed("update_zaehler", { projektId: first.id, zaehlerId, changes: { zaehlernummerD4d: "MCP-DOPPELT-1" } });
    assert.ok((await change(zaehler[0].id)).data);
    assert.deepEqual(await change(zaehler[1].id), { error: "conflict" });
  });

  test("a write with an unknown field is refused before any preview", async () => {
    const first = await muellerProjekt();
    const res = await tool("update_projekt", { projektId: first.id, changes: { kundeId: first.kundeId } });
    assert.ok(res.error, "expected a validation error");
  });
});

describe("confirmation tokens", () => {
  test("expire after five minutes", () => {
    let t = 0;
    const confirmations = createConfirmations(() => t);
    const { token } = confirmations.issue("admin", "k");
    t = CONFIRM_TTL_MS;
    assert.equal(confirmations.redeem(token, "k"), false);
  });

  test("one admin's flood of previews drops only that admin's oldest tokens", () => {
    const confirmations = createConfirmations();
    const other = confirmations.issue("b", "kb").token;
    const first = confirmations.issue("a", "k0").token;
    for (let i = 1; i <= 50; i++) confirmations.issue("a", `k${i}`);
    assert.equal(confirmations.redeem(first, "k0"), false);
    assert.equal(confirmations.redeem(other, "kb"), true);
  });

  test("the argument key ignores key order and undefined values", () => {
    assert.equal(stableJson({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: undefined } }), stableJson({ a: { d: [1, { x: 1, y: 2 }] }, b: 1 }));
  });
});
