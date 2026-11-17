@AGENTS.md

## Claude Code specifics

- Hooks in `.claude/hooks/` enforce the read order, lane ownership, protected paths and the session log. They need `jq` (`brew install jq`).
- If a hook blocks you, do what its message says. Do not try to route around it with shell redirects or by editing `.claude/`.
- Slash commands: `/start-task` (read order and scope check), `/log-session` (write the log entry), `/decision` (add a `docs/DECISIONS.md` entry).
- Subagents: `security-reviewer` before finishing any change that touches routes, queries or auth-adjacent code.

## Agent skills

### Issue tracker

GitHub Issues on `Dach-fur-Dach/D4D-Dashboard`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `GLOSSARY.md`, decisions in `docs/DECISIONS.md` (no `docs/adr/`). See `docs/agents/domain.md`.
