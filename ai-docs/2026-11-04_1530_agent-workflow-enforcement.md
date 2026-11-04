# Agent workflow enforcement

- **Date / time:** 2026-11-04 15:30
- **Human:** Prahalad (P1a6)
- **Agent / model:** Claude Code, Claude Sonnet 5.5
- **Task given:** Set up an agentic workflow system in this repo and force any agent working on the project to go through the essential things.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
Imported the Portal process docs into the monorepo and made them enforceable. Rules now live in `AGENTS.md`, with hooks for Claude Code, a commit-msg git hook for any tool, and a CI workflow plus CODEOWNERS for everything else.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `AGENTS.md`, `CLAUDE.md` | added | Rules adapted from `AI_PREREADING.md`, paths mapped to the monorepo |
| `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/DECISIONS.md` | added | Copied from the Portal folder; one em dash removed from DECISIONS, new entry on top |
| `AI_LOGS.md`, `ai-docs/TEMPLATE.md` | added | Log index starts empty, earlier Portal entries not carried over |
| `.claude/settings.json`, `.claude/hooks/*.sh` | added | SessionStart, PreToolUse, PostToolUse, Stop hooks |
| `.claude/commands/*`, `.claude/agents/security-reviewer.md` | added | `/start-task`, `/log-session`, `/decision`, reviewer subagent |
| `.githooks/commit-msg`, `scripts/*.sh` | added | Commit format, route check, PR checks |
| `.github/workflows/process.yml`, `.github/CODEOWNERS`, `.github/pull_request_template.md` | added / modified | |
| `.gitignore`, `package.json` | modified | `.claude/` now tracked except local settings and state; `prepare` script sets the hooks path |

## 3. How it was implemented
Hooks read the tool JSON with `jq`. The read gate records Read calls per session in `.claude/.state/<session>/reads` and denies edits and commit/push/PR until all required docs were read. Lane and protected-path rules are regexes in `.claude/hooks/lib.sh`. The Stop hook blocks when the session edited files and `ai-docs/` or `AI_LOGS.md` shows no change. CI runs `scripts/check-pr.sh` and `scripts/check-routes.sh`.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Plain bash plus `jq`, no new dependency | commitlint, husky | AGENTS.md says dependency additions need approval; shell is enough |
| Lane derived from `git config user.name` | env var, GitHub login | No setup step for teammates, hard to forget |
| Protected paths use `ask`, lane violations use `deny` | deny for both | Owner must still be able to change auth and schema, but knowingly |

## 5. Deviations from docs
Docs referenced root-level `ARCHITECTURE.md` / `DESIGN.md` and `frontend/`; here they are under `docs/` and `apps/web/`. Recorded in `docs/DECISIONS.md`.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes added; `scripts/check-routes.sh` passes on existing ones)
- [x] `kunde` queries are scoped to the session user (n/a)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
`scripts/check-routes.sh`; `echo '{...}' | .claude/hooks/pre-tool.sh` with a fake session; `scripts/check-commit-message.sh <file>`. Hooks tested by piping JSON, and the read gate and bypass rule fired live in this session. `check-pr.sh` was only syntax-checked, never run against a real PR range.

## 8. Open questions and TODOs
- Add Leo and Jasper GitHub handles to CODEOWNERS and AGENTS.md Section 4.
- Enable branch protection on `main`: require the `process` check and code-owner review.
- Teammates need `jq` installed and must run `npm install` once so `prepare` sets the git hooks path.
- Existing commit `9b166dd` does not follow the new commit format; CI only checks PR ranges.

## 9. Review focus
1. `.claude/hooks/lib.sh` regexes (lane and protected paths): a gap here silently weakens enforcement.
2. The read gate accepts any Read of a file, including a partial one.
3. `scripts/check-pr.sh` logic, untested end to end.
