# Web app talks to the Express API locally

- **Date / time:** 2026-11-17 11:30
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Make the frontend and backend communicate on a local build.
- **Status:** Partially done
- **Issues opened:** None

## 1. Summary
Added `httpApi`, which implements the web app's `Api` contract against the Express API. It is selected when `NEXT_PUBLIC_API_MODE=http`, so pages stay unchanged. Login uses the API's three demo personas. Typecheck passes; not clicked through in a browser by the agent.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/web/src/lib/api/http.ts` | added | Maps API resources to the UI section model and back |
| `apps/web/src/lib/api/http-demo-accounts.ts` | added | The three API demo logins |
| `apps/web/src/lib/api/index.ts` | modified | Picks `httpApi` or `mockApi` by `NEXT_PUBLIC_API_MODE` |
| `apps/web/src/app/login/login-view.tsx` | modified | Shows the API demo accounts in http mode when `NEXT_PUBLIC_DEMO_LOGINS=true` |

`apps/web/.env.local` was created locally (gitignored): `NEXT_PUBLIC_API_MODE=http`, `NEXT_PUBLIC_API_URL=http://localhost:4000`, `NEXT_PUBLIC_DEMO_LOGINS=true`.

## 3. How it was implemented
`loadParts` reads Projekt, Kunde, Wohnungen, Zähler and Stromverträge (plus intern for admins) and `toProjekt` builds the old `Projekt` shape: one Mieter per running contract, building meters as Weitere Zähler, prices converted EUR to ct. `saveSection` turns a section back into API calls: Basisdaten and Steuer to Projekt and Kunde, Mieter to contracts, Wohnungen and Unterzähler (a removed tenant ends the contract today), Weitere Zähler to create, update and delete, Preise ct to EUR, Bemerkung to `kundeNotiz` and `interneNotiz`. The token sits in a JS-readable cookie next to the existing session cookie, which the middleware still reads.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Adapter keeps the old `Api` contract | Rewrite pages to the REST resources | Fastest local hookup, pages untouched |
| Termine and chat return empty data | Remove the UI now | Frontend lane decision for Leo and Jasper |
| Demo personas for login | Supabase client now | No Supabase credentials yet |

## 5. Deviations from docs
Token in a non-httpOnly cookie, same as the existing mock session. Local only, must be replaced by the Supabase session before any deployment.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no API routes added)
- [x] `kunde` queries are scoped to the session user (enforced by the API)
- [x] Inputs validated with Zod (shared section schemas in the UI, strict schemas in the API)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
`npm run db:local -w @d4d/api`, `npm run dev:api`, `npm run dev:web`, open `http://localhost:3000/login`, pick a demo account. `npx tsc --noEmit` in `apps/web` passes.

## 8. Open questions and TODOs
- Not verified in a browser by the agent.
- Admin lists load each Projekt in full to compute progress (several requests per Projekt). Fine locally, too slow for production.
- Registration, Google, TOTP, Termine, chat and the Reststromtarif upload are not available in http mode.
- API validation issues use API field names, so they do not map to form fields; the client-side section schemas catch most errors first.

## 9. Review focus
1. `saveMieter` in `http.ts`: ending contracts of removed tenants.
2. Token storage in a readable cookie (local only).
