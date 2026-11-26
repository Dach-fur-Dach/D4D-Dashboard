#!/usr/bin/env bash
# Shared helpers for the D4D agent-workflow hooks. Sourced, never run directly.
# Rules live in AGENTS.md; this file is the machine-readable half of them.

if ! command -v jq >/dev/null 2>&1; then
  echo "D4D hooks need jq (x). Blocking so rules are not silently skipped." >&2
  exit 2
fi

INPUT=$(cat)

# The checkout the session works in. CLAUDE_PROJECT_DIR always names the main checkout, but Claude Code worktrees live
# inside it under .claude/worktrees/, so rooting there made every worktree file look like a protected .claude/ path and
# put the read gate and the session log check on the main checkout's copies. The hook input's cwd names the real one.
session_root() {
  local cwd
  cwd=$(jq -r '.cwd // empty' <<<"$INPUT")
  [ -n "$cwd" ] && git -C "$cwd" rev-parse --show-toplevel 2>/dev/null && return
  printf '%s' "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel)}"
}
ROOT=$(session_root)
SESSION=$(jq -r '.session_id // "unknown"' <<<"$INPUT")
STATE="$ROOT/.claude/.state/$SESSION"
mkdir -p "$STATE"
[ -f "$STATE/started" ] || touch "$STATE/started"

BACKEND_OWNER="P1a6"

# Docs that must be read (Read tool) before any edit, commit, push or PR.
STATIC_REQUIRED=(AGENTS.md docs/ARCHITECTURE.md docs/DESIGN.md docs/DECISIONS.md AI_LOGS.md)

# Backend lane: only BACKEND_OWNER may edit these.
BACKEND_LANE='^(apps/api/|packages/shared/|apps/web/src/middleware\.ts$|apps/web/src/lib/session|\.github/|\.claude/|\.githooks/|scripts/)'

# Protected: always ask the human, whoever the user is.
PROTECTED='(^apps/api/src/.*(auth|schema|migrat|db)|drizzle|migrations/|^apps/web/src/middleware\.ts$|^apps/web/src/lib/session|(^|/)package(-lock)?\.json$|^\.github/|^\.claude/|^\.githooks/|^scripts/|^AGENTS\.md$|^CLAUDE\.md$|^docs/ARCHITECTURE\.md$)'

# Same patterns without anchors, for scanning free-form shell command text.
unanchor() { sed -E 's#\(\^\|/\)##g; s#\^##g; s#\$##g' <<<"$1"; }
BACKEND_LANE_ANY=$(unanchor "$BACKEND_LANE")
PROTECTED_ANY=$(unanchor "$PROTECTED")

rel_path() { # absolute or relative path -> repo-relative, empty if outside the repo
  local p=$1
  case $p in
    "$ROOT"/*) printf '%s' "${p#"$ROOT"/}" ;;
    /*) printf '' ;;
    *) printf '%s' "${p#./}" ;;
  esac
}

required_docs() {
  printf '%s\n' "${STATIC_REQUIRED[@]}"
  # The 3 most recent log entries, as AGENTS.md Section 1 demands.
  ls -1 "$ROOT"/ai-docs/2*.md 2>/dev/null | sort -r | head -3 | sed "s|^$ROOT/||"
}

missing_reads() {
  local f
  while IFS= read -r f; do
    grep -qxF "$f" "$STATE/reads" 2>/dev/null || printf '%s\n' "$f"
  done < <(required_docs)
}

permission() { # decision reason
  jq -n --arg d "$1" --arg r "$2" \
    '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:$d,permissionDecisionReason:$r}}'
  exit 0
}
