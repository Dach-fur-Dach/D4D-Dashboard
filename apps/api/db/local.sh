#!/usr/bin/env bash
# Recreates the local development database: a Postgres container with the Supabase stand-ins, all migrations
# applied through drizzle-kit (the same path as on Supabase), and the demo seed. Wipes any previous local data.
# Needs Docker. Usage: npm run db:local -w @d4d/api
set -euo pipefail

cd "$(dirname "$0")/.."
IMAGE="${PG_IMAGE:-postgres:17}"
NAME="${LOCAL_DB_NAME:-d4d-dev-db}"
PORT="${LOCAL_DB_PORT:-54329}"
export DATABASE_URL="postgres://postgres:postgres@localhost:${PORT}/postgres"

docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=postgres -p "127.0.0.1:${PORT}:5432" "$IMAGE" >/dev/null

psql_run() { docker exec -i "$NAME" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
until psql_run -c 'SELECT 1' >/dev/null 2>&1; do sleep 1; done

echo "== Supabase stand-ins"
psql_run <db/setup.sql
echo "== migrations (drizzle-kit migrate)"
npx drizzle-kit migrate
echo "== demo seed"
npx tsx src/db/seed.ts
echo "== ready: DATABASE_URL=${DATABASE_URL}"
