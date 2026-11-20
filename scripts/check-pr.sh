#!/usr/bin/env bash
# CI-only checks on a PR range. Usage: check-pr.sh <base-sha> <head-sha>
set -euo pipefail
base=$1 head=$2
fail=0
tmp=$(mktemp)

echo "== commit messages"
for c in $(git rev-list --no-merges "$base..$head"); do
  git log -1 --format=%B "$c" > "$tmp"
  scripts/check-commit-message.sh "$tmp" --ci || fail=1
done
rm -f "$tmp"

echo "== em dashes in added Markdown lines"
if git diff "$base...$head" -U0 -- '*.md' | grep -E '^\+[^+]' | grep -q '—'; then
  echo "em dash added in a Markdown file (AGENTS.md Section 6)" >&2; fail=1
fi

echo "== session log"
changed=$(git diff --name-only "$base...$head")
code=$(grep -vE '^(docs/|ai-docs/|AI_LOGS\.md$|README.*\.md$|\.github/pull_request_template\.md$)' <<<"$changed" || true)
if [ -n "$code" ]; then
  grep -qE '^ai-docs/2[0-9-]+_[0-9]{4}_.+\.md$' <<<"$changed" || { echo "code changed but no new ai-docs/ entry (AGENTS.md Section 8)" >&2; fail=1; }
  grep -qx 'AI_LOGS.md' <<<"$changed" || { echo "code changed but AI_LOGS.md has no new row" >&2; fail=1; }
fi

if grep -qE '^ai-docs/2' <<<"$changed"; then
  echo "== AI trailer"
  # Read first: with pipefail, grep -q exiting early makes git log fail with SIGPIPE (141) and the check fail falsely.
  messages=$(git log --format=%B "$base..$head")
  # Co-Authored-By is the trailer of PRs opened before 2026-11-20; accepted so those PRs still pass after a rebase.
  grep -qE '^(Co-)?Authored-By: [A-Za-z0-9-]+$' <<<"$messages" \
    || { echo "ai-docs entry present but no commit has the 'Authored-By: <GitHub username>' trailer" >&2; fail=1; }
fi
exit $fail
