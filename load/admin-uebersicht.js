// GET /api/admin/uebersicht as the load-test admin (aal2 token): every Projekt with its rows in one response.
import { get, options as baseOptions, tokens } from "./lib/common.js";

export const options = baseOptions();

export default function () {
  get("/api/admin/uebersicht", tokens.admin.token, "GET /api/admin/uebersicht");
}
