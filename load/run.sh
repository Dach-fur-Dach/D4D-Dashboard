#!/usr/bin/env bash
# Runs one k6 script in Docker against the local API. Usage: load/run.sh projekte|projekt-detail|admin-uebersicht
# Never point BASE_URL at Render, Vercel or Supabase: load tests run against a local API and a local database only.
set -euo pipefail

cd "$(dirname "$0")"
SCRIPT="${1:?usage: load/run.sh <script name without .js>}"
K6_IMAGE="grafana/k6:1.3.0"

BASE_URL="${BASE_URL:-http://host.docker.internal:4055}"
if ! [[ "$BASE_URL" =~ ^http://(localhost|127\.0\.0\.1|host\.docker\.internal):[0-9]+$ ]]; then
  echo "Refusing BASE_URL ${BASE_URL}: load tests run against a local API only" >&2
  exit 1
fi
export BASE_URL

docker run --rm -i \
  -v "$PWD:/load" \
  -e BASE_URL -e PEAK_RPS -e MAX_VUS \
  "$K6_IMAGE" run --summary-export "/load/out/${SCRIPT}-summary.json" "/load/${SCRIPT}.js"
