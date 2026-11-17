import type { RequestHandler } from "express";
import type { Config } from "./config";
import type { Db } from "./db/client";
import type { createGuards } from "./http/guards";

export interface Deps {
  config: Config;
  db: Db;
  guards: ReturnType<typeof createGuards>;
  projektAccess: RequestHandler;
}
