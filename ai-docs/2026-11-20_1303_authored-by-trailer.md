# Authorship trailer changed to Authored-By

- **Date / time:** 2026-11-20 13:03
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** No AI co-author or AI mention in commits, merge commits or anywhere else; the trailer is `Authored-By: P1a6`, not `Co-Authored-By`. Commits atomic but not too atomic, in the commit structure.
- **Status:** Done (PR into `dev`)
- **Issues opened:** None

## 1. Summary
The authorship trailer moves from `Co-Authored-By: P1a6` to `Authored-By: P1a6`. The commit-msg hook requires the new form for Claude Code commits and rejects `Co-Authored-By`; the PR check accepts both so the open PRs (#12, #13, #14, #16) still pass after a rebase. The rule text in `AGENTS.md`, the session-start hook and the PR template match, and a decision entry records it.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `AGENTS.md` | modified | Section 10 trailer, example, no AI attribution in commits, merges, PRs, branches; Section 11 line |
| `scripts/check-commit-message.sh` | modified | Requires `Authored-By`, rejects `Co-Authored-By`, attribution check covers both forms |
| `scripts/check-pr.sh` | modified | Accepts `Authored-By` or the legacy `Co-Authored-By` |
| `.claude/hooks/session-start.sh` | modified | Reminder text |
| `.github/pull_request_template.md` | modified | Checklist line, no longer names Claude |
| `docs/DECISIONS.md` | modified | New entry on top |
| `ai-docs/2026-11-20_1303_authored-by-trailer.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
Text replacements plus two grep rules in the commit-msg script. Checked the script with six messages under `CLAUDECODE=1`: `Authored-By` passes, `Co-Authored-By` alone or together with `Authored-By` fails, no trailer fails, an `Authored-By: Claude` line fails, a GitHub merge subject passes.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| PR check accepts both forms | Require `Authored-By` everywhere | Open PRs have `Co-Authored-By` commits and #14 must rebase |
| Commit-msg hook rejects `Co-Authored-By` | Accept both locally | New commits should use the new form |

## 5. Deviations from docs
None. `AGENTS.md` itself changes, approved by the human in chat.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (n/a)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
```bash
printf ':wrench: chore(ci): x y\n\nAuthored-By: P1a6\n' > /tmp/m && CLAUDECODE=1 scripts/check-commit-message.sh /tmp/m      # passes
printf ':wrench: chore(ci): x y\n\nCo-Authored-By: P1a6\n' > /tmp/m && CLAUDECODE=1 scripts/check-commit-message.sh /tmp/m   # rejected
```

## 8. Open questions and TODOs
- Branches cut from `dev` before this merges run the old hook and still need `Co-Authored-By` until they rebase.
- `Authored-By` is not a trailer GitHub recognises, so P1a6 is not shown as an author on GitHub through it (the commit author is the git user P1a6 anyway).
- Earlier `ai-docs/` entries and `docs/DECISIONS.md` entries still mention `Co-Authored-By`; they are append-only and stay as they are.

## 9. Review focus
1. `scripts/check-commit-message.sh`: the new rejection of `Co-Authored-By`.
2. `scripts/check-pr.sh`: the transition rule accepting both.
