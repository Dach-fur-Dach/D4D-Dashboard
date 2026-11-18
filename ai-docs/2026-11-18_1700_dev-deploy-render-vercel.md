# Dev deployment plan: API on Render, web on Vercel

- **Date / time:** 2026-11-18 17:00
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Deploy the `dev` branch with the backend on Render and the frontend on Vercel, straight from `dev` without a new branch. Then record the decision in `docs/DECISIONS.md`.
- **Status:** Partially done (settings worked out and recorded; the Render and Vercel services are set up by the human in their dashboards)
- **Issues opened:** [#5](https://github.com/Dach-fur-Dach/D4D-Dashboard/issues/5) `needs-decision` (label created in this session)

## 1. Summary
Worked out the Render and Vercel settings for the current `dev` code. No code or config change is needed: both services build from `dev` as it is. The settings and their consequences are recorded as a decision entry that deviates from the locked Hetzner hosting for the `dev` deployment only. Production hosting stays open in #5.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `docs/DECISIONS.md` | modified | New entry "Dev deployment: API on Render, web on Vercel" on top |
| `ai-docs/2026-11-18_1700_dev-deploy-render-vercel.md` | added | This log |
| `AI_LOGS.md` | modified | Index row |

## 3. How it was implemented
Read `apps/api/package.json`, `src/server.ts`, `src/config.ts`, `src/app.ts`, `src/http/middleware.ts`, `.env.example`, and the web `package.json`, `next.config.ts`, `.env.example` and env usage. Findings that shape the settings: `npm start` passes `--env-file=.env`, which fails without the file, so Render starts `tsx` directly. `tsx` is a dev dependency, so the build uses `npm ci --include=dev`. The API needs `packages/shared` through npm workspaces, so Render builds from the repo root. Config refuses demo logins in production and requires `SUPABASE_JWT_ISSUER`. CORS allows exactly one origin and uses bearer tokens, no cookies, so cross-site hosting works. The web reads `NEXT_PUBLIC_API_URL` and appends `/api` itself.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Deploy from `dev` directly | A deploy branch | Human's choice |
| No `render.yaml` or `vercel.json` | Commit blueprint files | Dashboard settings are enough; human did not want a branch |
| Start with `npx tsx src/server.ts` | Change the `start` script | Avoids a protected `package.json` change |
| Issue #5 created for the decision | Entry without issue | `/decision` requires a `needs-decision` issue |

## 5. Deviations from docs
Hosting on Render and Vercel deviates from `AGENTS.md` Section 5 and `docs/ARCHITECTURE.md` Section 2 (Hetzner, Docker Compose). Approved by the human for the `dev` deployment and recorded in `docs/DECISIONS.md`. `AGENTS.md` and `ARCHITECTURE.md` were not changed.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (n/a)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
After the human sets up both services: `GET https://<render-service>.onrender.com/health` returns `{"ok":true}`. Sign in on the Vercel URL with a Supabase account; the browser network tab shows API calls to the Render URL without CORS errors.

## 8. Open questions and TODOs
- Not deployed or tested by Claude. Both services need the human's accounts and the database credentials.
- The root `prepare` script runs `git config core.hooksPath .githooks`. If Vercel's build has no `.git` directory, `npm install` fails there. Unverified.
- Real customer data becomes reachable over the internet. The open items from the sheet import log (TOTP for all admins, public sign-ups off, readable routing cookie, `vertragsstatus` for kunden) should be closed before the URL is shared widely.
- Production hosting (Hetzner or Render and Vercel) is open in #5.
- Supabase Auth URL configuration must list the Vercel URL.

## 9. Review focus
1. The decision entry: whether "dev only" is the intended scope.
2. Whether the real-data exposure is acceptable before the open security items are closed.
