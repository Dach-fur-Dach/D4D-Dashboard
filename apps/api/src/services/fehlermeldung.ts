import { FEHLER_DRINGLICHKEIT_LABEL, FEHLER_KATEGORIE_LABEL, type Fehlermeldung } from "@d4d/shared";
import type { Logger } from "pino";
import type { Principal } from "../auth/principal";
import type { Config } from "../config";
import { HttpError } from "../http/errors";

const RESEND_URL = "https://api.resend.com/emails";

/** Plain text only: the description is user input and must not become HTML in D4D's inbox. */
function mailText(p: Principal, m: Fehlermeldung): string {
  const k = m.kontext;
  return [
    `Kategorie: ${FEHLER_KATEGORIE_LABEL[m.kategorie]}`,
    `Dringlichkeit: ${FEHLER_DRINGLICHKEIT_LABEL[m.dringlichkeit]}`,
    `Gemeldet von: ${p.email ?? "ohne E-Mail"} (${p.role}, Nutzer ${p.userId})`,
    "",
    m.beschreibung,
    "",
    `Seite: ${k.url}`,
    `Projekt: ${k.projektId ?? "keins"}`,
    `Zeitpunkt: ${k.zeitpunkt}`,
    `Fenster: ${k.viewport}`,
    `Browser: ${k.userAgent}`,
    `App-Version: ${k.appVersion}`,
    `Bildschirmfoto: ${m.screenshot ? "im Anhang" : "keins"}`,
  ].join("\n");
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);

/** The schema checks the data URL's shape; this checks the bytes, so no other file type rides along as an image. */
function attachment(dataUrl: string) {
  const content = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const start = Buffer.from(content.slice(0, 8), "base64");
  if (start.subarray(0, 4).equals(PNG)) return { filename: "bildschirmfoto.png", content };
  if (start.subarray(0, 3).equals(JPEG)) return { filename: "bildschirmfoto.jpg", content };
  throw new HttpError(400, "validation");
}

/** Mails the report to D4D through Resend. Without the three settings the feature is off and answers 503. */
export async function sendFehlermeldung(config: Config, log: Logger, p: Principal, m: Fehlermeldung): Promise<void> {
  const { RESEND_API_KEY, BUG_REPORT_TO, BUG_REPORT_FROM } = config;
  if (!RESEND_API_KEY || !BUG_REPORT_TO || !BUG_REPORT_FROM) throw new HttpError(503, "fehlermeldung_nicht_konfiguriert");
  const anhang = m.screenshot ? [attachment(m.screenshot)] : undefined;
  const res = await fetch(RESEND_URL, {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: { authorization: `Bearer ${RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: BUG_REPORT_FROM,
      to: [BUG_REPORT_TO],
      ...(p.email && { reply_to: p.email }),
      subject: `Fehlermeldung (${FEHLER_DRINGLICHKEIT_LABEL[m.dringlichkeit]}): ${FEHLER_KATEGORIE_LABEL[m.kategorie]}`,
      text: mailText(p, m),
      ...(anhang && { attachments: anhang }),
    }),
  }).catch((e: unknown) => {
    log.error({ errName: e instanceof Error ? e.name : "unknown" }, "bug report mail unreachable");
    throw new HttpError(502, "fehlermeldung_fehlgeschlagen");
  });
  if (!res.ok) {
    log.error({ status: res.status }, "bug report mail failed");
    throw new HttpError(502, "fehlermeldung_fehlgeschlagen");
  }
}
