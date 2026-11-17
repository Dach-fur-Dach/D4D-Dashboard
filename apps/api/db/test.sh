#!/usr/bin/env bash
# Applies the migrations to a throwaway Postgres container and runs db/tests/*.sql against them.
# Needs Docker. Usage: npm run db:test -w @d4d/api
set -euo pipefail

cd "$(dirname "$0")/.."
IMAGE="${PG_IMAGE:-postgres:17}"
NAME="d4d-schema-test-$$"

docker run -d --rm --name "$NAME" -e POSTGRES_PASSWORD=test "$IMAGE" >/dev/null
trap 'docker stop "$NAME" >/dev/null 2>&1 || true' EXIT

psql_run() { docker exec -i "$NAME" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

for _ in $(seq 1 60); do
  docker exec "$NAME" pg_isready -U postgres -q && break
  sleep 1
done
# The image restarts once during init; wait until a real query works.
until psql_run -c 'SELECT 1' >/dev/null 2>&1; do sleep 1; done

echo "== setup (Supabase stand-ins)"
psql_run <db/setup.sql
echo "== migrations"
for f in drizzle/*.sql; do
  echo "   $f"
  psql_run <"$f"
done
psql_run <db/helpers.sql

for f in db/fixtures.sql db/tests/*.sql; do
  echo "== $f"
  psql_run -o /dev/null <"$f"
done

passed=$(psql_run -At -c "SELECT count(*) FROM t.result")
echo "== PASS: $passed assertions"

echo "== schema drift check (TypeScript schema vs generated migrations)"
# Runs on a copy so a failing check never leaves a stray migration behind.
# drizzle-kit prefixes "./" to the output path, so the copy must live under the current directory.
scratch="$(mktemp -d ./.drift-check.XXXXXX)"
trap 'docker stop "$NAME" >/dev/null 2>&1 || true; rm -rf "$scratch"' EXIT
cp -R drizzle "$scratch/drizzle"
if DRIZZLE_OUT="$scratch/drizzle" npx drizzle-kit generate --name=drift_check 2>&1 | grep -q "No schema changes"; then
  echo "   no drift"
else
  echo "   DRIFT: src/db/schema and drizzle/ disagree. Run 'npm run db:generate -w @d4d/api' and review the new migration."
  exit 1
fi
