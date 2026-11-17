# Collaborator readiness: branch naming and no AI co-author

- **Date / time:** 2026-11-17 11:00
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Sonnet 5.5
- **Task given:** Check that `main` is ready for Leo and Jasper to branch from and make UI and frontend changes. Make sure branch naming guidelines exist and that Claude never adds a co-author line. Make the changes from `main`.
- **Status:** Partially done
- **Issues opened:** None

## 1. Summary
Audited `main` (`f3f70f9`). It had no branch naming rule, still demanded the old `Co-Authored-By: <user> (<Tool>)` trailer, and had no guard against a Claude co-author line. Branch `docs/collaborator-branch-rules`, cut from `main`, adds the branch rule (`AGENTS.md` Section 11, CI check, PR template), rejects Claude or Anthropic attribution in commit messages, and turns off Claude Code's own commit and PR attribution in `.claude/settings.json`.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `AGENTS.md` | modified | Trailer is now `Co-Authored-By: <GitHub username>`, no AI line. New Section 11 on branches and PRs |
| `scripts/check-commit-message.sh` | modified | New trailer regex, rejects Claude, Anthropic and "Generated with Claude" lines in local and CI mode |
| `scripts/check-pr.sh` | modified | Trailer regex matches the new format |
| `scripts/check-branch-name.sh` | added | Validates `<frontend\|backend\|docs\|hotfix>/<kebab-slug>`, max 50 characters |
| `.github/workflows/process.yml` | modified | New step runs the branch name check on `github.head_ref` |
| `.github/pull_request_template.md` | modified | Branch and trailer checklist items |
| `.claude/settings.json` | modified | `attribution.commit` and `attribution.pr` set to empty so Claude Code adds nothing |
| `.claude/hooks/session-start.sh` | modified | Reminder text for the new trailer and branch rule |

## 3. How it was implemented
The trailer wording in `AGENTS.md`, `check-commit-message.sh`, `check-pr.sh` and `session-start.sh` matches commits `c1cfe8f` and `45bcfaa` on `backend/express-api-schema-v1-1`, which are not on `main`, so merging both branches should not conflict on those lines. The Claude rejection regex and the branch check are new. `check-branch-name.sh` is one anchored regex plus a length test.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Lane prefixes `frontend/ backend/ docs/ hotfix/` | Conventional types (`feat/`, `fix/`) | Matches the existing `backend/...` branch and shows the lane at a glance |
| CI and commit-msg checks plus the `attribution` setting | Docs only | The setting stops Claude adding the line, the checks catch other tools |
| Rule for pushes to `main` is by agreement | Branch protection | GitHub returns 403: protection needs Pro or a public repo |

## 5. Deviations from docs
None. Changes `AGENTS.md` Sections 10 and 11 with the human's approval in chat.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (n/a)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
`scripts/check-branch-name.sh frontend/faq-accordion` passes; `Frontend/x`, `feat/foo` and `claude/...` fail. A message with a `Co-Authored-By: Claude ... <noreply@anthropic.com>` line is rejected by `scripts/check-commit-message.sh <file>`, with and without `--ci`. Not tested: the GitHub Actions step itself, and the `attribution` setting in another user's fresh Claude Code session.

## 8. Open questions and TODOs
- `main` has no branch protection and cannot get it on the current GitHub plan. Direct pushes, missing code-owner review and a failing `process` check cannot be blocked. Upgrade the plan or make the repo public, then require a PR, the `process` check and code owner review.
- `CODEOWNERS` and `AGENTS.md` Section 4 still contain `@TODO-leo-github` and `@TODO-jasper-github`. Need Leo's and Jasper's GitHub handles, and both need repo access.
- `main` lacks the backend work: Express API, schema v1, `docs/API.md` and `docs/DATABASE.md` live on `backend/express-api-schema-v1-1` (75 files, not merged). The main checkout also holds uncommitted 2026-11-10 work. Leo and Jasper branching from `main` will not see it.
- `docs/DESIGN.md` is still a skeleton, so frontend collaborators have no brand tokens or component rules.
- `docs/DECISIONS.md` has no entry for the trailer change. It is recorded here only.

## 9. Review focus
1. The Claude rejection regex in `scripts/check-commit-message.sh`: it also rejects any message containing "Generated with" followed by "Claude".
2. Whether lane prefixes suit Lovable and Cursor, which create their own branch names.
