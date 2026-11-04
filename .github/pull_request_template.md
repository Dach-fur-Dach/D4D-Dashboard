## What changed

## How to check it

- [ ] `npm run typecheck` passes
- [ ] Checked in the browser (list the pages)

## Process (AGENTS.md)

- [ ] Session log added in `ai-docs/` and a row in `AI_LOGS.md` (if code changed)
- [ ] Commits follow `:gitmoji: type(scope): subject` and AI commits have the `Co-Authored-By` trailer
- [ ] Stayed in my lane, or the backend change was approved by @P1a6

## Security and data

- [ ] All new routes use `requireRole()`
- [ ] `kunde` queries are scoped to the session user
- [ ] Inputs validated with Zod
- [ ] No secrets or real customer data in the diff
- [ ] No schema change (or approved by @P1a6 on ____)

## Review focus
Paste "Review focus" from the session log.
