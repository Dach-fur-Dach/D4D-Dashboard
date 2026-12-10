# Decisions Log

ADR-style log of decisions that affect architecture, scope, or design and weren't already locked in `ARCHITECTURE.md` / `DESIGN.md`. Newest on top. Append only, never edit or delete a past entry; if a decision changes, add a new entry that supersedes it and link back.

Every entry here should trace back to a GitHub issue labeled `needs-decision` where the discussion happened.

## Template

```
## <short title>
- **Date:** YYYY-MM-DD
- **Status:** Proposed / Decided / Superseded by #<entry>
- **Issue:** #<github issue number>
- **Context:** why this came up
- **Decision:** what was decided
- **Consequences:** what this rules out or requires elsewhere
```

---

## Landlord view simplified: no journey card, no Fragen & Antworten, step 5 only after steps 1 to 4
- **Date:** 2026-12-10
- **Status:** Decided (P1a6 in chat on 2026-12-10, feedback list items 1 to 3, 6 and 7, then "start with PR 1"). Resolves #48 and supersedes "Kunden see the journey step" (2026-11-20) for the Dashboard and the Fragen & Antworten parts of "Onboarding and Dashboard are one page" and "A landlord can own several projects" (2026-11-09)
- **Issue:** #48
- **Context:** The Dashboard showed the 6-step journey (Vertragsstatus) above the onboarding figures, next to the 5-step onboarding stepper on `/meine-daten`, which was confusing. Fragen & Antworten is not a feature D4D offers yet. The stepper showed a pill and "Schritt N" under every step, and "Kundenportal & Abrechnung" could show as done while earlier steps were open.
- **Decision:**
  - `/uebersicht` shows only the onboarding figures (Onboarding, Zähler im Mieterstrom, Abschläge gesamt, Spanne pro Vertrag) and the service cards. The journey card is gone, so #48 is settled: the 5-step onboarding is the only progress a landlord sees. The API still returns `schritt` and `schrittLabel`.
  - `/fragen-antworten`, its navigation item, the floating help button and the chat panel are removed. The FAQ copy stays in `lib/content.ts` for the mock retrieval; the step FAQs under each onboarding step stay. It comes back as its own feature later.
  - `stepState` marks "Kundenportal & Abrechnung" erledigt only when the four steps before are erledigt and the portal is unlocked. This applies to the admin onboarding panel too.
  - The stepper shows a circle and the label per step: check when done, a ring on the next open step.
- **Consequences:** The portal unlock (`portalFreigeschaltet`) itself is unchanged: D4D can still unlock it early, the step just stays open. The mock chat API and `lib/mock/rag.ts` have no UI any more; removing them touches the `Api` contract and is left for a cleanup.

## Claude connection: full admin scope, preview then confirm, Supabase OAuth, audit source
- **Date:** 2026-12-08
- **Status:** Decided (P1a6 in chat on 2026-12-08, second question round: "I basically need this mcp to be able to do it all including creation of new project and things"). Extends the entry below
- **Issue:** None (decided directly with the human)
- **Context:** The first version had six read and four update tools, the existing bearer token and no confirmation step. P1a6 wants Claude to do everything an admin can do in the portal.
- **Decision:**
  - Scope: every admin capability of the portal, including creating Kunden, Projekte, Wohnungen, Zähler, Stromverträge and Belegungen, Mieterwechsel, billing (Zählerstände, Abrechnungslauf, "Abrechnungen erstellen"), deletes, invitations and Kunde email changes. Each tool reuses the service and Zod input of its REST route, with the same refusals.
  - Every write is two calls: the first returns a preview (old and new values) and a short-lived confirmation token bound to the admin, the tool and its exact arguments; only a second call with that token writes. This supersedes "relies on the client asking" and the email exclusion of the entry below, which both stood in for this step.
  - Sign-in through Supabase's OAuth 2.1 server (`docs/MCP.md` option A), proven first on a new, separate Supabase test project with synthetic data, then applied to the real project. Clients: claude.ai web and Claude Desktop (org connector). Claude Code is not required (gap G3 is dropped).
  - D1: the company's Claude plan is Team or Enterprise with a data processing agreement, so real data may be used once sign-in works.
  - D6: migration adds `audit_log.source` (`web` or `claude`); the Protokoll shows it.
  - D7: the plugin with the D4D skill lives in its own repository.
- **Consequences:** The migration needs the usual Supabase rollout. The OAuth spike needs P1a6 to create the test project and turn on its OAuth server; the real project needs the same settings plus our consent page in `apps/web`. A web session token must stop working on `/mcp` once OAuth tokens carry their own audience (gap G1).

