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
# put the read gate and the session log check on the main checkout's copies. The hook input's cwd names the real one,
# but only a checkout of this project counts: a cwd in an unrelated repo must not become the root and switch the gates off.
PROJECT_DIR=${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel)}

project_checkouts() { # the main checkout and its worktrees, longest path first so nested worktrees match before it
  { printf '%s\n' "$PROJECT_DIR"
    git -C "$PROJECT_DIR" worktree list --porcelain 2>/dev/null | sed -n 's/^worktree //p'
  } | awk '{ print length($0) "\t" $0 }' | sort -rn -k1,1 | cut -f2- | awk '!seen[$0]++'
}

session_root() {
  local cwd top
  cwd=$(jq -r '.cwd // empty' <<<"$INPUT")
  [ -n "$cwd" ] && top=$(git -C "$cwd" rev-parse --show-toplevel 2>/dev/null)
  if [ -n "$top" ] && project_checkouts | grep -qxF "$top"; then
    printf '%s' "$top"
    return
  fi
  printf '%s' "$PROJECT_DIR"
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

rel_path() { # absolute or relative path -> repo-relative, empty if outside every checkout of this project
  local p=$1 checkout
  case $p in
    /*) ;;
    *) printf '%s' "${p#./}"; return ;;
  esac
  while IFS= read -r checkout; do
    case $p in
      "$checkout"/*) printf '%s' "${p#"$checkout"/}"; return ;;
    esac
  done < <(project_checkouts)
  printf ''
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
