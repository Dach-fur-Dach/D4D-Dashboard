import { createHash } from "node:crypto";

/** Pinned with subresource integrity, so a changed file on the CDN is refused by the browser. Hashes from cdnjs, checked against the files. */
const SWAGGER_UI = "https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.34.1";
const BUNDLE_SRI = "sha512-2+lM3qNKYWXlTD01wPut1pXAsFvzxKOrcqBBolbmoBdUcp9hOP0CNzwYKiXIrfBLTW++ok5fnkey3WBuSNzMyA==";
const CSS_SRI = "sha512-nZDscsmqsIQ1y2GLakXG/sO/wl37phhDJvZQS1cMKbWrTfSLZrlJNM002ut5kfAKJX6jyw5by3+5AjZYDpLjYA==";

/** Relative, so /api/docs loads /api/openapi.json and /api/v1/docs loads /api/v1/openapi.json. */
const INIT_SCRIPT = `window.ui = SwaggerUIBundle({ url: "openapi.json", dom_id: "#swagger-ui" });`;
const INIT_SHA = createHash("sha256").update(INIT_SCRIPT).digest("base64");

export const DOCS_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>D4D Portal API</title>
<link rel="stylesheet" href="${SWAGGER_UI}/swagger-ui.min.css" integrity="${CSS_SRI}" crossorigin="anonymous">
</head>
<body>
<div id="swagger-ui"></div>
<script src="${SWAGGER_UI}/swagger-ui-bundle.min.js" integrity="${BUNDLE_SRI}" crossorigin="anonymous"></script>
<script>${INIT_SCRIPT}</script>
</body>
</html>
`;

/** Only for the docs page: the API sends no CSP elsewhere because it serves JSON only. */
export const DOCS_CSP = [
  "default-src 'none'",
  // The exact Swagger UI folder, not all of cdnjs: other libraries there could be loaded as script gadgets.
  `script-src ${SWAGGER_UI}/ 'sha256-${INIT_SHA}'`,
  // Swagger UI sets inline styles on its elements at runtime.
  `style-src ${SWAGGER_UI}/ 'unsafe-inline'`,
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");
