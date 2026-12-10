import { z } from "zod";

/** "Fehler melden": what a signed-in user reports, mailed to D4D. Role and email come from the session, not from here. */
export const FEHLER_KATEGORIEN = ["darstellung", "daten_falsch", "funktion", "login", "sonstiges"] as const;
export const FEHLER_KATEGORIE_LABEL: Record<(typeof FEHLER_KATEGORIEN)[number], string> = {
  darstellung: "Darstellung",
  daten_falsch: "Daten falsch",
  funktion: "Funktion geht nicht",
  login: "Login/Zugang",
  sonstiges: "Sonstiges",
};

export const FEHLER_DRINGLICHKEITEN = ["niedrig", "mittel", "hoch", "blockiert"] as const;
export const FEHLER_DRINGLICHKEIT_LABEL: Record<(typeof FEHLER_DRINGLICHKEITEN)[number], string> = {
  niedrig: "Niedrig",
  mittel: "Mittel",
  hoch: "Hoch",
  blockiert: "Blockiert die Arbeit",
};

/** About 4 MB of image once decoded. The route's body limit sits just above it. */
export const SCREENSHOT_MAX_CHARS = 5_500_000;

export const fehlermeldungSchema = z
  .object({
    kategorie: z.enum(FEHLER_KATEGORIEN),
    dringlichkeit: z.enum(FEHLER_DRINGLICHKEITEN),
    beschreibung: z.string().trim().min(1, "Bitte beschreiben Sie den Fehler").max(5000, "Maximal 5000 Zeichen"),
    /** A PNG or JPEG data URL, or null when the user left the screenshot out. */
    screenshot: z
      .string()
      .max(SCREENSHOT_MAX_CHARS, "Bildschirmfoto zu groß")
      .regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/, "Kein gültiges Bildschirmfoto")
      .nullable(),
    kontext: z
      .object({
        url: z.string().max(500),
        projektId: z.string().max(50).nullable(),
        userAgent: z.string().max(500),
        viewport: z.string().max(50),
        zeitpunkt: z.string().max(40),
        appVersion: z.string().max(50),
      })
      .strict(),
  })
  .strict();
export type Fehlermeldung = z.infer<typeof fehlermeldungSchema>;
