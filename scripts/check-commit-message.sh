#!/usr/bin/env bash
# Usage: check-commit-message.sh <file-with-message> [--ci]
# Validates ':gitmoji: type(scope): subject', no em dashes, and the AI trailer.
set -euo pipefail
file=$1
mode=${2:-local}
msg=$(grep -v '^#' "$file" || true)
subject=$(head -1 <<<"$msg")

# merges and reverts created by git/GitHub are exempt
grep -qE '^(Merge |Revert ")' <<<"$subject" && exit 0

fail() { echo "commit message rejected: $1" >&2; echo "  subject: $subject" >&2; echo "  expected: ':sparkles: feat(scope): imperative subject' (AGENTS.md Section 10)" >&2; exit 1; }

re='^:(sparkles|bug|lock|ambulance|recycle|memo|white_check_mark|wrench|art|fire): (feat|fix|refactor|docs|test|chore|style)(\([a-z0-9-]+\))?: [^A-Z.].{0,70}[^.]$'
grep -qE "$re" <<<"$subject" || fail "subject does not match the gitmoji + conventional commit format"
grep -q '—' <<<"$msg" && fail "em dash found (use colons, commas or separate sentences)"

if [ "$mode" != "--ci" ] && [ "${CLAUDECODE:-}" = "1" ]; then
  grep -qE '^Authored-By: [A-Za-z0-9-]+$' <<<"$msg" \
    || fail "AI-driven commit needs 'Authored-By: <GitHub username>' (no tool name, no email, not Co-Authored-By)"
  grep -qE '^Co-Authored-By:' <<<"$msg" \
    && fail "use 'Authored-By: <GitHub username>', not Co-Authored-By (AGENTS.md Section 10)"
fi

if grep -qiE '^(Co-)?Authored-By:.*(claude|anthropic)|noreply@anthropic\.com|Generated with .*Claude' <<<"$msg"; then
  fail "AI tool attribution found: remove the Claude/Anthropic line (AGENTS.md Section 10)"
fi
