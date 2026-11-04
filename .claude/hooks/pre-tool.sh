#!/usr/bin/env bash
# PreToolUse: read gate, lane check, protected paths, commit/PR gate.
source "$(dirname "$0")/lib.sh"

tool=$(jq -r '.tool_name' <<<"$INPUT")

read_gate() {
  local missing
  missing=$(missing_reads | sed 's/^/ - /')
  [ -z "$missing" ] && return 0
  permission deny "AGENTS.md Section 1: read these with the Read tool first, then retry:
$missing"
}

if [ "$tool" = "Bash" ]; then
  cmd=$(jq -r '.tool_input.command // ""' <<<"$INPUT")
  if grep -qE '(--no-ver[i]fy|git +commit.* -n( |$))' <<<"$cmd"; then
    permission deny "Bypassing git hooks is not allowed (AGENTS.md Section 9)."
  fi
  # core.hooks[P]ath may only ever point at .githooks
  if grep -qE 'core\.hooks[P]ath' <<<"$cmd" && ! grep -qE 'core\.hooks[P]ath[ =]+.?\.githooks' <<<"$cmd"; then
    permission deny "Changing the git hooks path is not allowed (AGENTS.md Section 9)."
  fi
  if grep -qE '(^|[;&|(] *)(git +(commit|push)|gh +pr)( |$)' <<<"$cmd"; then
    read_gate
  fi

  # Write-style shell commands get the same gates as Edit/Write (heuristic, not a sandbox).
  scrubbed=$(sed -E 's#[0-9]*>>? *(&[0-9]|/dev/null|/tmp/[^ ]*|/private/tmp/[^ ]*)##g' <<<"$cmd")
  if grep -qE '(>|\btee\b|\bsed +(-[a-zA-Z]+ +)*-[a-zA-Z]*i|\bperl +-[a-zA-Z]*i|\b(cp|mv|rm|rmdir|install|ln|patch)\b|git +(apply|checkout|restore|stash|reset|clean|mv|rm)|open\(.*[wa]|writeFile)' <<<"$scrubbed"; then
    read_gate
    user=$(git -C "$ROOT" config user.name 2>/dev/null || true)
    if [ "$user" != "$BACKEND_OWNER" ] && grep -qE "$BACKEND_LANE_ANY" <<<"$scrubbed"; then
      permission deny "AGENTS.md Section 4: this shell command writes near backend-lane paths. Git user '${user:-unset}' may only change the frontend lane."
    fi
    if grep -qE "$PROTECTED_ANY" <<<"$scrubbed"; then
      permission ask "AGENTS.md Section 7: this shell command writes near a protected path (schema, auth, session, deps, CI, hooks or locked docs). Human approval required."
    fi
  fi
  exit 0
fi

path=$(rel_path "$(jq -r '.tool_input.file_path // .tool_input.notebook_path // ""' <<<"$INPUT")")
[ -z "$path" ] && exit 0 # outside the repo (scratchpad etc.)

read_gate

user=$(git -C "$ROOT" config user.name 2>/dev/null || true)
if [ "$user" != "$BACKEND_OWNER" ] && grep -qE "$BACKEND_LANE" <<<"$path"; then
  permission deny "AGENTS.md Section 4: '$path' is in the backend lane. Git user '${user:-unset}' may only change the frontend lane. Open a needs-clarification issue (gh issue create) and tag @P1a6."
fi

if grep -qE "$PROTECTED" <<<"$path"; then
  permission ask "AGENTS.md Section 7: '$path' is a protected path (schema, auth, session, deps, CI, hooks or locked docs). Human approval required."
fi
exit 0
