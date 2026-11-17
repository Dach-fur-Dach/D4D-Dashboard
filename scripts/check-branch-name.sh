#!/usr/bin/env bash
# Usage: check-branch-name.sh <branch-name>. Validates AGENTS.md Section 11.
set -euo pipefail
branch=$1

grep -qE '^(frontend|backend|docs|hotfix)/[a-z0-9]+(-[a-z0-9]+)*$' <<<"$branch" && [ "${#branch}" -le 50 ] && exit 0

echo "branch name rejected: $branch" >&2
echo "  expected: '<frontend|backend|docs|hotfix>/<short-kebab-slug>', lowercase, at most 50 characters (AGENTS.md Section 11)" >&2
echo "  rename with: git branch -m <new-name>" >&2
exit 1
