# Dev branch workflow

- **Date / time:** 2026-11-17 12:00
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Sonnet 5.5
- **Task given:** `dev` is now the default and integration branch, everyone works against it, only P1a6 merges into `main`. Add these rules on `main`, commit and push to `main`.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
`AGENTS.md` Section 11 now describes two long-lived branches: `dev` (default, integration) and `main` (release, only P1a6 merges `dev` into it). Work branches are cut from `dev` and merged into `dev` by PR. The CI branch name check accepts `dev` as an exact name so the `dev` to `main` release PR passes.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `AGENTS.md` | modified | Section 11 rewritten for the dev and main model |
| `scripts/check-branch-name.sh` | modified | Allows the exact name `dev` |
| `.github/pull_request_template.md` | modified | Branch cut from `dev`, PR targets `dev` |
| `.claude/hooks/session-start.sh` | modified | Reminder text |

## 3. How it was implemented
Edited from a detached checkout of `origin/main` (`063484d`, which already contains PR #1) and pushed straight to `main` as the human instructed.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Keep lane-prefixed work branches, PR into `dev` | Everyone commits directly on `dev` | Keeps the earlier naming rule and review path. The request was ambiguous, assumed this reading |
| Only `dev` allowed as a non-prefixed branch name | Allow any name for the release PR | Smallest exception |

## 5. Deviations from docs
Supersedes the "branch from main, PR into main" wording added earlier today in `AGENTS.md` Section 11.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (n/a)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
`scripts/check-branch-name.sh dev` and `frontend/x` pass; `main` and `feat/x` fail. Not tested: the workflow on GitHub.

## 8. Open questions and TODOs
- `dev` must contain these commits too. It was at the same commit as `main` before this push, so it needs a fast-forward or merge of `main`.
- Branch protection and rulesets are not enforced until the organisation is on GitHub Team. Until then "only P1a6 merges into main" and "work goes through PRs" are by agreement.
- Leo and Jasper handles in `CODEOWNERS` are still placeholders.

## 9. Review focus
1. Whether work branches into `dev` is what was meant, or direct commits on `dev`.
