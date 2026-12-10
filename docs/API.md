# D4D Portal: API

> Express API in `apps/api`. Every route below `/api/v1` except the marked public ones needs a Supabase access token (`Authorization: Bearer <jwt>`). The role comes from the `profile` table, never from the token. Admins additionally need an MFA session (`aal2`).

The machine-readable contract is generated from the Zod schemas at startup: `GET /api/v1/openapi.json` (OpenAPI 3.1, public) and a Swagger UI at `/api/v1/docs`. Both also answer under `/api`. Source: `apps/api/src/openapi/`. A test fails when a registered route is missing from the document.

## 1. Running it locally

```bash
cp apps/api/.env.example apps/api/.env   # then set SUPABASE_JWT_SECRET to a random string
npm run db:local -w @d4d/api             # Postgres in Docker, migrations, demo seed
npm run dev:api                          # http://localhost:4000
npm test -w @d4d/api                     # integration tests on a separate throwaway database
```

Demo logins (only with `DEMO_LOGINS=true`, refused in production):

```bash
curl -s -X POST localhost:4000/api/demo/login -H 'content-type: application/json' -d '{"persona":"mueller"}'
```

Personas: `admin` (D4D Admin, MFA), `mueller` (Klaus Müller, one building, portal live, tenant change in WE 3), `berger` (Berger Hausverwaltung GmbH, VAT registered, two buildings, one GGV with Summenzähler). The seed also creates Jonas Schmidt, a new customer with no login yet; signing up with `jonas.schmidt@example.test` links the account.

## 2. Routes

### Versioning

Every route answers under `/api/v1` and, unchanged, under the unversioned `/api`. The tables below write `/api/...`; replace it with `/api/v1/...` in new clients.

Deprecation plan for the unversioned `/api`:

1. Now: both prefixes are the same router. New clients and docs use `/api/v1`.
2. Next: the web http client (`apps/web/src/lib/api/http.ts`, `BASE`) moves to `/api/v1` in its own PR, once this API is deployed.
3. Then: `/api` answers with a `Deprecation` header and its traffic is checked in the request log.
4. Last: `/api` is removed, earliest one release after step 3 with no `/api` traffic left. A breaking change after that gets `/api/v2` while `/api/v1` keeps working.

### Pagination

`GET /api/admin/projekte`, `GET /api/admin/projekte/:projektId/audit` and `GET /api/admin/audit` page with a cursor:

