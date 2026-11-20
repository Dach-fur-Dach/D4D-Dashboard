// GET /api/projekte as a random load-test kunde: the landlord's list of buildings.
import { get, options as baseOptions, randomItem, tokens } from "./lib/common.js";

export const options = baseOptions();

export default function () {
  get("/api/projekte", randomItem(tokens.kunden).token, "GET /api/projekte");
}
