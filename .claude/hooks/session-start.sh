#!/usr/bin/env bash
source "$(dirname "$0")/lib.sh"

# Self-heal: teammates who skipped `npm install` still get the commit-msg hook.
[ "$(git -C "$ROOT" config core.hooksPath)" = ".githooks" ] || git -C "$ROOT" config core.hooksPath .githooks

user=$(git -C "$ROOT" config user.name 2>/dev/null || true)
if [ "$user" = "$BACKEND_OWNER" ]; then
  lane="backend lane (full access, protected paths still prompt)"
else
  lane="FRONTEND lane only (git user '${user:-unset}'): backend, auth, schema, shared and infra paths are blocked. Open a needs-clarification issue instead."
fi

msg="D4D Portal workflow is enforced by hooks.
Lane: $lane
Before ANY edit, commit, push or PR you must read, with the Read tool: $(required_docs | tr '\n' ' ')
Editing is blocked until you have. Schema, auth, session, deps, workflows, hooks and AGENTS.md always prompt the human.
Before ending a session that changed files, write the log entry (/log-session): ai-docs/<date>_<slug>.md plus a row in AI_LOGS.md.
Commits: ':gitmoji: type(scope): subject' plus 'Authored-By: <GitHub username>' (not Co-Authored-By, no tool name, no AI attribution anywhere). No em dashes.
Branches: '<frontend|backend|docs|hotfix>/<short-kebab-slug>' from latest dev, PR into dev. Only P1a6 merges dev into main."

jq -n --arg m "$msg" '{hookSpecificOutput:{hookEventName:"SessionStart",additionalContext:$m}}'