- Without `limit` and `cursor` they answer as before: a plain array (the audit route: the newest 200 entries).
- With `limit` (1 to 200, default 50) or `cursor` they answer `{ "items": [...], "nextCursor": "..." }`. Pass `nextCursor` as `cursor` to get the next page; it is `null` on the last page.
- The cursor is opaque (base64url of the last row's sort timestamp and id). A cursor that does not decode is `400 validation`.
- Order is stable: audit entries newest first by `at`, then `id`; Projekte newest first by creation time, then `id` (the unpaginated Projekt list stays ordered by `updated_at`, which would move rows between pages).

Bodies are JSON. Prices are EUR per kWh. Dates are `YYYY-MM-DD`. PATCH bodies take only the fields to change and reject unknown fields.

### Session and landlord (`kunde`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/api/me` | kunde, admin | Role, MFA state, own Kunde record |
| GET | `/api/kunde` | kunde | Contact, billing address, tax status |
| PATCH | `/api/kunde` | kunde | Change them (not the email: admins change it) |
| GET | `/api/projekte` | kunde | Own buildings with Wohnung and Zähler counts, `schritt`, `schrittLabel` and `portalFreigeschaltet` (no `vertragsstatus`) |

### One building (kunde for their own, admin for any)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/api/projekte/:projektId` | kunde, admin | Projekt. Admin: the full row. Kunde: the kunde view (below) |
| PATCH | `/api/projekte/:projektId` | kunde, admin | Kunde: address, prices, Reststrom, note, answered with the kunde view. Admin: also status, model, metering |
| GET, POST | `/api/projekte/:projektId/wohnungen` | kunde, admin | List, add |
| PATCH, DELETE | `/api/projekte/:projektId/wohnungen/:wohnungId` | kunde, admin | Rename, delete (409 while contracts exist) |
| GET, POST | `/api/projekte/:projektId/zaehler` | kunde, admin | List, add. `bezeichnung` is required, `mieterstrom` defaults to true. A kunde may not send `zaehlernummerD4d` or `melo` (400, bug #15) |
| PATCH, DELETE | `/api/projekte/:projektId/zaehler/:zaehlerId` | kunde, admin | Change, delete. Same field rule as POST |
| GET, POST | `/api/projekte/:projektId/stromvertraege` | kunde, admin | List, add. A contract belongs to a Zähler (`zaehlerId`, required) and optionally a Belegung of that Zähler (`belegungId`, null for an owner contract). Missing prices are copied from the standard conditions of the Projekt. The list carries `zaehlerBezeichnung`, `wohnungId` and the tenant as `mieter` (null without a Belegung) |
| PATCH | `/api/projekte/:projektId/stromvertraege/:vertragId` | kunde, admin | Change `status`, prices, `verbrauchGeschaetztKwh`, `monatlicherAbschlag`, `abschlagManuell`, `preiseAbweichend`, end (`bis`). The tenant's name and address live on the Belegung. A kunde cannot change the `status` of a signed contract (`409 vertrag_unterschrieben`) |
| DELETE | `/api/projekte/:projektId/stromvertraege/:vertragId` | kunde, admin | Delete a contract entered by mistake. The Belegung stays; `409 in_use` once invoices exist. A kunde may delete only a contract that is not signed yet (`409 vertrag_unterschrieben`) |
| POST | `/api/projekte/:projektId/konditionen/uebernehmen` | kunde, admin | Copy the current standard conditions into every running contract without `preiseAbweichend`, recalculate each Abschlag not typed by hand, answer `{ aktualisiert }`. Empty strict body |
| POST | `/api/projekte/:projektId/stromvertraege/:vertragId/anonymisieren` | admin | Anonymise the tenant (Belegung) of an ended contract |
| GET | `/api/projekte/:projektId/belegungen` | kunde, admin | Tenant history of every Zähler (`belegung` rows, ended and anonymised ones included), by Zähler label and `von` |
| POST | `/api/projekte/:projektId/zaehler/:zaehlerId/belegungen` | kunde, admin | First tenant of a Zähler: `vorname`, `nachname`, `von` required, `email` and `rechnungsadresse` optional (`""` clears). 409 `conflict` while a tenant lives there (use the Mieterwechsel). A running contract without counterparty and with status `nicht_erstellt` becomes this tenant's contract |
| PATCH | `/api/projekte/:projektId/belegungen/:belegungId` | kunde, admin | Correct the same fields. 409 `anonymisiert` once anonymised |
| POST | `/api/projekte/:projektId/belegungen/:belegungId/beenden` | kunde, admin | Body `{ "bis" }`. The tenant moves out without a successor: ends the Belegung and the Zähler's running contract on that day. 409 `bereits_beendet` when it has ended already |
| POST | `/api/projekte/:projektId/zaehler/:zaehlerId/mieterwechsel` | kunde, admin | Body `{ "bis", "neu": { vorname, nachname, email, rechnungsadresse, von } }`, `neu.von` after `bis`. In one transaction: the running Belegung and contract end on `bis`, a new Belegung starts on `neu.von` with a new contract (standard conditions copied, status `nicht_erstellt`, estimated consumption carried over, Abschlag calculated). Answers 201 `{ beendet, neu, vertragBeendet, vertragNeu }`. 409 `kein_mieter` when no tenant lives there |
| POST | `/api/projekte/:projektId/installation/melden` | kunde, admin | "D4D benachrichtigen" in onboarding step 4: sets `installationGemeldetAt` to now (empty body). Answers like GET of the Projekt |

**Contracts, prices and Abschlag** (decided 2026-12-03, `apps/api/src/services/stromvertrag.ts`):

- A new contract copies `grundgebuehrDefault`, `pvArbeitspreisDefault`, `reststrompreisDefault` and `serviceModell` of the Projekt. Changing the standard conditions later (PATCH of the Projekt) never changes an existing contract.
- Prices are locked while `preiseAbweichend` is false: a price that differs from the copied value answers 409 `preise_gesperrt`. Send `preiseAbweichend: true` in the same request to change them. Setting it back to false copies the current standard conditions again.
- Without `abschlagManuell` the API calculates `monatlicherAbschlag` with `berechneAbschlag` (`packages/shared`) from the contract's consumption and prices and the Projekt's `pvAnteilPrognose`, on create and whenever one of these contract fields changes; it is null while one of them is missing. A sent `monatlicherAbschlag` without `abschlagManuell` makes the Abschlag manual. A manual Abschlag is never recalculated; `abschlagManuell: false` recalculates it.
- A PATCH changes only the fields that differ from the stored row, so a form may send every field.

**Standard conditions and installation** go through PATCH of the Projekt: a kunde may set the three `...Default` prices, `installationTermin` and `installationTodos` (keys of `INSTALLATION_TODOS`); an admin also `pvAnteilPrognose` (0 to 1) and `installationStatus`.
| GET | `/api/projekte/:projektId/abrechnungen` | kunde, admin | Annual invoices. Kunden get imported invoices and those of a sent billing run (`verschickt`), only the newest number of a corrected one, without the run's inputs and cost lines; admins get every row and column |

**Kunde view of a Projekt** (`toKundeProjekt` in `apps/api/src/services/projekt.ts`): an allowlist of the `projekt` columns a landlord edits or needs (address, standard prices, `pvAnteilPrognose`, Reststrom, Netzbetreiber, note, the four `installation...` fields, timestamps) plus `schritt` (journey step 1 to 6, null while unset), `schrittLabel` and `portalFreigeschaltet` (true from Kundenportal on). The mapping is in `docs/DECISIONS.md` 2026-11-20. Not included: `vertragsstatus`, `strompreismodell`, `serviceModell`, `unterschriftAuftrag`, `messstellenbetreiber`, `gatewayTyp`, `gatewaySeriennummer`. A new column stays hidden from kunden until it is added there.

### Admin

| Method | Path | Purpose |
|---|---|---|
| GET, POST | `/api/admin/kunden` | List with account status, create |
| GET, PATCH | `/api/admin/kunden/:kundeId` | Read, change |
| POST | `/api/admin/kunden/:kundeId/einladen` | Invitation email through Supabase Auth to the Kunde's stored email (empty body, strict rate limit). Answers `{ "email" }`. Needs `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `WEB_URL`, else 503. Writes an audit row (`kunde`, `aendern`, `["einladung"]`) |
| POST | `/api/admin/kunden/:kundeId/projekte` | New building for a Kunde. Needs `projektname` or `objektStrasse`; `vertragsstatus` at most `installation`. 409 `projekt_doppelt` when the Kunde has a building at the same street and number (case, spaces and "Straße" / "Str." ignored) |
| POST | `/api/admin/projekte` | New Kunde with their first building in one transaction: body `{ "kunde": {...}, "projekt": {...} }`, same rules as the route above. A used email is 409 `conflict` and stores nothing |
| GET | `/api/admin/projekte` | All buildings with Kunde, account status, the Abrechnungsbereitschaft badge (`bereitschaft`) and `zuletztGeaendert` (newest audit entry in the Projekt log scope: date, actor email, actor role; null when none). Paginated with `limit` / `cursor` |
| DELETE | `/api/admin/projekte/:projektId` | Delete a building with its Wohnungen and Zähler. 409 `in_use` while any Stromvertrag exists. The Kunde stays |
| GET | `/api/admin/uebersicht` | Every Projekt with its Kunde, Wohnungen, Zähler, Stromverträge and Belegungen in one response (seven queries), for the admin overview. Each Projekt carries the `bereitschaft` badge and `zuletztGeaendert` as above |
| GET | `/api/admin/abrechnung?jahr=2026` | Billing overview of one year: one row per Projekt with a Mieterstrom contract in the year or a saved billing year. Counts of positions, positions without problems, with both readings and with a signed contract, price model, Umsatzsteuer, `status`, `notiz` and `saldo` (Abschläge minus Kosten, positive is a Gutschrift) |
| GET | `/api/admin/projekte/:projektId/abrechnung/:jahr` | One Projekt's billing year: a position per Stromvertrag computed with `baueAbrechnungspositionen` (`packages/shared/src/abrechnung.ts`), the readings around the year, the per-Zähler overrides and the invoices already written. Nothing is stored until "erstellen" |
| PATCH | `/api/admin/projekte/:projektId/abrechnung/:jahr` | `status` (`offen`, `in_bearbeitung`, `verschickt`; `verschickt` only after `erstellen`), `notiz`, `todo`, `autarkieProzent` (0 to 100 or null). Creates the year's row on first use. `autarkieProzent` answers 409 `abrechnung_erstellt` once the invoices are written |
| PUT | `/api/admin/projekte/:projektId/abrechnung/:jahr/zaehler/:zaehlerId` | `{ "autarkieProzent", "abschlaegeAnzahl" }` for one Zähler of the Projekt, each nullable; both null removes the override. 409 `abrechnung_erstellt` once written |
| POST | `/api/admin/projekte/:projektId/abrechnung/:jahr/erstellen` | Writes one `abrechnung` row per position (number `AR-YYYY-XXX-ZZZZ-NNN`, next free sequence) and sets the year to `erstellt`. 409 `abrechnung_nicht_bereit` while a position has problems or the Projekt name has fewer than three letters, 409 `abrechnung_erstellt` when already written |
| POST | `/api/admin/projekte/:projektId/zaehlerstaende` | `{ "zaehlerId", "datum", "stand" }` (kWh). One reading per Zähler and day: a second one replaces the first |
| POST | `/api/admin/projekte/:projektId/zaehlerstaende/import` | `{ "zeilen": [{ "zaehlernummer", "datum", "stand" }] }`, at most 500 rows, from the CSV template. Matched by D4D or old meter number within the Projekt, ignoring spaces and case. Answers `gespeichert` and the unmatched `nichtGefunden` numbers |
| DELETE | `/api/admin/projekte/:projektId/zaehlerstaende/:standId` | Deletes a reading of the Projekt |
| GET | `/api/admin/projekte/:projektId/abrechnungsbereitschaft` | Billing readiness checklist computed from existing rows: each check with `key`, `label`, `status` (`ok`, `offen` for a failed blocker, `warnung`), `detail` and the admin `section` to fix it in, plus `status` (`bereit` or `offen`), `offeneBlocker` and `warnungen` |
| GET | `/api/admin/projekte/:projektId/audit` | Changes to the Projekt, to its landlord's Kunde record and the landlord's sign-ins, newest first: the last 200, or paginated with `limit` / `cursor` |
| POST | `/api/v1/mcp` | Claude connection (MCP, Streamable HTTP, stateless, JSON responses), only with `MCP_ENABLED=true`. Admin with aal2 like every admin route. Tools in `apps/api/src/mcp/server.ts`, see `docs/MCP.md`. Other methods answer 405 |
| GET | `/api/admin/audit` | Every audit entry across the portal, newest first: the last 200, or paginated. Optional `actorRole` (`kunde` or `admin`) |

### Public

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Liveness check, outside the API prefix |
| GET | `/api/openapi.json` | The OpenAPI 3.1 document |
| GET | `/api/docs` | Swagger UI (pinned from cdnjs with subresource integrity, a CSP scoped to this page) |
| GET | `/api/demo/personas`, POST `/api/demo/login` | Demo logins, only with `DEMO_LOGINS=true` |

### Login (public)

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/anmeldung/status` | public, strict rate limit | Step one of the login. Body `{ "email" }`. Answers `{ "status": "passwort" \| "erstanmeldung" \| "unbekannt" }`: a login with a password set, a Kunde without a password yet, or no access. This reveals whether an email belongs to a customer, a trade-off recorded in `docs/DECISIONS.md` (2026-12-04) and limited by the strict policy. An admin without a password is `unbekannt` |
| POST | `/api/anmeldung/code` | public, strict rate limit, 5 per email and hour | Emails a six-digit sign-in code for the first login or a forgotten password. Body `{ "email" }`. A first-time Kunde gets an unconfirmed Supabase login first (sign-ups are off). Answers 204, or 404 `unbekannt` (also for every admin: admins get no code). Needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, else 503 |

### Account linking

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/konto/verknuepfen` | signed in, no role yet, strict rate limit | Links the new Supabase user to the Kunde with the same email, once. Unknown email, already linked Kunde and a second login all answer 404 |
| POST | `/api/konto/anmeldung` | kunde, admin (with MFA), strict rate limit | Records the sign-in in the audit log (`anmeldung` / `anmelden`, no field names), at most once per user within 30 minutes. Answers 204. The web calls it once after a sign-in and ignores failures |
| POST | `/api/konto/passwort` | kunde, admin (with MFA), strict rate limit | Changes the own password. Body `{ "aktuellesPasswort", "neuesPasswort" }` (new one 10 to 72 characters, different from the current one). The API checks the current password with a Supabase password sign-in for the token's email, ends that check session, sets the new password through the Auth admin API and writes an audit row (`anmeldung`, `aendern`, `["passwort"]`, no values). A wrong current password answers 400 `validation` with the issue on `aktuellesPasswort`. Needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, else 503 |
| POST | `/api/fehlermeldungen` | kunde, admin (with MFA), strict rate limit | "Fehler melden": `{ kategorie, dringlichkeit, beschreibung, screenshot, kontext }` (schema `fehlermeldungSchema` in `@d4d/shared`). `screenshot` is a PNG or JPEG data URL or null. The only route with a body limit of 6 MB, parsed after authentication; every other route keeps 100 kB. Mailed as plain text through Resend to `BUG_REPORT_TO`, with the reporter's session email as reply-to and the screenshot attached. Answers 204. Needs `RESEND_API_KEY`, `BUG_REPORT_TO` and `BUG_REPORT_FROM`, else 503 |

An admin creates the Kunde first. The landlord enters the email on `/login`, confirms it with the emailed code (`/anmeldung/code`, then supabase-js `verifyOtp`), sets a password, and the web app calls `verknuepfen` with the new session. The admin's `einladen` only sends a notice that the access is ready. Supabase must have "Confirm email" on: the API trusts the `email` claim of the token for the match.

## 3. Errors

Every error body is `{ "error": "<code>" }`, plus `issues` (an array of `{ path, message }`, German messages) or `constraint` where the table says so. This table is the complete catalogue: `apps/api/test/versioned-api.test.ts` fails when `src/` can return a code that is missing here.

| Status | `error` | Meaning | Extra fields |
|---|---|---|---|
| 400 | `validation` | Body or query failed Zod validation, including a `limit` out of range or a cursor that does not decode | `issues` |
| 400 | `invalid` | A database rule rejected the values | `constraint` (name of the rule) |
| 400, 413, 415 | `bad_request` | The request itself is unreadable: malformed JSON (400), a body over 100 kB (413), an unsupported encoding (415). The status is the parser's | None |
| 401 | `unauthorized` | No token, or not a valid Supabase token | None |
| 403 | `forbidden` | Signed in, but the role may not use this route | None |
| 403 | `mfa_required` | Admin session without MFA (`aal2`) | None |
| 404 | `not_found` | Missing, or belongs to someone else (indistinguishable on purpose) | None |
| 409 | `conflict` | Duplicate of a unique value (no detail, so existence cannot be probed) | None |
| 409 | `in_use` | Still referenced by another row, or the referenced row does not exist | None |
| 409 | `anonymisiert` | The tenant (Belegung) of the Stromvertrag is already anonymised | None |
| 409 | `projekt_doppelt` | The Kunde already has a building at this street and number | None |
| 409 | `vertrag_unterschrieben` | A kunde tried to delete a signed Stromvertrag or change its status | None |
| 409 | `vertrag_laeuft_noch` | Anonymising needs an ended Stromvertrag and an ended Belegung | None |
| 409 | `kein_mieter` | Anonymising refused: the Stromvertrag is with the owner and has no Belegung. Mieterwechsel refused: no tenant lives behind the Zähler | None |
| 409 | `bereits_beendet` | The Belegung has ended already | None |
| 409 | `preise_gesperrt` | A contract price differs from the copied standard conditions while `preiseAbweichend` is false | None |
| 409 | `abrechnung_erstellt` | The year's invoices are written: Autarkie and overrides are locked until the status goes back to `in_bearbeitung`, and `erstellen` is refused | None |
| 409 | `abrechnung_nicht_erstellt` | `verschickt` needs written invoices | None |
| 409 | `abrechnung_nicht_bereit` | `erstellen` refused: a position still has problems, or the Projekt name lacks three letters for the invoice number | None |
| 409 | `bestaetigung_ungueltig` | MCP write tool: the confirmToken is unknown, expired (5 minutes), already used, or was issued for other arguments, another tool or another admin. Ask for a new preview. Returned as a tool error, not an HTTP status | None |
| 409 | `bereits_registriert` | The Kunde or the login is already linked | None |
| 409 | `konto_existiert` | Invitation refused: the Kunde is linked or Supabase already has a login for the email. The landlord uses "Passwort vergessen" | None |
| 409 | `keine_email` | Invitation refused: the Kunde has no email | None |
| 404 | `unbekannt` | The email has no access to the portal (login code route) | None |
| 429 | `mail_limit` | Supabase refused to send the invitation or login code email (its mail rate limit), or 5 codes went to the same email within an hour | None |
| 429 | `rate_limited` | Rate limit of the route's policy reached (Section 4). The `Retry-After` header gives the seconds to wait. Also answered when Supabase's own sign-in limit stops a password check, then without `Retry-After` | None |
| 500 | `internal` | Unexpected error; details are only in the server log | None |
| 502 | `einladung_fehlgeschlagen` | Supabase answered the invitation with another error | None |
| 502 | `code_fehlgeschlagen` | Supabase could not create the login or send the code email, or did not answer within 10 seconds | None |
| 502 | `passwort_fehlgeschlagen` | Supabase answered the password check or change with another error, or not within 10 seconds | None |
| 502 | `fehlermeldung_fehlgeschlagen` | Resend refused the bug report mail | None |
| 503 | `einladung_nicht_konfiguriert` | Invitations need `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `WEB_URL` on the API | None |
| 503 | `anmeldung_nicht_konfiguriert` | The login code needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on the API | None |
| 503 | `passwort_nicht_konfiguriert` | Password changes need `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on the API | None |
| 503 | `fehlermeldung_nicht_konfiguriert` | Bug reports need `RESEND_API_KEY`, `BUG_REPORT_TO` and `BUG_REPORT_FROM` on the API | None |

## 4. Rate limits

Every request on the API router (`/api/v1` and `/api`) passes one in-process limiter (`apps/api/src/http/rate-limit.ts`, applied in `app.ts`) before authentication. Each client has a token bucket per policy: up to `MAX` requests at once, refilled at `MAX` per window. A client is the verified user id when the bearer token is valid, otherwise the client IP (IPv6 by its /64 prefix). An invalid token counts against the IP. The strict policy charges the IP as well as the user, so several accounts behind one client do not multiply its limit.

| Policy | Routes | Default | Config |
|---|---|---|---|
| strict | `POST /anmeldung/status` (probes for emails), `POST /anmeldung/code` (sends an email), `POST /konto/verknuepfen` (probes for emails), `POST /konto/anmeldung` (writes audit rows), `POST /konto/passwort` (tries a password), `POST /demo/login` (mints tokens), `POST /fehlermeldungen` (sends an email), `POST /admin/kunden/:kundeId/einladen` (sends an email) | 30 per 15 minutes | `RATE_LIMIT_STRICT_MAX`, `RATE_LIMIT_STRICT_WINDOW_SECONDS` |
| docs | `GET /openapi.json`, `GET /docs` | 600 per minute | `RATE_LIMIT_DOCS_MAX`, `RATE_LIMIT_WINDOW_SECONDS` |
| api | Every other path under the prefix, including unknown ones | 300 per minute | `RATE_LIMIT_API_MAX`, `RATE_LIMIT_WINDOW_SECONDS` |
| none | `GET /health` (outside the prefix) | Not limited | |

- Every limited response carries `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset` (seconds until the bucket is full). A refused request gets `429 {"error":"rate_limited"}` and `Retry-After` (seconds). CORS exposes these headers to the web origin.
- `/api` and `/api/v1` share the buckets, and a request is charged once even when it falls through from `/api/v1` to the alias. Paths are matched case-insensitively and without a trailing slash, as Express routes them.
- Memory is bounded: each policy tracks at most `RATE_LIMIT_MAX_KEYS` clients (default 10,000) A timer, and a sweep at the cap, remove buckets that have refilled. If none has, new clients share one overflow bucket until the next sweep. A drained bucket is never evicted, so spraying fresh IPs does not reset a client's own limit.
- The client IP is `req.ip`, which reads `X-Forwarded-For` only as far as `TRUST_PROXY` allows. `TRUST_PROXY` must equal the number of proxies in front of the API (Render: 1, Caddy on the VPS: 1). Set too high, clients spoof their IP with `X-Forwarded-For`; set too low, every client shares the proxy's bucket.
- Each API process limits on its own: with N replicas a client gets up to N times the limit. A global limit belongs at the edge (Caddy, a CDN) or in a shared store such as Redis later; the scaling doc covers that. Load tests from a single client need higher limits in their config.

## 5. Not built yet

- Tenant data: consumption time series. The billing run writes `abrechnung` since 2026-12-07; the Rechnung PDF and sending it are not built.
- File uploads, the invitation email (Supabase's invite email is the plan), BullMQ, Redis.
- An `httpApi` in `apps/web` that replaces the mock.
