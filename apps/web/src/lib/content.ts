import type { Vertragsstatus } from "@d4d/shared";

/**
 * Journey and FAQ copy for the demo retrieval in lib/mock/rag.ts. v1 lives in the repo (see implementation plan).
 * Every statement here comes from the internal 6-step journey notes. Camila should review wording
 * before pilot; anything not covered by those notes is deliberately left out.
 */

export interface JourneyStep {
  status: Vertragsstatus;
  number: number;
  title: string;
  summary: string;
  points: string[];
}

export const JOURNEY: JourneyStep[] = [
  {
    status: "kickoff",
    number: 2,
    title: "Kickoff Call & Festlegung der Konditionen",
    summary: "Gemeinsam legen wir die Grundlagen Ihres Mieterstrom-Projekts fest.",
    points: [
      "Basisdaten zu Objekt und Kontakt",
      "Messkonzept, zum Beispiel private Unterzähler oder ein virtueller Summenzähler (uSZ)",
      "Zählerdaten",
      "Preise: Der PV-Strom liegt typischerweise 3 bis 5 ct unter dem Reststrompreis, die Grundgebühr beträgt typischerweise rund 10 Euro pro Monat",
    ],
  },
  {
    status: "mieterstromvertraege",
    number: 3,
    title: "Abschluss der Mieterstromverträge",
    summary: "Die Daten Ihrer Mieter und Wohnungen bilden die Grundlage der Verträge.",
    points: ["Ein Vertrag pro Zähler", "Mieterdaten", "Standardkonditionen von Dach für Dach", "Abschläge"],
  },
  {
    status: "installation",
    number: 4,
    title: "Installation von Messtechnik & Solaranlage",
    summary: "Messtechnik und Solaranlage werden bei Ihnen installiert.",
    points: ["Termin, To-Dos mit Ihrem Fachbetrieb und die Fertigmeldung tragen Sie im Onboarding ein"],
  },
  {
    status: "kundenportal",
    number: 5,
    title: "Zugang zum Kundenportal",
    summary: "Sobald die Schritte 1 bis 4 abgeschlossen sind, erhalten Sie automatisch eine E-Mail mit Ihrem Zugang.",
    points: ["Optional bieten wir einen Onboarding-Termin an"],
  },
  {
    status: "jahresabrechnung",
    number: 6,
    title: "Jahresabrechnung",
    summary: "Die Jahresabrechnung erhalten Sie zu Beginn des folgenden Jahres.",
    points: [],
  },
];

export const FAQ: { q: string; a: string }[] = [
  {
    q: "Was ist Mieterstrom?",
    a: "Beim Mieterstrom wird der Solarstrom vom Dach direkt an die Mieter im Haus geliefert. Als Vermieter profitieren Sie von der Rendite, Dach für Dach begleitet Sie bei Planung und Umsetzung.",
  },
  {
    q: "Was ist ein Messkonzept?",
    a: "Das Messkonzept legt fest, wie Verbrauch und Erzeugung im Haus gemessen werden. Üblich sind zum Beispiel private Unterzähler oder ein virtueller Summenzähler (uSZ). Wir besprechen das passende Konzept im Kickoff Call mit Ihnen.",
  },
  {
    q: "Wie werden die Preise festgelegt?",
    a: "Die Preise legen wir im Kickoff Call gemeinsam fest. Typischerweise liegt der Arbeitspreis für PV-Strom 3 bis 5 ct unter dem Reststrompreis, die Grundgebühr beträgt typischerweise rund 10 Euro pro Monat. Die vereinbarten Werte finden Sie in Meine Daten im Schritt Mieterstromverträge, den Abschlag je Vertrag.",
  },
  {
    q: "Welche Daten pflege ich in Meine Daten?",
    a: "Meine Daten führt Sie in fünf Schritten durch das Onboarding: Basisdaten eingeben, Zähler erfassen, Mieterstromverträge aufsetzen, Installation durchführen und Kundenportal & Abrechnung. Jeder Schritt zeigt, ob er offen oder erledigt ist.",
  },
  {
    q: "Kann ich meine Daten selbst ändern?",
    a: "Ja, Sie können Ihre Angaben in allen Schritten selbst bearbeiten. Nur den Vertragsstatus, die neue Zählernummer und den Ablauf der Installation pflegt Dach für Dach.",
  },
  {
    q: "Wann erhalte ich die Jahresabrechnung?",
    a: "Die Jahresabrechnung erhalten Sie zu Beginn des folgenden Jahres.",
  },
];
