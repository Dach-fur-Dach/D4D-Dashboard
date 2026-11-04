#!/usr/bin/env bash
# Every API route in apps/api/src must pass through requireRole() (AGENTS.md Section 6).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
bad=0
while IFS=: read -r file line _; do
  block=$(sed -n "${line},$((line + 3))p" "$file")
  if ! grep -q 'requireRole(' <<<"$block"; then
    echo "route without requireRole(): $file:$line" >&2
    bad=1
  fi
done < <(grep -rnE '^\s*api\.(get|post|put|patch|delete)\(' apps/api/src || true)
exit $bad
