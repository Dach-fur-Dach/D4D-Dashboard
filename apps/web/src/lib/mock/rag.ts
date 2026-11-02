import type { ChatSource, ChatTrace } from "@d4d/shared";
import { FAQ, JOURNEY } from "@/lib/content";

/**
 * DEMO RETRIEVAL. Stands in for the hosted RAG service: a keyword-overlap search over the FAQ and the
 * journey steps, and an extractive answer (no language model). The shape of the flow is the real one:
 * question -> retrieve chunks with scores -> compose answer with sources -> stream it back.
 */

interface Chunk {
  id: string;
  title: string;
  text: string;
  href: string;
}

const CHUNKS: Chunk[] = [
  ...FAQ.map((f, i) => ({ id: `faq-${i}`, title: f.q, text: f.a, href: "/fragen-antworten" })),
  ...JOURNEY.map((s) => ({
    id: `step-${s.number}`,
    title: `Schritt ${s.number}: ${s.title}`,
    text: [s.summary, ...s.points.map((p) => `- ${p}`)].join("\n"),
    href: "/uebersicht",
  })),
];

const STOP = new Set(
  "der die das den dem des ein eine einen einem einer und oder aber ist sind war wird werden wie was wer wo wann wieso warum welche welcher welches ich mein meine meinen meinem mir mich uns unser wir sie ihr ihre ihren ihrem es zu zum zur im in am an auf für von mit bei nach aus als auch noch nur kann können muss müssen soll sollen gibt habe haben hat hoch viel".split(
    " ",
  ),
);

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ä/g, "a")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/[^a-z0-9\s-]/g, " ");

function tokens(s: string): string[] {
  return norm(s)
    .split(/[\s-]+/)
    .filter((t) => t.length > 2 && !STOP.has(t));
}

/** Prefix match in either direction (cheap stand-in for stemming: "zähler" ~ "zählern"). */
const match = (a: string, b: string) => (a.length >= 4 && b.length >= 4 ? a.startsWith(b) || b.startsWith(a) : a === b);

export interface Retrieval {
  hits: (Chunk & { score: number })[];
  trace: ChatTrace["retrieved"];
}

export function retrieve(question: string, k = 3, threshold = 0.34): Retrieval {
  const q = [...new Set(tokens(question))];
  if (q.length === 0) return { hits: [], trace: [] };
  const scored = CHUNKS.map((c) => {
    const title = tokens(c.title);
    const body = tokens(c.text);
    let s = 0;
    for (const t of q) {
      if (title.some((x) => match(x, t))) s += 1.6;
      else if (body.some((x) => match(x, t))) s += 1;
    }
    return { ...c, score: Math.min(1, s / (q.length * 1.6)) };
  })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
  return {
    hits: scored.filter((c) => c.score >= threshold),
    trace: scored.map((c) => ({ id: c.id, title: c.title, score: Math.round(c.score * 100) / 100 })),
  };
}

const GREETING = /^\s*(hallo|hi|hey|guten (tag|morgen|abend)|moin|servus)\b/i;

export function composeAnswer(question: string, hits: Retrieval["hits"]): { text: string; sources: ChatSource[]; handoff: boolean } {
  if (GREETING.test(question) && hits.length === 0) {
    return {
      text: "Hallo! Ich beantworte Fragen rund um Ihr Mieterstrom-Projekt, zum Beispiel zu Messkonzept, Preisen oder den nächsten Schritten. Was möchten Sie wissen?",
      sources: [],
      handoff: false,
    };
  }
  if (hits.length === 0) {
    return {
      text: "Dazu finde ich in unserer Wissensbasis keine verlässliche Antwort. Bevor ich etwas Falsches sage, empfehle ich ein kurzes Gespräch mit unserem Team.",
      sources: [],
      handoff: true,
    };
  }
  const top = hits[0];
  const extra = hits.length > 1 ? `\n\nVerwandt: ${hits.slice(1).map((h) => h.title).join(" · ")}` : "";
  return {
    text: `${top.text}${extra}`,
    sources: hits.map((h) => ({ id: h.id, title: h.title, excerpt: h.text.replace(/\n- /g, " ").slice(0, 140), href: h.href })),
    handoff: false,
  };
}
