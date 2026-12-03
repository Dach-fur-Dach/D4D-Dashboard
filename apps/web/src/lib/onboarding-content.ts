import type { OnboardingStepKey } from "@d4d/shared";
import { FAQ } from "@/lib/content";

/** Copy of the 5-step onboarding on /meine-daten. Statements about D4D's process should be reviewed before the pilot. */

export interface OnboardingFaq {
  q: string;
  a: string;
}

/** Reuses an answer from the general FAQ (lib/content.ts) so both pages say the same. */
function shared(q: string): OnboardingFaq {
  const item = FAQ.find((f) => f.q === q);
  if (!item) throw new Error(`FAQ entry missing in lib/content.ts: ${q}`);
  return item;
}

export const ONBOARDING_TITLE = "Onboarding";
export const ONBOARDING_SUBTITLE = "In fünf Schritten zu Ihrem Mieterstromprojekt. Wir begleiten Sie durch den gesamten Prozess.";

/**
 * Placeholder until D4D names a booking link (Calendly or similar). The address is not verified; see the session log.
 */
export const TERMIN_BUCHEN_HREF = "mailto:info@dachfuerdach.de?subject=Termin%20zum%20Kundenportal";
export const KICKOFF_BUCHEN_HREF = "mailto:info@dachfuerdach.de?subject=Kickoff-Call";

/** Placeholder files in apps/web/public/downloads until D4D provides the real documents. */
export const INSTALLATION_DOWNLOADS = [
  { label: "Installationsanleitung", href: "/downloads/installationsanleitung.pdf" },
  { label: "Übersicht der gelieferten Hardware", href: "/downloads/hardware-uebersicht.pdf" },
] as const;

export const ONBOARDING_FAQ: Record<OnboardingStepKey, OnboardingFaq[]> = {
  basisdaten: [
    {
      q: "Wofür benötigt Dach für Dach meine Basisdaten?",
      a: "Mit Ihrem Namen, der Objektadresse und Ihren Kontaktdaten setzen wir die Mieterstromverträge auf, melden das Projekt beim Netzbetreiber an und erreichen Sie bei Rückfragen.",
    },
    {
      q: "Was trage ich als Rechnungsadresse ein?",
      a: "Nur eine Adresse, die von der Objektadresse abweicht, zum Beispiel Ihre Verwaltungs- oder Firmenadresse. Bleiben die grau hinterlegten Felder leer, verwenden wir die Objektadresse.",
    },
    {
      q: "Was bedeutet die Kleinunternehmerregelung für mein Projekt?",
      a: "Als Kleinunternehmer stellen Sie keine Umsatzsteuer in Rechnung. Sind Sie umsatzsteuerpflichtig, schalten Sie die Regelung aus und geben Ihre USt-ID an. Im Zweifel klären Sie die Frage mit Ihrer Steuerberatung.",
    },
    {
      q: "Kann ich meine E-Mail-Adresse selbst ändern?",
      a: "Ihre E-Mail-Adresse ist zugleich Ihr Zugang zum Portal. Damit niemand Ihr Konto übernehmen kann, ändert Dach für Dach sie für Sie. Schreiben Sie uns einfach.",
    },
  ],
  zaehler: [
    {
      q: "Welche Zähler muss ich erfassen?",
      a: "Jeden Zähler, der am Mieterstrom teilnehmen soll: die Zähler der Wohnungen und auch Zähler ohne Mieter, zum Beispiel Allgemeinstrom oder Wärmepumpe. Für jeden dieser Zähler entsteht später ein eigener Stromvertrag.",
    },
    {
      q: "Woran erkenne ich den Zählertyp?",
      a: "Ein eHZ (elektronischer Haushaltszähler) wird auf eine Kontaktplatte gesteckt. Ein 3-Punkt-Zähler ist mit drei Schrauben befestigt. Wenn Sie unsicher sind, lassen Sie das Feld leer, Ihr Fachbetrieb kann das beim Termin klären.",
    },
    {
      q: "Wo finde ich die alte Zählernummer?",
      a: "Die Zählernummer steht auf dem Typenschild des Zählers und auf der letzten Stromrechnung der Wohnung. Die neue Zählernummer vergibt Dach für Dach, sie erscheint hier, sobald sie feststeht.",
    },
    {
      q: "Was bedeutet das Häkchen Mieterstrom?",
      a: "Zähler mit Häkchen erhalten im nächsten Schritt einen Mieterstromvertrag. Entfernen Sie das Häkchen, wenn ein Zähler zwar im Haus ist, aber keinen Mieterstrom beziehen soll.",
    },
    shared("Was ist ein Messkonzept?"),
  ],
  vertraege: [
    {
      q: "Warum hat jeder Zähler einen eigenen Vertrag?",
      a: "Abgerechnet wird je Zähler. So hat jeder Vertrag seine eigenen Preise, seinen geschätzten Verbrauch und seinen eigenen Abschlag. Bei Zählern ohne Mieter, etwa Allgemeinstrom oder Wärmepumpe, sind Sie selbst Vertragspartner.",
    },
    {
      q: "Woher kommen die vorgeschlagenen Preise?",
      a: "Die Standardkonditionen sind die Empfehlung von Dach für Dach aus Ihrer Wirtschaftlichkeitsrechnung. Sie können sie übernehmen oder anpassen. Ein neuer Vertrag übernimmt die Werte, die zu diesem Zeitpunkt gelten.",
    },
    {
      q: "Wie wird der Abschlag berechnet?",
      a: "Aus dem geschätzten Jahresverbrauch, dem Anteil an PV-Strom, den beiden Arbeitspreisen und der Grundgebühr, umgerechnet auf einen Monat und auf volle Euro aufgerundet. Sie können den Abschlag je Vertrag anpassen.",
    },
    {
      q: "Wie lange dauert die Unterschrift durch meine Mieter?",
      a: "Das hängt von Ihren Mietern ab. Setzen Sie den Status auf „Wartet auf Unterschrift“, sobald der Vertrag verschickt ist, und auf „Unterschrieben“, sobald er zurück ist. So sehen Sie jederzeit, was noch fehlt.",
    },
  ],
  installation: [
    {
      q: "Wer installiert die Messtechnik?",
      a: "Ihr Fachbetrieb setzt die Zähler und baut die Hardware von Dach für Dach ein. Wir schicken die Hardware direkt an den Fachbetrieb und unterstützen bei Fragen zur Installation.",
    },
    {
      q: "Was mache ich mit den To-Dos?",
      a: "Die Liste hilft Ihnen, die Punkte mit Ihrem Fachbetrieb abzustimmen. Haken Sie erledigte Punkte ab. Wenn alles erledigt ist, benachrichtigen Sie uns mit einem Klick.",
    },
    {
      q: "Was passiert, nachdem ich Dach für Dach benachrichtigt habe?",
      a: "Wir prüfen, ob die Messdaten bei uns ankommen. Den Fortschritt sehen Sie unter „Ablauf der Installation“. Sobald die Prüfung abgeschlossen ist, ist dieser Schritt erledigt.",
    },
    {
      q: "Wie reiche ich die Dokumentation der Installation ein?",
      a: "Das Hochladen im Portal folgt in Kürze. Bis dahin schicken Sie die Dokumentation bitte per E-Mail an Ihre Ansprechperson bei Dach für Dach.",
    },
  ],
  portal: [
    {
      q: "Wann wird das Kundenportal freigeschaltet?",
      a: "Sobald die Schritte 1 bis 4 abgeschlossen sind, schaltet Dach für Dach Ihr Portal frei. Sie erhalten dann eine E-Mail und sehen Immobilien, Wohneinheiten, Abrechnung, Zähler und Reststrom.",
    },
    shared("Wann erhalte ich die Jahresabrechnung?"),
  ],
};

