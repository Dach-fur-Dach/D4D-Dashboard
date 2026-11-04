# Co-author trailer uses GitHub username, no email

- **Date / time:** 2026-11-04 12:09
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Sonnet 5.5
- **Task given:** Keep the co-author trailer rule, but use the GitHub username instead of the human's name and drop the email.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
The AI trailer format changed from `Co-Authored-By: <Human> (<Tool>) <email>` to `Co-Authored-By: <GitHub username> (<Tool>)`. The rule that AI-driven commits must carry it is unchanged.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `AGENTS.md` | modified | Section 10 format, example and full commit example |
| `scripts/check-commit-message.sh` | modified | Regex `^Co-Authored-By: [A-Za-z0-9-]+ \([^)]+\)$`, error text |
| `scripts/check-pr.sh` | modified | Same regex and message for the CI trailer check |
| `.claude/hooks/session-start.sh` | modified | Reminder text |

## 3. How it was implemented
Text and regex changes only. Checked with three sample trailers: the new format passes, a trailer with an email fails, a trailer with a display name containing a space fails.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Strict regex rejects emails | Accept both formats | A single format keeps the log and commits consistent |

## 5. Deviations from docs
None. `docs/DECISIONS.md` and older entries mention the previous format in prose only where they describe the check, not the format itself.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (n/a)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
`printf ':wrench: chore(ci): add check\n\nCo-Authored-By: P1a6 (Claude Code)\n' > /tmp/m; CLAUDECODE=1 scripts/check-commit-message.sh /tmp/m`

## 8. Open questions and TODOs
- A trailer without an email address is not linked to a GitHub account by GitHub, so it will not show the co-author avatar on commits.
- The `stop.sh` fix from [stop-hook-false-positive](2026-11-04_1153_stop-hook-false-positive.md) is still pending approval.

## 9. Review focus
The two regexes in `scripts/`.
