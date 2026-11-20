// One building and its child lists, as the kunde who owns it. Each iteration requests one of the five routes,
// so the arrival rate is the request rate. Per-route thresholds make k6 print each route on its own.
import { get, options as baseOptions, randomItem, tokens } from "./lib/common.js";

const ROUTES = ["", "/wohnungen", "/zaehler", "/stromvertraege", "/abrechnungen"];
const endpointOf = (suffix) => `GET /api/projekte/:id${suffix}`;

export const options = baseOptions(
  Object.fromEntries(ROUTES.map((s) => [`http_req_duration{endpoint:${endpointOf(s)}}`, ["p(95)<200"]])),
);

export default function () {
  const kunde = randomItem(tokens.kunden);
  const suffix = randomItem(ROUTES);
  get(`/api/projekte/${kunde.projektId}${suffix}`, kunde.token, endpointOf(suffix));
}