/** Questions shown directly in the sections of step 5. */
export const MIETER_HINZUFUEGEN_FAQ: OnboardingFaq[] = [
  {
    q: "Muss ich meinen Mietern das Portal separat erklären?",
    a: "Nein. Sobald der Zugang für Mieter verfügbar ist, erhalten Ihre Mieter mit der Einladung eine kurze Anleitung. Bei Fragen wenden sie sich direkt an Dach für Dach.",
  },
];

export const TERMIN_FAQ: OnboardingFaq[] = [
  {
    q: "Gibt es eine App?",
    a: "Nein, das Kundenportal läuft im Browser und passt sich an Smartphone, Tablet und Computer an.",
  },
];

export const MIETERWECHSEL_FAQ: OnboardingFaq[] = [
  {
    q: "Warum sehe ich im Portal nur den Namen des aktuellen Mieters?",
    a: "Die Übersicht zeigt, wer den Zähler heute nutzt. Frühere Mieter bleiben mit ihrem Zeitraum in der Historie des Zählers erhalten und werden weiter korrekt abgerechnet.",
  },
  {
    q: "Warum wird der Verbrauch nicht automatisch zwischen altem und neuem Mieter aufgeteilt?",
    a: "Abgerechnet wird nach dem Zählerstand am Tag des Wechsels. Nur mit diesem Stand ist die Abrechnung für beide Mieter genau. Bitte notieren Sie ihn bei der Übergabe der Wohnung.",
  },
  {
    q: "Welche Unterlagen benötigt Dach für Dach bei einem Mieterwechsel?",
    a: "Das Auszugs- und Einzugsdatum, den Zählerstand am Tag des Wechsels, den Namen des neuen Mieters und dessen unterschriebenen Mieterstromvertrag.",
  },
  {
    q: "Was passiert, nachdem ich die Unterlagen eingereicht habe?",
    a: "Der Vertrag des bisherigen Mieters endet zum Auszugsdatum, der neue Vertrag übernimmt die aktuellen Standardkonditionen. Beide Verträge bleiben im Schritt Mieterstromverträge sichtbar, der alte mit seinem Enddatum.",
  },
  {
    q: "Muss ich für die Jahresabrechnung selbst etwas einreichen?",
    a: "Nein. Die Jahresabrechnung erstellt Dach für Dach aus den Messdaten. Sie müssen nur Mieterwechsel rechtzeitig angeben.",
  },
  {
    q: "Was passiert bei einem Mieterwechsel während des Abrechnungszeitraums?",
    a: "Jeder Mieter erhält eine eigene Abrechnung für die Zeit, in der er den Zähler genutzt hat.",
  },
];
