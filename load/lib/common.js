// Shared k6 setup for the read-heavy routes. Runs inside the grafana/k6 container with the load/ folder mounted at /load.
import http from "k6/http";
import { check } from "k6";

export const BASE_URL = __ENV.BASE_URL || "http://host.docker.internal:4055";
// Same rule as run.sh, for runs that call k6 directly: never Render, Vercel or Supabase.
if (!/^http:\/\/(localhost|127\.0\.0\.1|host\.docker\.internal):[0-9]+$/.test(BASE_URL)) {
  throw new Error(`Refusing BASE_URL ${BASE_URL}: load tests run against a local API only`);
}
const PEAK_RPS = Number(__ENV.PEAK_RPS || 300);

/** Written by `npm run db:seed:load -w @d4d/api`. Gitignored: the tokens are local test credentials. */
export const tokens = JSON.parse(open(__ENV.TOKENS_FILE || "/load/out/tokens.json"));

/** Ramping arrival rate: k6 starts requests at the target rate whether or not earlier ones finished (open model). */
export function options(extraThresholds = {}) {
  return {
    scenarios: {
      ramp: {
        executor: "ramping-arrival-rate",
        startRate: 10,
        timeUnit: "1s",
        preAllocatedVUs: 100,
        maxVUs: Number(__ENV.MAX_VUS || 600),
        stages: [
          { duration: "30s", target: Math.round(PEAK_RPS / 3) },
          { duration: "30s", target: PEAK_RPS },
          { duration: "60s", target: PEAK_RPS },
        ],
      },
    },
    thresholds: {
      http_req_duration: ["p(95)<200"],
      http_req_failed: ["rate<0.01"],
      ...extraThresholds,
    },
    summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"],
  };
}

export function get(path, token, endpoint) {
  const res = http.get(`${BASE_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    tags: { endpoint, name: endpoint },
  });
  check(res, { "status 200": (r) => r.status === 200 });
  return res;
}

export const randomItem = (items) => items[Math.floor(Math.random() * items.length)];
