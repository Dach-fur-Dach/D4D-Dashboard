# Harden agent workflow gates

- **Date / time:** 2026-11-04 18:00
- **Human:** Prahalad (P1a6)
- **Agent / model:** Claude Code, Claude Sonnet 5.5
- **Task given:** Fix the caveats from the workflow setup that do not need manual input.
- **Status:** Partially done
- **Issues opened:** None

## 1. Summary
Closed three gaps in the enforcement added in [agent-workflow-enforcement](2026-11-04_1530_agent-workflow-enforcement.md): partial reads counted as reads, write-style shell commands skipped every gate, and teammates who skipped `npm install` had no commit-msg hook. Two items need the human and were left alone.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `.claude/hooks/track.sh` | modified | A Read counts only if offset and limit cover the whole file |
| `.claude/hooks/pre-tool.sh` | modified | Write-style Bash commands get the read gate, lane check and protected-path prompt |
| `.claude/hooks/lib.sh` | modified | `BACKEND_LANE_ANY` and `PROTECTED_ANY`: unanchored patterns for scanning command text |
| `.claude/hooks/session-start.sh` | modified | Sets the git hooks path to `.githooks` if it is not set |
| `AGENTS.md` | modified | Section 1 describes the stricter gate |
| `README.md` | modified | Short "Working with AI agents" section (jq, hooks path) |

## 3. How it was implemented
The Bash check strips harmless redirects (`/dev/null`, `/tmp`, `2>&1`), then looks for write verbs. If found, it applies the same checks as Edit/Write to any backend-lane or protected path mentioned in the command text. A first version of the protected-path scan stripped `^` from the regex and left an empty alternation, which made `grep` error out and silently skip the prompt. Found by the test script, fixed by deriving the unanchored patterns in `lib.sh`.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Heuristic regex on command text | Sandboxing, parsing shell | Cheap and catches the common cases; documented as not a sandbox |
| Auto-set hooks path at session start | Only `prepare` script | Covers teammates who never ran `npm install` |

## 5. Deviations from docs
None. The `docs/DECISIONS.md` consequences line about partial reads and Bash writes is now partly out of date; that entry is append-only, this log supersedes it.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (n/a)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
Fake-session tests piped JSON into the hooks: partial reads recorded 0 of 5, full reads recorded 8, and the Bash cases returned the expected allow, ask or deny (including a simulated non-owner `Leo`). Not tested: a real Lovable or Cursor session, and hooks on a teammate's machine.

## 8. Open questions and TODOs
- Not fixed, needs the human: Leo's and Jasper's GitHub handles in `.github/CODEOWNERS` and `AGENTS.md` Section 4.
- Not fixed, needs the human: branch protection on `main` (require the `process` check and code-owner review). It is a GitHub setting on `Dach-fur-Dach/D4D-Dashboard`, and code-owner review on a one-owner repo can block your own merges.
- Not fixed on purpose: commit `9b166dd` predates the commit format; rewriting history was not asked for. CI only checks PR ranges.
- Shell write detection is a heuristic: indirect writes (`python -c`, build tools, scripts) can still slip through.
- `scripts/check-pr.sh` has still not run against a real PR range.

## 9. Review focus
1. The write-verb regex in `.claude/hooks/pre-tool.sh`: false positives block normal work, false negatives leave gaps.
2. Whether the `process` workflow passes on the first real PR.
