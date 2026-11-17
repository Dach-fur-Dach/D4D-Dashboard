# Commit the agent skills docs to dev

- **Date / time:** 2026-11-17 15:15
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Bring `dev` fully up to date with `main` and `backend/express-api-schema-v1-1`. Then put the uncommitted agent skills docs into `dev` through a docs PR.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
No merge was needed: `origin/dev` already contained every commit of `origin/main` and `origin/backend/express-api-schema-v1-1`. The local `dev` ref was fast-forwarded to `origin/dev`. The only work not on any branch was the agent skills setup from the 2026-11-10 session ([setup-mattpocock-skills](2026-11-10_1000_setup-mattpocock-skills.md)), which was logged but never committed. This branch adds those files.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `docs/agents/domain.md` | added | Copied unchanged from the main checkout's working tree |
| `docs/agents/issue-tracker.md` | added | Copied unchanged |
| `docs/agents/triage-labels.md` | added | Copied unchanged |
| `CLAUDE.md` | modified | `## Agent skills` section, as in the main checkout's working tree |

## 3. How it was implemented
Compared each local branch and the main checkout's uncommitted changes with `origin/dev`. The rest of the uncommitted changes in the main checkout are an older draft of the schema work and would undo newer work on `dev`, so they were left out. Branch `docs/agent-skills-docs` was cut from `origin/dev`.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Commit only `docs/agents/*` and the `CLAUDE.md` section | Commit the whole dirty main checkout | The rest is superseded by `dev` |
| PR into `dev` | Push to `dev` directly | `AGENTS.md` Section 11 |

## 5. Deviations from docs
None.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (n/a)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
`git diff origin/dev --stat` shows only the four files plus this log. `git log origin/dev..origin/main` and `git log origin/dev..origin/backend/express-api-schema-v1-1` are empty.

## 8. Open questions and TODOs
- The main checkout (on `main`) still has the stale uncommitted schema draft and is 5 commits behind `origin/main`. It should be cleaned up by the human (discard or stash) before it is used again.
- The Claude Code hooks resolve paths against the main checkout, not the worktree, so in a worktree the read gate only counts reads of the main checkout's files. That checkout still runs the old hooks from `main`.
- The open items of the 2026-11-10 skills entry still apply (missing `needs-clarification` and `needs-decision` labels, no `GLOSSARY.md`).

## 9. Review focus
1. Whether the `## Agent skills` block in `CLAUDE.md` is still wanted, or should also live in `AGENTS.md`.
