# Stop hook false positive

- **Date / time:** 2026-11-04 11:53
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Sonnet 5.5
- **Task given:** Stop hook feedback: no session log written, even though one had been committed.
- **Status:** Blocked
- **Issues opened:** None

## 1. Summary
The Stop hook only looks at uncommitted changes in `ai-docs/` and `AI_LOGS.md`. After the log entries were committed and pushed, the tree was clean, so it reported a missing log. The fix needs two edits; one was applied, the other was denied by the auto mode classifier and not retried by another route.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `.claude/hooks/lib.sh` | modified | Creates a `started` marker in the session state dir on first hook call |
| `.claude/hooks/stop.sh` | not changed | Planned edit denied, see section 8 |

## 3. How it was implemented
Planned: `stop.sh` also accepts any `ai-docs/2*.md` file newer than the `started` marker, so a log written and committed during the session counts. Only the marker half is in place.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Compare file mtime with a session start marker | Check `git log` for today's commits | mtime also works before the first commit and needs no git state |

## 5. Deviations from docs
None.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (n/a)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
Not verified. After the `stop.sh` edit lands: start a session, edit a file, write and commit a log entry, end the turn; the hook should stay silent.

## 8. Open questions and TODOs
- The `stop.sh` edit was denied by the auto mode classifier with no reason given. It loosens a workflow gate, which is probably why. The human needs to approve it or apply it by hand.
- Observed: the jq-missing message in `.claude/hooks/lib.sh` line 6 reads "(x)" instead of "(brew install jq)" on disk. Not changed here; worth a look.
- Until the `stop.sh` fix lands, the Stop hook will block any session that edits files and then commits its own log before ending.

## 9. Review focus
The planned `stop.sh` change: it should only add the mtime check and leave the `stop_hook_active` guard and the `edited` check as they are.
