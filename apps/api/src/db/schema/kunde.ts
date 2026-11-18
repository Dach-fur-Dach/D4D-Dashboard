import { sql } from "drizzle-orm";
import { boolean, check, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "./auth";
import { addressPartsValid, createdAt, id, updatedAt } from "./columns";
import { userRole } from "./enums";

/** One row per login. The role lives here, never in user-editable Supabase metadata. */
export const profile = pgTable("profile", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  role: userRole("role").notNull(),
  createdAt: createdAt(),
}).enableRLS();

/**
 * The landlord. Created by an admin before the landlord has a login, so userId stays null until the invitation is accepted.
 * Tax status, contact person and billing address live here once, not per Projekt (decided 2026-11-10).
 */
export const kunde = pgTable(
  "kunde",
  {
    id: id(),
    // References profile, not auth.users: deleting a profile unlinks the Kunde, so a login cannot be re-created with another role while still linked.
    userId: uuid("user_id")
      .unique()
      .references(() => profile.userId, { onDelete: "set null" }),
    // Name and email may be missing after the sheet import. A Kunde without email cannot link a login until an admin adds it.
    vorname: text("vorname"),
    nachname: text("nachname"),
    firma: text("firma"),
    email: text("email"),
    telefon: text("telefon"),
    rechnungsStrasse: text("rechnungs_strasse"),
    rechnungsHausnummer: text("rechnungs_hausnummer"),
    rechnungsPlz: text("rechnungs_plz"),
    rechnungsOrt: text("rechnungs_ort"),
    umsatzsteuerpflichtig: boolean("umsatzsteuerpflichtig"),
    ustId: text("ust_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("kunde_email_lower_key").on(sql`lower(${t.email})`),
    check("kunde_name_not_blank", sql`btrim(${t.vorname}) <> '' AND btrim(${t.nachname}) <> ''`),
    check("kunde_email_shape", sql`${t.email} ~ '^[^@\\s]+@[^@\\s]+$'`),
    check(
      "kunde_rechnungsadresse_valid",
      addressPartsValid("rechnungs_strasse", "rechnungs_hausnummer", "rechnungs_plz", "rechnungs_ort"),
    ),
    check(
      "kunde_ust_id_when_pflichtig",
      // coalesce: a NULL ust_id makes the regex NULL, and a NULL check result would pass.
      sql`${t.umsatzsteuerpflichtig} IS NOT TRUE OR coalesce(replace(${t.ustId}, ' ', '') ~ '^DE[0-9]{9}$', false)`,
    ),
  ],
).enableRLS();
