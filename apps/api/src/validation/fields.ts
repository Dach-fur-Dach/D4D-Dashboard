import { z } from "zod";

export const uuid = z.string().uuid();

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum im Format JJJJ-MM-TT angeben");

/** Optional free text. An empty string clears the field (stored as NULL). */
export const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

export const requiredText = (max = 200) => z.string().trim().min(1, "Pflichtfeld").max(max);

export const plz = z.string().regex(/^\d{5}$/, "Fünfstellige PLZ angeben");

export const email = z.string().trim().toLowerCase().email("Gültige E-Mail-Adresse angeben");

/** Mirrors MAX_EUR_PER_KWH in the schema: catches ct/kWh typed into a EUR/kWh field. */
export const eurPerKwh = z.number().min(0).max(2, "Preis in EUR pro kWh angeben, nicht in Cent");

export const euro = z.number().min(0).max(1_000_000);

/** A PATCH with nothing to change is a client bug, not a silent no-op. */
export const nonEmpty = <T extends z.ZodRawShape>(shape: z.ZodObject<T>) =>
  shape.strict().refine((v) => Object.values(v).some((x) => x !== undefined), { message: "Keine Änderungen angegeben" });

/** Column names of the fields a PATCH sets. Audit entries store these, never the values. */
export function changedFields(input: Record<string, unknown>): string[] {
  return Object.keys(input).filter((k) => input[k] !== undefined);
}
