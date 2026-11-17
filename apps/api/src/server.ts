import { createApp } from "./app";
import { createTokenVerifier } from "./auth/token";
import { loadConfig } from "./config";
import { createDb } from "./db/client";

const config = loadConfig();
const { db, pool } = createDb(config.DATABASE_URL);
const app = createApp(config, db, createTokenVerifier(config));

const server = app.listen(config.PORT, () => {
  console.log(`api listening on :${config.PORT}${config.DEMO_LOGINS ? " (demo logins on)" : ""}`);
});

function shutdown() {
  server.close(() => void pool.end());
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
