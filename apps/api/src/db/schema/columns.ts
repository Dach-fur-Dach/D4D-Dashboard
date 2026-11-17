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
 * Address columns are all set or all null, so a half-filled address cannot be stored.
 * coalesce: a NULL plz makes the regex NULL, and a NULL check result would pass.
 */
export const addressComplete = (strasse: string, hausnummer: string, plz: string, ort: string) =>
  sql.raw(
    `(${strasse} IS NULL AND ${hausnummer} IS NULL AND ${plz} IS NULL AND ${ort} IS NULL) OR ` +
      `(${strasse} IS NOT NULL AND ${hausnummer} IS NOT NULL AND ${ort} IS NOT NULL ` +
      `AND coalesce(${plz} ~ '${PLZ_PATTERN}', false) ` +
      `AND btrim(${strasse}) <> '' AND btrim(${hausnummer}) <> '' AND btrim(${ort}) <> '')`,
  );
