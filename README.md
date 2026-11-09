# D4D Portal (Dach für Dach Kundenportal)

English | [Deutsch](README.de.md)

Standalone landlord portal. Frontend and backend are separate apps in one npm workspace.

```
apps/web         Next.js 15 (App Router), TypeScript, Tailwind v4. Fully working against a mock API.
apps/api         Hono skeleton (being replaced by Express, see DECISIONS 2026-11-09): middleware order and role guards only. Not wired to the web app yet.
packages/shared  Zod schemas, types, role and Vertragsstatus enums. Used by both apps.
```

## Run it

```bash
npm install
npm run dev:web      # http://localhost:3000
npm run dev:api      # http://localhost:4000 (skeleton)
npm run typecheck
```

## Working with AI agents

Every agent, in every tool, follows [AGENTS.md](AGENTS.md). Claude Code hooks (`.claude/`) need `jq` (`brew install jq`); the commit-msg hook in `.githooks/` is activated by `npm install` (and re-activated automatically when a Claude Code session starts). Rules, enforcement map and log protocol are in AGENTS.md; past decisions are in `docs/DECISIONS.md`.

Demo logins are buttons on `/login` (mock mode). Data lives in your browser's localStorage; the "Demo-Modus" note in the sidebar says so.

## What works in the frontend

- `/login`: email and password, TOTP step for admin. No public sign-up.
- `/meine-daten` (kunde): six sections, each with its own Zod validation and Save, completeness nav, Vertragsstatus shown read-only.
- `/fragen-antworten` (kunde): stepper for steps 2 to 6 driven by `projekt.vertragsstatus`, plus FAQ accordion.
- `/admin` (admin): project list with search and status filter, project detail with all sections plus Interne Notiz, status changes (setting "Kundenportal" simulates the invitation mail), audit log for Preise and Steuer.
- `/admin/2fa`: TOTP enrollment. An admin without 2FA is locked out of every other admin route.
- Role gates run server-side (middleware plus server layouts), not as client redirects.

## The seam to the backend

`apps/web/src/lib/api/index.ts` defines the `Api` interface. `apps/web/src/lib/mock/` implements it against localStorage. When the Express API is ready, add an `httpApi` with the same shape, switch the export, and delete `lib/mock`. Pages and components do not change.

The mock already enforces what the real API must: a kunde only reaches their own projekt, `toKundeView()` strips `interneNotiz` by allowlist, and the kunde Bemerkung schema is `.strict()`.

## Design

Built on the "Dach für Dach" design system (tokens in `apps/web/src/app/globals.css`), with a glassmorphism layer on top: a sky and rooftop backdrop that the sidebar, content sheet and hero refract through `backdrop-filter`. Deliberate deviations from the system, all in `globals.css`:

- Glass surfaces use a 1px inset white highlight instead of no border, which is what makes glass read as glass.
- `--ink-soft` (#566069) is added for muted text on translucent surfaces, because `ink-muted` drops below 4.5:1 over tinted glass.
- Field borders are darker than `line` so they stay above 3:1 on glass.
- Light theme only. The website has no dark mode and the system's dark values are derived.
- The official logo file was not in the design system, so the header uses a plain wordmark (`components/logo.tsx`).

## Not decided yet (deliberately not assumed)

- Tenant access. Not planned: only `kunde` and `admin` exist.
- Route names. `/meine-daten` and `/fragen-antworten` are used. The existing app uses `/dashboard`, `/immobilien`, and so on.
- Postgres hosting: Supabase. Connection string still needed.

## Not built yet

Supabase Auth wiring (API verifies the Supabase JWT), Drizzle schema and migrations, real routes in `apps/api`, the `messdaten` table, invitation email via Resend, private PDF storage, contract download in step 1, step 5 note ("Zugriff ..." is unreadable in the sketch), and Playwright tests.

FAQ and stepper copy is in `apps/web/src/lib/content.ts`. It only states facts from the journey notes and needs a wording review before the pilot.
