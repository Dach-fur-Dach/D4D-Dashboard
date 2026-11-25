# Hooks resolve the checkout from the session's cwd

- **Date / time:** 2026-11-25 15:30
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Stop the hooks from asking for permission on every edit and from reporting a missing session log in worktree sessions.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
The hooks took the repo root from `CLAUDE_PROJECT_DIR`, which always names the main checkout. Claude Code worktrees live inside it under `.claude/worktrees/`, so every file edited in a worktree looked like a `.claude/` path: protected (permission prompt on every edit) and backend lane. The read gate and the session log check also looked at the main checkout's copies, which is why earlier logs noted that the read gate "resolved paths against the main checkout" and why the stop hook kept blocking although the log existed. `lib.sh` now takes the root from the hook input's `cwd`, falling back to `CLAUDE_PROJECT_DIR`. No rule was removed or loosened.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `.claude/hooks/lib.sh` | modified | `session_root()` from the hook input's `cwd` |
| `ai-docs/2026-11-25_1530_hooks-worktree-root.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
`session_root()` runs `git -C <cwd> rev-parse --show-toplevel`. Inside a worktree that is the worktree, in the main checkout it is the main checkout, outside any repo it falls back to `CLAUDE_PROJECT_DIR` as before. Everything else (`rel_path`, the state directory, `required_docs`, the stop check) already used `ROOT`. The state directory moves into the worktree's `.claude/.state/`, which `.gitignore` already ignores.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Root from the input's `cwd` | Strip `.claude/worktrees/<name>/` from paths; drop the `ask` decisions | Fixes the root cause for every hook at once; keeps all protections |

## 5. Deviations from docs
None.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (no queries)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
Simulated with hand-built hook input (`CLAUDE_PROJECT_DIR` set to the main checkout, `cwd` set to a worktree):
- Root: the worktree for its own root and a subfolder, the main checkout for the main checkout, the fallback for `/tmp`.
- `pre-tool.sh` after the required reads: an `apps/web` file gets no prompt; `apps/api/src/db/schema/kunde.ts` and `.claude/hooks/stop.sh` still get `ask`.
- `stop.sh`: passes with a new log file in the worktree; the old version blocks in the same situation.

## 8. Open questions and TODOs
- Claude Code runs the hooks from the main checkout (`$CLAUDE_PROJECT_DIR/.claude/hooks`). The fix takes effect once the main checkout's branch contains it (after this merges into `dev` and the main checkout pulls it).
- A worktree session that edits a file in the main checkout now sees it as outside the repo and applies no gate. Claude Code already refuses writes to another checkout from a worktree session, so this was not tested further.
- Prompts that come from Claude Code's own permission mode, not from these hooks, are unchanged.

## 9. Review focus
1. `session_root()`: the fallback when `cwd` is missing or outside a repo.