## Claude connection: MCP SDK v1 inside the API, admin read and write tools, tenant data allowed
- **Date:** 2026-12-08
- **Status:** Decided (P1a6 in chat on 2026-12-08, in a question round on `docs/MCP.md` Section 10: SDK v1, inside the API, tenant names and addresses allowed, "this mcp should have admin level access to make changes as well"). The sign-in method (D3) was not chosen and stays open
- **Issue:** None (decided directly with the human)
- **Context:** `docs/MCP.md` proposed a remote MCP endpoint for D4D staff and listed decisions D1 to D7. P1a6 asked to start building it.
- **Decision:**
  - `@modelcontextprotocol/sdk` 1.32.2 (v1, works with zod 3) in `apps/api` (D2).
  - The endpoint lives in the API process, mounted on the API router as `POST /api/v1/mcp` (and the deprecated `/api/mcp` alias) instead of a bare `/mcp`, so it shares the API rate limit and `scripts/check-routes.sh` (D4). Off unless `MCP_ENABLED=true`.
  - Admins with aal2 only, through the existing `requireRole("admin")` and Supabase token. No OAuth server yet, so claude.ai connectors cannot sign in until D3 is decided; until then it can be tried with MCP Inspector and a pasted admin token.
  - Read tools: `search_projekte`, `get_projekt`, `list_wohnungen`, `list_zaehler`, `list_vertraege`, `get_change_history`. `list_vertraege` returns Belegungen with tenant names and addresses (D5).
  - Write tools: `update_projekt`, `update_kunde`, `update_zaehler`, `update_stromvertrag`. Each uses the admin Zod input and the service of the matching PATCH route, so it can do no more than the admin web pages and lands in `audit_log` under the admin. `update_kunde` cannot change the email (the landlord's input `kundeSelfUpdateInput`), because the email links a login and landlord text read by Claude could ask for it (security review M2). Write tools are annotated `destructiveHint: true` so clients ask first. No creates, deletes or anonymisation.
  - Tool errors answer like the REST error handler (`errorResponse` in `http/errors.ts`), never with a raw message. Every call logs tool name, outcome and duration, never arguments or results.
- **Consequences:** Tool results with real customer and tenant data go to Anthropic once an admin uses it on the deployed database; D1 (plan and data processing agreement) must be settled before `MCP_ENABLED` is turned on there. Writes have no server-side preview and confirmation step (`docs/MCP.md` Section 7); they rely on Claude clients asking before a tool that is not read-only. The audit log cannot tell a Claude write from a web write (D6).

## Abrechnung: shared readings at period boundaries, contracts without a start date, unknown VAT status
- **Date:** 2026-12-08
- **Status:** Decided (P1a6 in chat on 2026-12-08: "Yes, fix 1 to 4" on the audit findings; the rules below were chosen by the agent and are open to review)
- **Issue:** None (decided directly with the human)
- **Context:** An audit found that billing counted some consumption twice, dropped signed contracts without a start date, erased formula Abschläge when the formula had no inputs, and showed an unanswered Umsatzsteuerpflicht as "Nein".
- **Decision:**
  - A period's start reading is the reading the period before ends on: the earliest reading on or up to 31 days after the day before the start. Only when there is none does it take the latest reading up to 31 days before the start. Two periods that meet (tenant change, year boundary) therefore share one reading and never count the same kWh twice.
  - A signed Mieterstrom contract without a start date becomes a position from 1 January with the problem `vertragsbeginn_fehlt`, which blocks the invoices until the date is set. Unsigned contracts without a start date stay out, as before.
  - "Für alle laufenden Verträge übernehmen" keeps the Abschlag on file when the formula cannot compute one (no consumption or no PV share).
  - `umsatzsteuerpflichtig` is `boolean | null` in the web too. The forms ask with a select ("Bitte wählen", "Ja", "Nein"); null keeps billing readiness open.
- **Consequences:** Positions of earlier years may change their start reading when recalculated; frozen invoices are not touched. `AbrechnungsPosition.vertragVon` can be null.

## Projekt anlegen: one step, starts before Kundenportal, no second building at one address
- **Date:** 2026-12-08
- **Status:** Decided (P1a6 in chat on 2026-12-08: "fix all" on the list of gaps, which named the start status as needing a decision; the choice below was made by the agent and is open to review)
- **Issue:** None (decided directly with the human)
- **Context:** A review of "Projekt anlegen" found that a new Vermieter was saved before the building, so a failed building left a Kunde without one; the API accepted an empty building and any Vertragsstatus; and the same building could be created twice.
- **Decision:**
  - New route `POST /admin/projekte` creates a new Kunde and the first building in one transaction. `POST /admin/kunden/:kundeId/projekte` stays for existing Kunden. The web no longer calls `POST /admin/kunden` from this form.
  - Both routes require `projektname` or `objektStrasse`, as the form already did.
  - A new building starts at Beauftragung, Kickoff Call, Mieterstromverträge or Installation (`VERTRAGSSTATUS_BEI_ANLAGE`). Kundenportal and Jahresabrechnung are set on the Projekt page, because they unlock landlord pages that need meters and contracts.
  - A second building of the same Kunde at the same street and number is refused with 409 `projekt_doppelt`. Case, spaces, dots, hyphens and "Straße" / "Strasse" / "Str." are ignored (`adressSchluessel` in `packages/shared`). PLZ and Ort are not compared.
- **Consequences:** Existing duplicates from the sheet import stay; the check only stops new ones. Changing the address later through `PATCH /projekte/:projektId` is not checked, so a duplicate can still be made there. A real second building at the same street and number (rare) needs a different Hausnummer spelling such as "12 Hinterhaus". No schema change.

## Feedback round: explicit Speichern, apply prices to running contracts, landlords delete unsigned contracts
- **Date:** 2026-12-07
- **Status:** Decided (P1a6 in chat on 2026-12-07 in a question round: new branch after committing the billing work, both schema changes, landlord delete for unsigned contracts, landlord Zählernummer skipped)
- **Issue:** None (team feedback from two testers, decided directly with the human)
- **Context:** Testers reported that readiness checks never turned green, that the onboarding step stayed "offen" after saving, that a status select saved on its own, and asked for a Hutschienenzähler, a tracking number for the hardware, a way to apply new standard prices to existing contracts and a way to delete contracts.
- **Decision:**
  - Five readiness inputs had no form anywhere (Netzbetreiber, Messstellenbetreiber, Startdatum, Reststromanbieter and Tarif, Unterschriebener Auftrag). The admin Projekt page gets the panel "Netz, Messung und Reststrom" for them, through the existing admin `PATCH /projekte/:projektId`. Every save on that page reloads the checklist, and the checklist lists open points first with the fulfilled ones folded.
  - Contract and installation status selects keep a draft and save only with "Speichern". The onboarding step re-reads its contracts after every save in step 3 and shows "Noch zu erledigen" with what keeps the step open.
  - Saving the standard conditions offers "Für alle laufenden Verträge übernehmen" (off by default). New route `POST /projekte/:projektId/konditionen/uebernehmen` (kunde and admin) copies the prices into every running contract without `preiseAbweichend`, signed ones included, and recalculates each Abschlag not typed by hand. This supersedes "changing the standard conditions alone never touches a contract" of the 2026-12-03 entry only when the user asks for it.
  - `DELETE /projekte/:projektId/stromvertraege/:vertragId` is open to kunden for contracts that are not `unterschrieben` (409 `vertrag_unterschrieben` otherwise). So the rule holds, a kunde can no longer change the status of a signed contract either (same 409); only an admin sets it back. Admins may delete any contract without invoices, as before.
  - Migration `0008`: `hutschiene` in `zaehler_bauart`, `projekt.installation_sendungsnummer` (admin writes, kunde reads).
- **Consequences:** `0008` must be applied on Supabase before the API code goes live. Landlords still cannot set the D4D Zählernummer (2026-11-20 entry stands). The invoice fields the testers listed (Abrechnungszeitraum, Anfangs- and Endzählerstand, Verbrauch, geschätzter Jahresverbrauch, PV-Anteil, Reststromanteil) belong to the Rechnung PDF of the billing run's second PR. The link to the Zählerfreunde site waits for the URL.

## Billing as an editable sheet per landlord, red, yellow and green cells
- **Date:** 2026-12-07
- **Status:** Decided (approved by P1a6 in chat on 2026-12-07 after a whiteboard sketch, in a question round). Changes the page layout of "Admin billing run modelled on the Abrechnungen sheets" (same day)
- **Issue:** None (decided directly with the human)
- **Context:** The first version listed Projekte per year and opened a detail page with a positions table. P1a6 wants it to work like the Excel sheet: landlord first, a fold-out per year, rows and columns that can be edited in place, and colours that show what is missing.
- **Decision:**
  - `/admin/abrechnung` shows readiness for billing per landlord, with a chip per year. `/admin/abrechnung/vermieter/[kundeId]` lists the landlord's buildings, each with one fold-out per year holding the sheet. The per-Projekt detail route is removed.
  - Every input is edited in its cell and saved through the existing routes: readings, Autarkie and paid Abschläge, contract status, dates, prices (marked as deviating), Grundgebühr and Abschlag (marked manual), tenant names, meter name and number. A row can be added (meter, Belegung, contract waiting for signature) and a contract deleted.
  - New route `DELETE /api/projekte/:projektId/stromvertraege/:vertragId` (admin, Projekt guard, audited). A contract with written invoices cannot be deleted (409 `in_use`). The meter and the Belegung stay.
  - Cells are red when the bill needs a missing value, yellow when a value is present but worth a check (contract not signed, reading not on the boundary date), green when complete. This is an exception to the DESIGN rule (2026-12-03) that missing data is grey, for this admin sheet only.
  - `AbrechnungKopf` carries the landlord's `kundeId` for the grouping. Admin responses only.
- **Consequences:** No schema change. Deleting a row leaves the meter without a contract; it disappears from the sheet and stays on the Projekt page. The sheet scrolls sideways on small screens.

## Admin billing run modelled on the Abrechnungen sheets
- **Date:** 2026-12-07
- **Status:** Decided (approved by P1a6 in chat on 2026-12-07 in two question rounds, including the schema change and the formulas)
- **Issue:** None (decided directly with the human)
- **Context:** D4D runs the yearly Mieterstrom billing in the Google Sheets "Abrechnungen 2025" and "Abrechnungen 2026" (one row per Projekt, a "Mieter Daten" tab per Projekt with readings, consumption, PV / Netz split, costs, Saldo and new Abschlag). P1a6 wants the same in the admin portal: UI, API and schema.
- **Decision:**
  - Own admin navigation item "Abrechnung" with a year selector and one row per Projekt; a Projekt opens its per-contract calculation. Admins only (`requireRole("admin")` plus the Projekt guard).
  - Migration `0007`: `zaehlerstand` (one reading per Zähler and day, manual or CSV import), `abrechnungslauf` (status, default Autarkie, Notiz, To-do per Projekt and year), `abrechnungslauf_zaehler` (Autarkie and paid Abschläge per Zähler when they differ), and on `abrechnung` the link to the run plus the inputs and cost lines.
  - Formulas from the sheet, once in `packages/shared` (`berechneAbrechnungsposition`): Monate = days left in the first month / its days + full months + the last month's share (a full year is 12); Hochgerechnet = Verbrauch × 12 / Monate; PV = Verbrauch × Autarkie, Netz = the rest; Kosten = PV × PV-Arbeitspreis + Netz × Reststrompreis + Monate × Grundgebühr; Abschläge = monthly Abschlag × number paid; Saldo = Abschläge − Kosten (positive is a Gutschrift); Neuer Abschlag = the existing `berechneAbschlag` on the projected consumption.
  - Differences from the sheet, accepted: cost lines are rounded to cents before they are added (one cent off in places); the new Abschlag is rounded up to whole euros like every Abschlag (38 instead of 37,33); the number of paid Abschläge defaults to the calendar months the period touches instead of a typed number, and can be overridden per Zähler.
  - A contract counts from its `von` (signed or not) and is clipped to the year; only Mieterstrom meters are billed. Readings count within 31 days before the start and after the end. Where PV and Reststrom cost the same (Mischpreis), the Autarkie defaults to 100 %.
  - Status `offen`, `in_bearbeitung`, `erstellt`, `verschickt`. Only "Abrechnungen erstellen" sets `erstellt`, once every position is free of open points; it writes one `abrechnung` row per position with the number `AR-YYYY-XXX-ZZZZ-NNN` (sequence across all Projekte, under an advisory lock) and locks Autarkie and overrides. Back to `in_bearbeitung` (never `offen`) allows a correction run with the next number.
  - Landlords (`GET /projekte/:projektId/abrechnungen`) see imported invoices and those of a `verschickt` run, only the newest number of a corrected invoice, and none of the run's inputs or cost lines. Admins see every row.
  - CSV template "Zählernummer;Datum;Zählerstand", parsed in the browser, matched by D4D or old meter number ignoring spaces and case, at most 500 rows per request (the 100 kB body limit).
  - The Rechnung PDF per Mieter (issued in the landlord's name, sent by D4D) and sending follow in a second PR, which needs a PDF dependency approved first.
- **Consequences:** `0007` must be applied on Supabase before the API code that uses it goes live (`docs/DATABASE.md` Section 10). Invoices imported from the sheet keep the new columns empty and have no run. The sheet's "Verantwortlich" and Herkunftsnachweis columns are not modelled. Readings are not locked after `erstellt`; the written invoice rows keep their own numbers.

## Read auth.users through two database functions, not direct grants
- **Date:** 2026-12-04
- **Status:** Decided (P1a6 agreed in chat on 2026-12-04 to build the function version after the direct grant failed)
- **Issue:** None (decided directly with the human)
- **Context:** The email-first login reads `auth.users` as the API role `d4d_api`. On the deployed Supabase project that returned 500: `d4d_api` lacked `USAGE` on the `auth` schema and `postgres` cannot grant it (the grant succeeds without effect). Granting `SELECT` on `encrypted_password` would also have let the API role read every password hash.
- **Decision:** Migration `0006` adds `public.anmelde_login(text)` (id, has-password flag and role of a login by email) and `public.login_confirmed_email(uuid)` (confirmed email of a login), both `SECURITY DEFINER` with an empty `search_path`, executable only by `d4d_api`. `anmeldung.ts` and `linkKundeByEmail` call them. The Drizzle `authUsers` table stays for foreign keys only.
- **Consequences:** `d4d_api` needs nothing on the `auth` schema and never sees the hash. Account linking, which read `auth.users` directly, had the same missing permission and is fixed by the same change. New reads of `auth.users` must go through a function of this kind. Direct column grants made while debugging should be revoked (`docs/RUNBOOK.md` 7.1a).

## Email-first login with an emailed code for the first login and forgotten passwords
- **Date:** 2026-12-04
- **Status:** Decided (approved by P1a6 in chat on 2026-12-04, in a question round). Supersedes "Emailed code before setting the password, mock build first" (2026-12-03) and the invite and reset link parts of "Invitations, password links and password change through Supabase Auth" (2026-11-26)
- **Issue:** None (decided directly with the human)
- **Context:** P1a6 wants the landlord login to start with the email, check it against the database, and then ask for the password. A landlord signing in for the first time confirms the email with a code, sets a password, and from then on only needs email and password.
- **Decision:**
  - `/login` asks for the email first. `POST /api/anmeldung/status` (public) answers `passwort`, `erstanmeldung` or `unbekannt`. A login with a password is `passwort`. A Kunde whose email matches and who has no password is `erstanmeldung`. Anything else, including an admin without a password, is `unbekannt`.
  - The status reveals whether an email belongs to a customer. P1a6 accepted this for better usability. It is limited by the strict rate limit (30 per 15 minutes per IP) and by 5 codes per email and hour.
  - First login and "Passwort vergessen?" use the same path. `POST /api/anmeldung/code` (public) creates a confirmed Supabase login without a password for a first-time Kunde (service role key, admin API) and asks Supabase to email a six-digit code (`/auth/v1/otp`, `create_user: false`). The web checks the code with `verifyOtp`, sets the password with `updateUser` and links the login to the Kunde with the existing `POST /konto/verknuepfen`.
  - Landlords sign in with email and password only. Only admins add a TOTP code, as before. An admin who forgets the password gets an aal1 session from the code and still needs TOTP for every admin route.
  - The invite and reset links to `/passwort-setzen` and the pages `/passwort-setzen` and `/passwort-vergessen` are removed. The admin "Einladen" button sends a Supabase notice that points at `/login` and sets nothing.
  - No schema change, no new dependency. `auth.users.encrypted_password` is declared in the Drizzle schema of the Supabase-owned table and only read as "is a password set". The local test stand-in table gained the column.
  - The mock build follows the same flow (code simulated, shown as a demo hint). The mock Google button on `/login` is removed.
- **Consequences:** Supabase needs the six-digit code in the Magic Link template, a 10 minute OTP expiry and custom SMTP before real landlords sign in (`docs/RUNBOOK.md` Section 7). A code request creates an auth user without a password for a Kunde, which cannot sign in without a fresh code. The code proves the inbox only, so it is not a second factor. Mock `/registrieren` and `register()` still accept the old invitation token if typed by hand.

## Emailed code before setting the password, mock build first
- **Date:** 2026-12-03
- **Status:** Decided for the mock build; the real Supabase flow is open
- **Issue:** None (decided directly with the human)
- **Context:** P1a6 wants the invite and reset link on `/passwort-setzen` to ask for a code that D4D sends, so a landlord can only set a password after verification. The demo runs on the local mock build.
- **Decision:** In mock mode, opening the link emails a six-digit code (simulated, shown as a demo hint). The code expires after 10 minutes or 5 wrong tries and can be sent again. The password form appears only after the code is verified, and `setPassword` refuses without it. Normal sign-ins are unchanged. The `Api` contract carries `codeRequired`; the http client returns `false`, so the Supabase flow of the 2026-11-26 entry is unchanged.
- **Consequences:** The real flow does not have the code step yet. Because the link itself arrives by email, an emailed code checks the same inbox and is not a second factor; a real version (Supabase email OTP, or SMS with phone numbers and a provider) needs its own decision. DESIGN.md Section 6 should list the code step once the design is settled.

## Contracts per Zähler, Belegung history, standard conditions copied, Abschlag formula
- **Date:** 2026-12-03
- **Status:** Decided (approved by P1a6 in chat on 2026-12-03, including the schema change)
- **Issue:** None for the model (decided directly with the human). Merging the journey and the onboarding: #48
- **Context:** The onboarding rebuild follows the existing D4D onboarding flow (`app.dachfuerdach.de/onboarding`, read as reference only) in five steps. Its steps 2 and 3 need contracts per meter, a contract before the tenant is known, an owner contract for the Allgemeinstrom, and a monthly Abschlag per contract. The schema had one contract per Wohnung with the tenant's name on the contract and one `abschlag_default` per building.
- **Decision:**
  - A `stromvertrag` belongs to a `zaehler` (one open contract per Zähler, no overlapping periods). `startdatum` and `enddatum` are renamed `von` and `bis`. A contract has a `status`: `nicht_erstellt`, `wartet_auf_unterschrift`, `unterschrieben`.
  - The tenant moves to a new table `belegung` per Zähler, with history: a Mieterwechsel ends one Belegung and starts the next, nothing is deleted. A contract points at the Belegung of its own Zähler, or at none for a contract with the owner. Erasure anonymises the Belegung.
  - A `zaehler` gets a `bezeichnung` (required, the landlord's own label) and a `mieterstrom` flag (default true; false for PV-Erzeugung and Summenzähler).
  - The Projekt's prices are standard conditions. A new contract copies them, never references them; `preise_abweichend` marks a contract whose prices differ. `projekt.abschlag_default` is removed: the Projekt shows at most the sum or range of its contracts' Abschläge.
  - Abschlag formula (EUR per month): `Abschlag = ceil(Grundgebühr + Verbrauch_kWh_pro_Jahr × (pvAnteil × PV-Arbeitspreis + (1 − pvAnteil) × Reststrompreis) / 12)`, prices in EUR/kWh, rounded up to whole euros after rounding to cents. Implemented once as `berechneAbschlag` in `packages/shared`. `pvAnteil` is `projekt.pv_anteil_prognose` (0 to 1), set by admins only. The Abschlag is prefilled from the formula and stays editable per contract; `abschlag_manuell` records a hand-edited amount, which a recalculation must not overwrite.
  - The readiness check "Preise und Abschlag" passes when the standard conditions are set and every Mieterstrom Zähler has a running contract with an Abschlag.
  - The onboarding has five steps (`ONBOARDING_STEPS`: Basisdaten eingeben, Zähler erfassen, Mieterstromverträge aufsetzen, Installation durchführen, Kundenportal & Abrechnung). Their state is derived (`stepState`), never stored. The six-step journey (`vertragsstatus`, Dashboard stepper) stays separate for now. Whether to merge the two is still to be decided in #48.
  - Installation state lives on the Projekt: `installation_termin`, `installation_todos` (keys of `INSTALLATION_TODOS`), `installation_gemeldet_at` and `installation_status` (set by D4D).
  - Contract template and cover letter downloads are placeholders for now.
  - Who may change what (from the brief, item 4, and the security review): kunden may edit the standard conditions (PV-Arbeitspreis, Reststrompreis, Grundgebühr) and, per contract, the status, the dates, the estimated consumption, the prices behind "Abweichende Preise" and the Abschlag. Only admins set `pv_anteil_prognose`, `installation_status`, `service_modell`, `zaehler.art`, `zaehler.wohnung_id`, the D4D Zählernummer and the MeLo. Kunden read `pv_anteil_prognose` because the contract editor computes the Abschlag in the browser.
- **Consequences:** Migration `0005_vertrag_je_zaehler` moves every existing contract to the meter of its Wohnung (creating an Unterzähler where a Wohnung had none), copies each tenant into a Belegung, and copies `abschlag_default` into open contracts without an Abschlag (not flagged `abschlag_manuell`, so the formula replaces it once a consumption is entered; Abschläge already on a contract are flagged), and marks existing contracts `unterschrieben` only when they have a start date (otherwise `wartet_auf_unterschrift`). The API code and `0005` must deploy together. The one-time sheet import writes the `0004` shape and must run before `0005`. The web mock and HTTP clients implement the new `Api` methods in a follow-up; until then they fail with "noch nicht verfügbar", and the Mieter section in HTTP mode saves meter fields only. `docs/DATABASE.md` describes the model and the data moves.

## Invitations, password links and password change through Supabase Auth, sign-ins in the audit log
- **Date:** 2026-11-26
- **Status:** Decided (approval given by P1a6 in chat on 2026-11-26; P1a6 confirms at review before `backend/dev-testing` merges into `dev`)
- **Issue:** None (decided directly with the human)
- **Context:** Landlords had no way to get a login (sign-ups are off, the 2026-11-17 entry dropped the invitation table) and nobody could reset or change a password. The branch `backend/dev-testing` carries this work from `backend/invite-password-flow`, `backend/change-log-signins` and `backend/abrechnung-readiness`. A security review found that it contained a migration, a service-role-key path and a middleware change without a recorded approval, and that the current-password check on `/konto` ran only in the browser.
- **Decision:**
  - Migration `0004_audit_sign_in` adds `anmeldung` to `audit_entitaet` and `anmelden` to `audit_aktion`. `POST /konto/anmeldung` records one sign-in per user per 30 minutes.
  - The API holds `SUPABASE_SERVICE_ROLE_KEY` (server only, `docs/RUNBOOK.md` 7.1) and calls the Supabase Auth admin API with `fetch`, no new dependency. `POST /admin/kunden/:kundeId/einladen` sends a Supabase invitation to the Kunde's stored email; the body carries nothing.
  - Invitation and reset emails link to `/passwort-setzen?token_hash=...&type=...`, which the web exchanges with `verifyOtp`, then sets the password with `updateUser`. `/passwort-setzen` and `/passwort-vergessen` are public in `apps/web/src/middleware.ts`; `/konto` needs a session and, for admins, MFA.
  - Changing a known password goes through `POST /konto/passwort`. The API checks the current password with a Supabase password sign-in for the token's email, ends that session, sets the new password through the admin API and writes an audit row (`anmeldung`, `aendern`, `["passwort"]`). This replaces the browser-only check, which a stolen session token could skip by calling `updateUser` itself.
  - "Secure password change" is turned on in Supabase (supersedes the earlier runbook advice to keep it off), with the "Password changed" notification where available.
- **Consequences:** Every password check counts against Supabase's sign-in rate limit for the API's IP address, shared by all users. A password change does not end the user's other sessions. If "Secure password change" turns out to block `/passwort-setzen` after `verifyOtp`, it goes back off and the gap is recorded in `docs/THREAT-MODEL.md`. The session log entries for the three source branches are written by the orchestrating session, not in this entry.

## Kunden see the journey step, not the Vertragsstatus
- **Date:** 2026-11-20
- **Status:** Decided
- **Issue:** #36 (option A, chosen by the backend roadmap coordinator under P1a6's delegation)
- **Context:** `GET /projekte` and `GET` and `PATCH /projekte/:projektId` returned the full `projekt` row to kunden, including `vertragsstatus` and the contract and metering fields that `docs/ARCHITECTURE.md` lists as hidden (threat model O4). The kunde Dashboard stepper ("Schritt N von 6") and the portal lock need some of that information.
- **Decision:**
  - Kunden get an allowlisted kunde view (`toKundeProjekt` in `apps/api/src/services/projekt.ts`). It leaves out `vertragsstatus`, `strompreismodell`, `serviceModell`, `unterschriftAuftrag`, `messstellenbetreiber`, `gatewayTyp` and `gatewaySeriennummer`, and adds `schritt`, `schrittLabel` and `portalFreigeschaltet`.
  - The journey step is shown on purpose: the Dashboard has shown it since 2026-11-09 and the FAQ tells kunden that D4D sets it. What stays hidden is the internal enum value and any future internal status.
  - Mapping, held in a `Record` over the enum so a new status does not compile until it is mapped:

    | Vertragsstatus | schritt | schrittLabel | portalFreigeschaltet |
    |---|---|---|---|
    | `beauftragung` | 1 | Beauftragung | false |
    | `kickoff` | 2 | Kickoff Call | false |
    | `mieterstromvertraege` | 3 | Mieterstromverträge | false |
    | `installation` | 4 | Installation | false |
    | `kundenportal` | 5 | Kundenportal | true |
    | `jahresabrechnung` | 6 | Jahresabrechnung | true |
    | NULL (import gap) | null | null | false |

    Today every status is a journey step, so no status maps to a neighbour. A later admin-only or terminal status maps to the nearest kunde step or to null, recorded in this table.
  - Admins keep the full row.
- **Consequences:** `docs/ARCHITECTURE.md` Section 2 now says kunden see the journey step. The web gates the portal on `portalFreigeschaltet`, not on a status it derives. Test: `every Vertragsstatus maps to one kunde step, and only Kundenportal and later unlock` in `apps/api/test/api.test.ts`.

## Kunden cannot set the D4D Zählernummer or the MeLo
- **Date:** 2026-11-20
- **Status:** Decided
- **Issue:** #15 (decision delegated by P1a6 to the backend roadmap coordinator in #36)
- **Context:** `zaehler_d4d_nummer_key` and `zaehler_melo_key` are unique across all landlords. A kunde could set both on their own Zähler and read `409 conflict` for a value another landlord uses, `201` for an unused one: an existence probe, like the email probe that removed `email` from `kundeSelfUpdateInput`.
- **Decision:** The kunde shapes of `POST` and `PATCH /projekte/:projektId/zaehler` leave out `zaehlernummerD4d` and `melo` (`zaehlerKundeCreateInput`, `zaehlerKundeUpdateInput` in `apps/api/src/validation/inputs.ts`); `.strict()` answers `400` whether the value is used or not. Admins keep both fields. Kunden still read both and still set the old Zählernummer, MaLo and the other fields. No schema change. The web sends a landlord's new meter number as the old Zählernummer and shows the D4D number read-only.
- **Consequences:** D4D staff enter D4D numbers and MeLos. Scoping the uniqueness per Projekt (a schema change) stays possible later if landlords should enter them again. The authz matrix case "existence probes through unique values" now runs as a normal test.

## API versioned under /api/v1, OpenAPI generated from Zod, docs page served by the API
- **Date:** 2026-11-20
- **Status:** Decided
- **Issue:** #18
- **Context:** The API should serve more clients than the web app. That needs a stable versioned prefix, a machine-readable contract, paginated lists that can grow, and a list of every error code. The deployed web app calls `/api/...` and `dev` deploys on merge.
- **Decision:**
  - The same Express router answers under `/api/v1` and under `/api`. `/api` is a deprecated alias with a removal plan in `docs/API.md` Section 2; the web client moves to `/api/v1` in its own PR.
  - The OpenAPI 3.1 document is generated at startup from the Zod request schemas with `@asteasolutions/zod-to-openapi` 7.3.4 (zod 3 line; approved in #18). Response rows are described by name, not column by column.
  - The API serves `GET /api/openapi.json` and a static Swagger UI page at `GET /api/docs`, both public. This is the one HTML page the API serves: no server dependency, Swagger UI from cdnjs pinned with subresource integrity, a CSP on that route only.
  - The admin Projekt list and the audit log page with `limit` and an opaque keyset `cursor`. Without either parameter they keep their old array response, so no client breaks.
  - `docs/API.md` Section 3 is the error-code catalogue; a test fails when `src/` returns a code missing there.
- **Consequences:** `docs/ARCHITECTURE.md` names both prefixes. The authz matrix runs every route under both prefixes. The docs routes stay public on every deployment, including the one with real data: the public web bundle already contains every route path, the document holds no data, and every route keeps its own guard, which the authz matrix checks. Restricting them would hide nothing new and would block other clients from reading the contract. Revisit if the document starts to carry example values from real rows or routes the web app does not call (threat model O11, closed). Other list routes and `/admin/uebersicht` are not paginated yet.

## Backend stack justified: Express 5, Drizzle, Zod
- **Date:** 2026-11-20
- **Status:** Decided (records the existing choice, no change)
- **Issue:** #9
- **Context:** Express, Drizzle and Zod were locked in earlier entries ("Backend is an Express API", 2026-11-09; "Schema v1.1 and the first Express API", 2026-11-16) without a written comparison. The backend roadmap needs the reasons on record before more code builds on them.
- **Decision:** Keep Express 5 for HTTP, Drizzle for database access and Zod for validation. Compared on six criteria:

  | Criterion | Express 5 (chosen) | Fastify | NestJS | Hono |
  |---|---|---|---|---|
  | Team familiarity | Most widely known Node framework; plain functions and middleware | Similar routing, own plugin and encapsulation model to learn | Decorators, modules and DI on top of Express or Fastify: most to learn | Small API, but the team moved away from it on 2026-11-16 |
  | Ecosystem | Largest, but we use almost none of it (`docs/DEPENDENCIES.md` lists `cors`, `helmet`, `morgan` and `express-rate-limit` as replaced by our own code) | Good, official plugins | Large, opinionated | Smaller, edge oriented |
  | Performance vs. 300 RPS at p95 < 200 ms | Lower raw throughput than Fastify in benchmarks, but one process serves far more than 300 simple RPS. The budget is spent in the database: about 34 ms per round trip to Supabase (2026-11-18 entry), so Redis caching decides the target, not the framework | Fastest of the four | Express or Fastify speed plus DI overhead | Fast, built for edge runtimes |
  | Type safety | `req.principal`, `req.claims` and `req.projektId` are typed through a global augmentation (`apps/api/src/auth/principal.ts`); bodies are typed by Zod `parse` at the route | Strong with type providers | Strong with DTO classes | Strong, inferred routes |
  | Lock-in | Low: routers are thin, logic sits in `services/` and takes a `Db`, not a request | Low | High: modules, decorators and DI shape every file | Low |
  | Testability with `createApp(config, db, verifyToken)` | `apps/api/src/app.ts` builds the app from injected config, database and token verifier; `apps/api/test/api.test.ts` runs it on a real port against a throwaway Postgres with `node:test` and `fetch` | Same pattern plus `inject()` | Needs its testing module | Same pattern plus `app.request()` |

  Express 5 also forwards errors thrown in async handlers to `errorHandler` (`apps/api/src/http/errors.ts`) without a wrapper, which the guards in `apps/api/src/http/guards.ts` rely on.

  **Drizzle vs. Prisma:** Drizzle schema files in TypeScript are the source of truth and generate plain SQL migrations (`apps/api/drizzle/`) that can be read, reviewed and extended by hand (`0001_hardening.sql` adds RLS, revokes and triggers). Queries stay close to SQL (`.for("update")` in `services/kunde.ts`, subselects in `services/projekt.ts`). No code generation step and no separate query engine. Prisma has a larger community and a friendlier schema language, but hand-written hardening SQL fits worse into its migration flow and its client is heavier.

  **Zod vs. class-validator and Valibot:** class-validator needs classes and decorators and belongs to the NestJS style (dropped on 2026-11-09). Valibot has a smaller bundle, which matters in browsers but not on the server. Zod is already used in `packages/shared` and the web app, validates the environment (`apps/api/src/config.ts`) and token claims (`apps/api/src/auth/token.ts`) as well as request bodies (`apps/api/src/validation/inputs.ts`), and `.strict()` rejects unknown keys.
- **Consequences:** Fastify stays the fallback if a k6 run shows the framework, not the database, limits throughput; routes would need porting, services would not. The performance statement above is an estimate: no k6 run exists yet. NestJS-style DI is not introduced; dependencies are passed explicitly through `Deps` (`apps/api/src/deps.ts`).

## Authorship trailer is Authored-By, no AI attribution anywhere
- **Date:** 2026-11-20
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** AI-driven commits ended with `Co-Authored-By: P1a6` (entry "Co-author trailer is the GitHub username only", 2026-11-17). The human wants `Authored-By: P1a6` instead, and no mention of the AI tool in commits, merge commits, PR titles or bodies, or branch names.
- **Decision:** The trailer is `Authored-By: <GitHub username>`. The commit-msg hook (`scripts/check-commit-message.sh`) requires it for Claude Code commits and rejects `Co-Authored-By`. `scripts/check-pr.sh` accepts either form, so PRs opened before today still pass after a rebase. `AGENTS.md` Section 10 and 11, the session-start hook and the PR template match. Commits stay atomic per logical change, not per file. Supersedes the trailer form of the 2026-11-17 entry.
- **Consequences:** Commits made before this change keep `Co-Authored-By`. Branches cut from `dev` before this merges still run the old hook, so their new commits need `Co-Authored-By` until they rebase. The `ai-docs/` entry and `AI_LOGS.md` row still name the AI tool (`AGENTS.md` Section 8).

## Dev deployment: API on Render, web on Vercel, built from the dev branch
- **Date:** 2026-11-18
- **Status:** Decided
- **Issue:** #5
- **Context:** The human wants the current `dev` branch online for the team. The locked hosting decision (`AGENTS.md` Section 5, `docs/ARCHITECTURE.md` Section 2, "Backend is an Express API" entry of 2026-11-09) is a Hetzner VPS with Docker Compose behind Nginx/Caddy, which does not exist yet.
- **Decision:**
  - `apps/api` runs as a Render Web Service that tracks `dev`. Root directory is the repo root (npm workspaces, needs `packages/shared`). Build: `npm ci --include=dev`. Start: `cd apps/api && npx tsx src/server.ts`, because `npm start` needs a `.env` file that Render does not have. Health check `/health`. Env: `NODE_ENV=production`, `DATABASE_URL`, `SUPABASE_JWKS_URL`, `SUPABASE_JWT_ISSUER`, `DEMO_LOGINS=false`, `TRUST_PROXY=1`, `WEB_ORIGIN` set to the Vercel production URL.
  - `apps/web` runs on Vercel with root directory `apps/web` and production branch `dev`. Env: `NEXT_PUBLIC_API_MODE=http`, `NEXT_PUBLIC_API_URL` (Render URL without `/api`), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
  - Deploys come straight from `dev`. No deploy branch and no repository change were needed.
  - This covers the `dev` deployment. Whether production also leaves Hetzner is open in #5. Until then the Hetzner rows in `AGENTS.md` and `ARCHITECTURE.md` stay as they are.
- **Consequences:** Every merge into `dev` deploys to a public URL, so `dev` must stay deployable. Real customer data in Supabase is reachable through this deployment behind Supabase login and admin TOTP, so the open items of the 2026-11-18 sheet import log (admin TOTP, public sign-ups off, readable routing cookie, `vertragsstatus` for kunden) now matter for a live system. CORS allows one origin, so Vercel preview deployments cannot call the API. The in-memory rate limit holds only with one API instance. Render's free tier sleeps when idle. Redis, the BullMQ worker and invoice PDFs on a Docker volume have no place in this setup yet. Render and Vercel should run in an EU region near Supabase (eu-west-1).

## Supabase sign-in wired into the web app, admin overview loads in one request
- **Date:** 2026-11-18
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** After the import, the human wanted to sign in locally against the hosted Supabase data before deploying for the team. The web app only had demo logins, and the admin overview made about 395 API calls per load (five per Projekt), several seconds against Supabase at ~34 ms per database round trip.
- **Decision:**
  - The web app signs in through Supabase (email and password) with `@supabase/supabase-js` when `NEXT_PUBLIC_SUPABASE_URL` and the publishable key are set. Admins set up TOTP on first sign-in (QR code) and enter a code afterwards; the API keeps requiring aal2 for admins. A landlord's first sign-in links the account through `POST /api/konto/verknuepfen`. Without a Supabase URL the local demo logins remain. Google sign-in and invitations stay unbuilt.
  - The API verifies Supabase tokens with the project's JWKS (ES256). Demo logins are off whenever the API points at Supabase.
  - `GET /api/admin/uebersicht` returns all rows the admin overview needs in one response (five queries). The web builds the list with the same mapping as the detail page.
  - Vertragsstatus, Kunde name and email and Zähler art are nullable in the web types. A missing Vertragsstatus shows as not set and keeps the portal locked. The "Weitere Zähler" form only shows and only deletes meters with a known art.
- **Consequences:** Every admin needs a Supabase account with password and TOTP. Caching the role lookup and moving the API next to the database (Supabase is in eu-west-1) are open performance options for the deployment.

## Real data import from the schema sheet, gaps allowed as NULL
- **Date:** 2026-11-18
- **Status:** Decided
- **Issue:** None (decided directly with the human, in a question round)
- **Context:** The human wants the data of the Google Sheet "D4D Portal DB Schema" in Supabase. The sheet holds real landlord and tenant data, many empty fields, enum values in free text, and most buildings twice (main tabs and `ZF_` tabs, with different flat labels).
- **Decision:**
  - Real customer data is imported. This supersedes "seeded synthetic data only" of the "Prototype scope" entry (2026-11-09) for this import. The data and generated SQL stay outside the repository.
  - Missing values stay NULL and are fixed later from the dashboard. Migration `0002_relax_for_import` makes the columns listed in `docs/DATABASE.md` Section 2 nullable and replaces the all-or-nothing address rule with per-part checks. Format checks still apply to set values. Invoice numbers may contain umlauts.
  - Supabase generates all ids. The sheet ids only link rows during the import.
  - Repeated rows are imported once: same object address (street spelling normalized, town ignored), the owners of those buildings, same flat label, reviewed flat pairs, same D4D meter number, identical rows, one Unterzähler per flat. Main tabs win, the `ZF_` row only fills empty fields; every lost value is reported. Repeated rows are marked red in the sheet.
  - Flat pairs are proposed by a heuristic and reviewed by the human. Pairs by flat number alone are accepted. Flats without a partner are imported separately and cleaned up in the dashboard.
  - The import is a SQL script run once in the Supabase SQL Editor. It refuses to run on an outdated schema or a non-empty `kunde` table.
- **Consequences:** Some buildings show flats twice until they are cleaned up in the dashboard. `abrechnung` has no edit route, so its gaps cannot be fixed in the dashboard yet. The web http client does not handle the new NULLs yet. Unmapped free text (meter kinds like Garten or Ladestation, device names in `bauart`, operator names in `messstellenbetreiber`) is lost from the database and only kept in the sheet and the import report.

## Final database design: 8 tables, login linked by verified email
- **Date:** 2026-11-17
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** The human named the "D4D Portal DB Schema: Context Handover" doc (2026-11-16) as the final database design. It has 8 tables and drops `einladung`, `projekt_intern` and `projekt_dokument`, which the draft schema had.
- **Decision:** The schema is `profile`, `kunde`, `audit_log`, `projekt`, `wohnung`, `zaehler`, `stromvertrag` and `abrechnung`. The migrations were regenerated and the hardening migration trimmed to match, because nothing was applied yet. Without an invitation table, the first sign-in of a landlord links the Supabase user to the Kunde with the same verified email (`POST /api/konto/verknuepfen`), once, and creates the `kunde` profile. The admin internal note, the D4D fees and the Reststromtarif upload are removed for now. Enums stay as in `enums.ts` (a superset of the doc's examples). Supersedes the table list and the invitation parts of the "Database schema v1" entry.
- **Consequences:** The web `Api` contract still has invitations and the internal note. The http client reports them as not available locally, and the mock keeps them until the frontend changes. The doc's unnamed new `stromvertrag` field is not in the schema yet. Supabase must have "Confirm email" on, because the API trusts the token email. Whether `abrechnung` goes into the audit enum and how part-months are counted stay open in the doc.

## Co-author trailer is the GitHub username only
- **Date:** 2026-11-17
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** AI-driven commits carried `Co-Authored-By: P1a6 (Claude Code)`. The human wants no tool name and no AI co-author line in commits.
- **Decision:** The trailer is `Co-Authored-By: <GitHub username>`, nothing else. Tools must not add their own attribution trailer. The tool that did the work is recorded in the `ai-docs/` entry instead. `scripts/check-commit-message.sh`, `scripts/check-pr.sh`, the session-start hook and `AGENTS.md` Section 10 match this.
- **Consequences:** The old `(Tool)` form now fails the commit-msg hook and CI. Commits made before this change keep the old form.

## Schema v1.1 and the first Express API: no Termine or chat, Abrechnung results only, demo logins
- **Date:** 2026-11-16
- **Status:** Decided
- **Issue:** None (decided directly with the human, in a question round)
- **Context:** The schema handover of 2026-11-16 added `abrechnung` and marked `termin` and `team_mitglied` as not built. Bookings move to Calendly and the chat assistant was dropped. The backend had to move from the Hono skeleton to Express.
- **Decision:**
  - `termin`, `team_mitglied` and `chat_nachricht` are removed. Schema v1 had never been applied, so `0000_core_schema.sql` was regenerated instead of adding a drop migration. `audit_entitaet` gained `projekt_intern`, `wohnung` and `einladung`.
  - `abrechnung` stores results only, exactly as in the handover. Line items, a net/gross split and the part-month rule for `verbrauch_hochgerechnet_kwh` are deferred to the billing run. The API only reads it for now; tenant data comes later.
  - The API verifies Supabase JWTs with `jose` (JWKS or HS256) and reads the role from `profile`. Three seeded demo logins (admin, Müller, Berger) mint local HS256 tokens when `DEMO_LOGINS=true`; the config refuses that in production. The final login is Supabase with email and Google.
  - Routes are REST per resource on the new tables (`docs/API.md`). The web app keeps its mock and old shared types until it is wired to the API.
  - Dependencies are kept minimal and listed in `docs/DEPENDENCIES.md`. Added: `express`, `jose`, `@types/express`. Removed: `hono`, `@hono/node-server`.
  - `scripts/check-routes.sh` now checks Express routers and accepts `allowPublic` and `requireSignedIn()` as explicit, reviewable exceptions.
- **Consequences:** The web app's Termine and chat features have no backend and need a frontend change (Calendly link, chat removed). Supabase credentials are not wired yet: the human adds them for the final check. Redis, BullMQ, uploads and mail are still not built.

## Database schema v1: portal core, Kunde-level tax and contact, deny-all RLS
- **Date:** 2026-11-10
- **Status:** Decided
- **Issue:** None (decided directly with the human, in a question round)
- **Context:** The tenant onboarding schemas V1 and V2 were never implemented and describe a different product. The dashboard needed its own schema on Supabase Postgres.
- **Decision:**
  - Scope: portal core only (Kunde, Projekt, Wohnung, Stromvertrag, Zähler, prices, Reststromtarif metadata, invitations, audit log, Termine, chat). Abrechnung, Mandat, Zahlung and time series come later as additive migrations.
  - Tenant per Wohnung is `stromvertrag` (V2 name), with history. Prices are Projekt defaults plus per-contract values, stored in EUR per kWh as `numeric`. `projekt.abschlag_default` was added because the UI has one Abschlag per building.
  - Tax status, contact person and billing address live once on `kunde`, as in V2, not per Projekt as the UI did. The UI and `packages/shared` must change to match (see `docs/DATABASE.md` Section 5).
  - Kunde is a landlord who exists before the login. `kunde.user_id` is optional and unique. The role lives in a `profile` table, not in JWT or user metadata. Invitations belong to a Kunde, store only a token hash and expire after 7 days (enforced by the API).
  - Admin-only data (`interne_notiz`, D4D fees) is in `projekt_intern`.
  - Drizzle schema is the source of truth, SQL migrations are generated, with one hand-written hardening migration. Adds `drizzle-orm`, `pg`, `drizzle-kit`, `@types/pg` to `apps/api` (approved).
  - RLS is enabled on every table with no policies, and privileges are revoked from `anon` and `authenticated`, as a safety net against Supabase's public Data API. Authorization still lives in `requireRole()`, so this does not change the "no RLS for authorization" decision.
  - Deletion is restricted from Kunde down to Stromvertrag. Erasure of tenants means anonymising. Chat retention target is 12 months.
- **Consequences:** The Hono skeleton in `apps/api` still has no database client. The mock seed gives one landlord conflicting tax status, which the new model cannot hold. `ARCHITECTURE.md` open item "where the role lives" is answered: `profile` table. Not yet run on a real Supabase project.

## Auth is Supabase login, the API verifies the Supabase JWT
- **Date:** 2026-11-09
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** The entry "Auth: email and password with JWT and Redis refresh tokens" below had the Express API issue its own tokens. The human clarified that login is provided by Supabase.
- **Decision:** Supabase Auth handles login, sessions and refresh. The Express API does not issue tokens: it verifies the Supabase access token (JWT) on every request, maps the user to the role `kunde` or `admin`, and applies `requireRole()` in app code. Redis is no longer used for refresh tokens, only for caching and BullMQ. Supabase Auth also hosts the Postgres, so one Supabase project covers both. Admin TOTP 2FA uses Supabase MFA. Supersedes the JWT and Redis refresh part of the entry below; the invitation-only rule stays. The "no OAuth" line of that entry is open: Google sign-in was decided earlier today, and the later brief said no OAuth.
- **Consequences:** `@supabase/supabase-js` or a JWT verification library is needed in `apps/api` (approval when added). The API needs the Supabase JWT secret or JWKS URL in `.env`, never committed. Role lives in a claim or a `profile` table and must not be taken from user-editable metadata. Everything under "Hard requirements" in the session log about invitation tokens still applies.

## Two roles only, Postgres is hosted on Supabase
- **Date:** 2026-11-09
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** The entry "Prototype scope" below listed `tenant` and `installer` roles and assumed Postgres on the Hetzner VPS.
- **Decision:** There are only two roles for now: `kunde` (landlord) and `admin`. `tenant` and `installer` are not built. The Postgres database is hosted on Supabase, accessed through Drizzle. Only the database is Supabase: authentication stays as decided in the JWT entry below. Supersedes the roles line in "Prototype scope" and the Postgres-in-Compose part of "Backend is an Express API".
- **Consequences:** `requireRole()` stays `kunde` / `admin`. The Docker Compose setup has api, web, Redis and worker, no Postgres container. The backup question in `docs/ARCHITECTURE.md` moves to Supabase. The `.env` needs the Supabase connection string, which must never be committed.

## Prototype scope: tenants join, synthetic data, metrics, jobs, performance target
- **Date:** 2026-11-09
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** The brief for the next phase widens the product from landlord-only to a Mieterstrom dashboard for tenants and D4D admins.
- **Decision:**
  - Goal: a customer dashboard for tenants and admins. Domain model mirrors the existing D4D schema: Kunde, Projekt, Wohnung, Stromvertrag.
  - Roles: `tenant`, `installer` (optional), `admin`. The landlord role `kunde` stays for the existing portal until the human says otherwise. Tenants see their own consumption, solar share, contract and invoices. Admins see all projects with onboarding and payment status. Isolation is per Projekt and Wohnung.
  - Data: seeded synthetic data only, no real tenant data in the prototype (GDPR). Consumption and PV-share time series are modeled on the 8,760-hour yield simulation. Metergrid ingestion is a documented adapter, not implemented.
  - Background jobs with BullMQ: nightly aggregation, monthly statement PDFs, email notifications. Invoice PDFs live on a local Docker volume, no S3.
  - Real-time with Socket.io only if the dashboard needs live updates.
  - Performance target: 300 RPS on read-heavy dashboard endpoints at p95 below 200 ms with Redis caching, measured with k6, with a before and after comparison without cache.
- **Consequences:** Supersedes "Tenants (Mieter) do NOT get access in v1" in `AGENTS.md` Section 2. Needs new dependencies (Redis client, BullMQ, optionally Socket.io), which each need approval when added. The `tenant` and `installer` roles need `requireRole()` and per-Wohnung scoping rules before any tenant route exists. Open: whether `kunde` is renamed or kept next to `tenant`.

## Auth: email and password with JWT and Redis refresh tokens, no OAuth
- **Date:** 2026-11-09
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** The earlier entry today moved auth to Supabase Auth with Google OAuth. The human has now chosen to own the auth flow in the Express API.
- **Decision:** Email and password login. JWT access token plus refresh token, refresh tokens stored in Redis. No OAuth. Supersedes "Auth moves from Better Auth to Supabase Auth, Google OAuth added" below. Admin 2FA (TOTP) is not mentioned in the new brief and stays required until the human says otherwise. Invitation-only registration stays.
- **Consequences:** `AGENTS.md` Section 5 no longer says "No custom JWT". No `@supabase/*` packages are added. The mock Google login in `apps/web` is now throwaway and should be removed when the real login is wired. Hard requirements for the implementation: hashed passwords (argon2 or bcrypt), short access token lifetime, refresh token rotation with server-side revocation in Redis, login rate limiting, and the invitation token rules from the session log of 2026-11-09. This touches auth, so each change to it needs human review.

## Backend is an Express API, Next.js only renders pages
- **Date:** 2026-11-09
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** The backend should stay independent of the frontend so the same API can later serve other clients.
- **Decision:** The API is built from Express routers mounted under `/api` in a `server.ts`. Next.js is a thin consumer used only for page rendering, with no Next route handlers (there is no `app/api` directory today). Routers live in `routes/`, framework-agnostic logic in `services/`, inside `apps/api/src`. Validation is Zod only (class-validator dropped, it belongs to NestJS). Supersedes Node + Hono in `AGENTS.md` Section 5. Hosting changes to a Hetzner VPS with Docker Compose, not Vercel, which allows background jobs, WebSockets and full control of the HTTP lifecycle. Supersedes the Contabo candidate. Postgres and Drizzle are unchanged.
- **Consequences:** The Hono skeleton in `apps/api/src/index.ts` and its `@hono/node-server` and `hono` dependencies are replaced by `express`. `scripts/check-routes.sh` matches `api.get(` style calls and must be adapted to router calls before CI can check Express routes. Adding Express, Redis, BullMQ and Socket.io each needs approval at the time the dependency is added. The Docker Compose setup (api, web, Postgres, Redis, worker) is still to be written.

## Onboarding and Dashboard are one page
- **Date:** 2026-11-09
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** The entry below listed Onboarding and Dashboard as separate sections.
- **Decision:** One page at `/uebersicht`, labelled Dashboard, always open. It shows the step card, the counts (Wohneinheiten, Zähler, Angaben) and open items. The counts link to Wohneinheiten and Zähler once the portal is unlocked. Supersedes the Onboarding and Dashboard split in the entry below; the other five sections still unlock at Kundenportal.
- **Consequences:** Customer navigation has six sections plus Meine Daten and Fragen & Antworten. There is no `/dashboard` route.

## A landlord can own several projects, customer portal gets seven sections
- **Date:** 2026-11-09
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** Landlords with several buildings are common. The product also needs the sections Onboarding, Dashboard, Immobilien, Wohneinheiten, Abrechnung, Zähler and Reststrom for customers.
- **Decision:** One Projekt is one building. One user can own many projects. A switcher in the sidebar selects the active building and every page follows it. Onboarding is always open; Dashboard, Immobilien, Wohneinheiten, Abrechnung, Zähler and Reststrom unlock when the active project reaches the Vertragsstatus Kundenportal. Meine Daten and Fragen & Antworten stay.
- **Consequences:** The API needs a list endpoint for the landlord's projects and a project id on every customer request, still checked against the session user. Abrechnung and Reststrom only show data that already exists (prices, Abschlag, Reststromtarif); invoices and consumption need a data model first. Termine and chat history are still per user, not per project. A second invitation for an existing landlord and an admin "Neues Projekt" flow are not built.

## Auth moves from Better Auth to Supabase Auth, Google OAuth added
- **Date:** 2026-11-09
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** Customers should sign in either with Google or with an email address and password. Admins need a second factor. The 2026-11-04 entry kept Better Auth and rejected Supabase Auth; the human has now chosen Supabase Auth for OAuth and MFA.
- **Decision:** Supabase Auth provides sessions, Google OAuth, email and password, and TOTP MFA for admins. Supersedes the Better Auth part of the 2026-11-04 entry and of `AGENTS.md` Section 5. Authorization stays in app code (`requireRole()`), not Postgres RLS. Access remains by invitation only: an admin invites a landlord, who registers via the invite link with a password or Google.
- **Consequences:** The Supabase client packages must be added when the real wiring starts (needs a Supabase project URL and keys, not yet available). Until then the mock API implements the same flows in the browser. The database and hosting decisions are unchanged unless a later entry says otherwise.

## Agent workflow enforced by hooks, git hooks and CI
- **Date:** 2026-11-04
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** The process rules (read order, ownership lanes, stop-and-ask, session log, commit format) lived only as prose and depended on each agent complying. Team members use different tools (Claude Code, Lovable, Cursor). The Portal docs were also moved into this monorepo (`apps/web`, `apps/api`, `packages/shared`), so `frontend/` paths in older entries below map to `apps/web/`.
- **Decision:** `AGENTS.md` (imported by `CLAUDE.md`) is the single rule file. Claude Code hooks in `.claude/` block edits and commit/push/PR until the required docs were read, deny backend-lane edits for any git user other than `P1a6`, force a prompt on protected paths, and block ending a session without a log entry. `.githooks/commit-msg` and `.github/workflows/process.yml` enforce commit format, em dashes, the session log, the AI trailer and `requireRole()` on every API route. `CODEOWNERS` requires `@P1a6` review on backend-lane paths. Supabase Auth was considered and rejected again: the locked decision stays Better Auth.
- **Consequences:** Hooks need `jq`. Hook gates only bind Claude Code; CI binds every tool but only if branch protection requires the `process` check and code-owner review (a GitHub setting). The read gate checks that a file was opened with the Read tool, not that it was read in full. Bash-based file writes bypass the edit gate, so human review stays the last line of defense.

## Handover reference material removed entirely
- **Date:** 2026-09-28
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** The two entries below kept `frontend/_reference/HANDOVER.md`, `assets/`, and `screenshots/` around as the living design/behavior spec after the Vite `source/` was removed. Once the Next.js port (see below) was verified working, the spec's job was done: its content is now embodied in the actual `frontend/src/` code, and the folder was just repo clutter.
- **Decision:** Deleted `frontend/_reference/` entirely (`HANDOVER.md`, `NOTE.md`, `README.md`, `assets/`, `screenshots/`). Removed the now-dangling references to it in `AI_PREREADING.md`. The full original content is still recoverable from git history at commit `4abbd0f` if a future question ("why does this page say exactly this?") needs the original spec text.
- **Consequences:** No reference doc exists anymore for the exact German copy, formulas, and FAQ answers baked into the frontend; that information now lives only as strings inside `frontend/src/`. If it's ever needed in prose form again, check out `4abbd0f:frontend/_reference/HANDOVER.md` from git history rather than trying to reverse-engineer it from the components.

## Next.js frontend scaffolded, reference source removed
- **Date:** 2026-09-28
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** Following the decision below to keep Next.js App Router, the actual frontend needed to exist rather than just be planned. Rebuilding every page from `HANDOVER.md` prose from scratch would risk drifting from the exact copy, formulas, and behavior the handover specifies, so instead each reference component was ported mechanically: `react-router-dom` calls swapped for `next/navigation`/`next/link` equivalents, page components moved into `app/**/page.tsx`, shared `isVermieterView` state lifted from React Router's `App.tsx` into a React Context (`useVermieterView`) since Next.js App Router pages don't share a common parent component the way nested routes did. The framework-agnostic shadcn/ui components, hooks, and business logic (`ContractsStep.tsx`, `InstallationStep.tsx`, the onboarding state machine) were copied over unchanged.
- **Decision:** `frontend/` now contains a working, building, linting Next.js App Router app under `frontend/src/`, matching all 12 routes plus the root redirect and 404 page from `HANDOVER.md` Section 3. `frontend/_reference/source/` (the Vite implementation) was deleted since its content is now superseded by the real app and its presence inside `frontend/` broke `next build`'s typecheck (it tried to compile the Vite project too). `frontend/_reference/HANDOVER.md`, `assets/`, and `screenshots/` were kept as the living design/behavior spec.
- **Consequences:** Future frontend work happens in `frontend/src/`, not `frontend/_reference/`. One known cosmetic gap: the two Recharts area charts (`/dashboard`, `/reststrom`) render blank in this session's browser-automation environment (a `ResponsiveContainer` text-measurement quirk specific to that environment, reproduced even after pinning the exact recharts version the reference used); everything else, including all forms, the onboarding flow, and the Vermieter/Mieter view switch, was verified working in-browser. Re-check the charts in a real browser before treating that as a real bug.

## Lovable/Vite handover kept as reference only, frontend stays Next.js
- **Date:** 2026-09-28
- **Status:** Decided
- **Issue:** None (decided directly with the human; no async discussion needed)
- **Context:** Received a full dev handover (`HANDOVER.md`, screenshots, brand assets, and source) for a client-only demo built in Vite + React Router + TypeScript via Lovable. It defines the exact target look, copy, and behavior for the portal, but its stack conflicts with the locked frontend decision in `ARCHITECTURE.md` (Next.js App Router).
- **Decision:** Keep the Next.js App Router decision. The handover is stored at `frontend/_reference/` as design and behavior reference only (not built, not deployed, no dependency install). The real frontend is built from scratch in `frontend/` as a Next.js App Router app, matching the reference's routes, copy, design tokens, and component behavior, but wired to the real backend instead of `localStorage`.
- **Consequences:** Nobody should `npm install` or run `frontend/_reference/source/` as-is. Porting each page/component from the reference into the Next.js app is a real task, not a copy-paste; `HANDOVER.md` Section 20 ("Known limitations and fidelity traps") lists demo-only behavior that should not be carried over uncritically into production (no auth, static mock data, no real uploads, etc.) (see `AI_PREREADING.md` for how those production gaps should be handled).
