#!/usr/bin/env bash
# Stop: a session that edited files must leave a log entry (AGENTS.md Section 8).
source "$(dirname "$0")/lib.sh"

[ "$(jq -r '.stop_hook_active // false' <<<"$INPUT")" = "true" ] && exit 0
[ -f "$STATE/edited" ] || exit 0

has_entry=$(git -C "$ROOT" status --porcelain --untracked-files=all -- ai-docs AI_LOGS.md \
  | grep -vE 'ai-docs/TEMPLATE\.md' | head -1)
[ -n "$has_entry" ] && exit 0

# The entry may already be committed: accept any log file written since this session started.
written=$(find "$ROOT/ai-docs" -name '2*.md' -newer "$STATE/started" 2>/dev/null | head -1)
[ -n "$written" ] && exit 0

jq -n '{decision:"block",reason:"AGENTS.md Section 8: you changed files but wrote no session log. Run /log-session: create ai-docs/YYYY-MM-DD_HHMM_<slug>.md from ai-docs/TEMPLATE.md and add a row to AI_LOGS.md."}'
