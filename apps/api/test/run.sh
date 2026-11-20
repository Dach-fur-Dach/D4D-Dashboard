#!/usr/bin/env bash
# API integration tests against a throwaway seeded Postgres container (not the dev database). Needs Docker.
# Usage: npm test -w @d4d/api [-- <extra node test flags, e.g. --experimental-test-coverage>]
# Set TEST_DB_PORT when several checkouts run tests at once.
set -euo pipefail

cd "$(dirname "$0")/.."
export LOCAL_DB_NAME="d4d-api-test-$$"
export LOCAL_DB_PORT="${TEST_DB_PORT:-54339}"
trap 'docker rm -f "$LOCAL_DB_NAME" >/dev/null 2>&1 || true' EXIT

bash db/local.sh >/dev/null
export DATABASE_URL="postgres://postgres:postgres@localhost:${LOCAL_DB_PORT}/postgres"
# One file at a time: the files share this database and some assert row counts.
npx tsx --test --test-concurrency=1 "$@" test/*.test.ts
