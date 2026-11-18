import { sql } from "drizzle-orm";
import { timestamp, uuid } from "drizzle-orm/pg-core";

export const id = () => uuid("id").primaryKey().defaultRandom();

export const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** Kept current by the set_updated_at trigger in the hardening migration, not by application code. */
export const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const PLZ_PATTERN = "^[0-9]{5}$";

/** Prices are euro per kWh. The upper bound rejects ct/kWh values (27 instead of 0.27) instead of storing them silently. */
export const MAX_EUR_PER_KWH = 2;

/**
 * Each address part may be missing on its own (imported data is filled in later from the dashboard, decided 2026-11-18),
 * but a part that is set must not be blank and a set PLZ must have five digits.
 */
export const addressPartsValid = (strasse: string, hausnummer: string, plz: string, ort: string) =>
  sql.raw(
    `(${strasse} IS NULL OR btrim(${strasse}) <> '') AND (${hausnummer} IS NULL OR btrim(${hausnummer}) <> '') ` +
      `AND (${ort} IS NULL OR btrim(${ort}) <> '') AND (${plz} IS NULL OR ${plz} ~ '${PLZ_PATTERN}')`,
  );
