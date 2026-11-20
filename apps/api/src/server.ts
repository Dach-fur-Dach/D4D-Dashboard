import { createApp } from "./app";
import { createTokenVerifier } from "./auth/token";
import { loadConfig } from "./config";
import { createDb } from "./db/client";
import { createLogger } from "./http/logger";

const config = loadConfig();
const { db, pool } = createDb(config.DATABASE_URL);
const logger = createLogger(config.LOG_LEVEL);
const app = createApp(config, db, createTokenVerifier(config), logger);

const server = app.listen(config.PORT, () => {
  logger.info({ port: config.PORT, demoLogins: config.DEMO_LOGINS }, "api listening");
});

function shutdown() {
  server.close(() => void pool.end());
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
