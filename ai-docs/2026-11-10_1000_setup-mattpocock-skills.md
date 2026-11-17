# Set up mattpocock-skills config

- **Date / time:** 2026-11-10 10:00
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Install the `mattpocock-skills` plugin and run its `setup-matt-pocock-skills` skill.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
Installed the plugin at user scope and scaffolded the per-repo config its engineering skills read: issue tracker, triage labels and domain docs. The skills point at the existing `docs/DECISIONS.md` instead of a new `docs/adr/` folder, so there is still one decision log.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `CLAUDE.md` | modified | Appended an `## Agent skills` section |
| `docs/agents/issue-tracker.md` | added | GitHub template as shipped, PRs-as-requests flag off |
| `docs/agents/triage-labels.md` | added | Default five labels |
| `docs/agents/domain.md` | added | Adapted: single-context, `GLOSSARY.md` plus `docs/DECISIONS.md` |

GitHub (not a file): created labels `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human` on `Dach-fur-Dach/D4D-Dashboard`. `wontfix` already existed.

## 3. How it was implemented
Copied the skill's seed templates, then rewrote `domain.md` so "record an ADR" means a new entry at the top of `docs/DECISIONS.md` (append-only), and a decision conflict means stop and ask, per `AGENTS.md` Section 7.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Decisions stay in `docs/DECISIONS.md` | `docs/adr/` one file per ADR | Human's choice; avoids a second decision log outside the read order |
| Single-context | Multi-context per workspace | `apps/web`, `apps/api`, `packages/shared` share one domain |
| Default triage labels | Map `needs-info` to `needs-clarification` | Human's choice |
| Edited `CLAUDE.md`, not `AGENTS.md` | Edit `AGENTS.md` | Skill rule: edit `CLAUDE.md` when it exists. Other tools (Cursor, Lovable) only read `AGENTS.md`, so they do not see the block |

## 5. Deviations from docs
None.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (n/a)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
`gh label list` shows the five triage labels. Run `/mattpocock-skills:triage` or `/mattpocock-skills:to-tickets` and check it uses `gh`.

## 8. Open questions and TODOs
- `AGENTS.md` Section 7 tells agents to label issues `needs-clarification` and `needs-decision`, but neither label exists on GitHub yet. `gh issue create --label` fails on a missing label.
- `GLOSSARY.md` does not exist; `/domain-modeling` creates it when terms get resolved.

## 9. Review focus
1. The adapted `docs/agents/domain.md`.
2. Whether the `## Agent skills` block should also live in `AGENTS.md` for non-Claude tools.
