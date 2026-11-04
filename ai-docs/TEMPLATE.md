# <Short title of the session>

- **Date / time:** YYYY-MM-DD HH:MM
- **Human:** (who was driving, e.g. Leo)
- **Agent / model:** (e.g. Claude Code, Claude Opus 5.5, Lovable)
- **Task given:** (paste or paraphrase the instruction you received)
- **Status:** Done / Partially done / Blocked
- **Issues opened:** (link any `bug` / `needs-clarification` / `needs-decision` issues from this session, or "None")

## 1. Summary
2 to 5 sentences: what was done and why.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `path/to/file.ts` | added / modified / deleted | |

## 3. How it was implemented
Explain the approach so a human can follow it without reading every line. Mention key functions, routes, components, DB tables touched.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|

## 5. Deviations from docs
Anything that differs from `ARCHITECTURE.md`, `DESIGN.md` or `AI_PREREADING.md`, and why. "None" if nothing.

## 6. Security and data checklist
- [ ] All new routes use `requireRole()`
- [ ] `kunde` queries are scoped to the session user
- [ ] Inputs validated with Zod
- [ ] No secrets or real customer data committed
- [ ] No schema change (or: schema change approved by human on ____)

## 7. How to test / verify
Exact commands, URLs, or clicks to check the work.

## 8. Open questions and TODOs
Things the human needs to decide, or known gaps left behind.

## 9. Review focus
Where the human should look most carefully, ranked by risk.
