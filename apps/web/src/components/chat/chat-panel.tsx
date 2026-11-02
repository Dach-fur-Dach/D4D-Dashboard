"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarPlus, ChevronDown, FileText, Loader2, RotateCcw, Send, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import type { ChatMessage, ChatTrace } from "@d4d/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

export const SUGGESTIONS = [
  "Was ist ein Messkonzept?",
  "Wie werden die Preise festgelegt?",
  "Wann bekomme ich die Jahresabrechnung?",
  "Was ist Mieterstrom?",
];

interface Pending {
  status: string;
  retrieved?: ChatTrace["retrieved"];
  text: string;
}

function Trace({ trace }: { trace: ChatTrace }) {
  return (
    <details className="group mt-3 text-[12px] leading-[18px] text-ink-soft">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded-sm font-semibold hover:text-ink">
        <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" aria-hidden /> So entstand die Antwort
      </summary>
      <ol className="mt-2 space-y-1 rounded-md bg-black/[0.04] p-3">
        <li>1. Frage empfangen</li>
        <li>
          2. Wissensbasis durchsucht: {trace.retrieved.length === 0 ? "keine Treffer" : `${trace.retrieved.length} Treffer`}
          <ul className="mt-1 space-y-0.5 pl-4">
            {trace.retrieved.map((r) => (
              <li key={r.id} className="flex justify-between gap-3">
                <span className="truncate">{r.title}</span>
                <span className="tabular-nums">Relevanz {r.score.toLocaleString("de-DE")}</span>
              </li>
            ))}
          </ul>
        </li>
        <li>3. Antwort aus den besten Treffern zusammengesetzt ({trace.ms} ms)</li>
      </ol>
    </details>
  );
}

function Bubble({ m, onFeedback, onBook }: { m: ChatMessage; onFeedback: (id: string, v: "up" | "down" | null) => void; onBook: () => void }) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-[18px] rounded-br-sm bg-brand px-4 py-2.5 text-[15px] leading-6 text-on-brand">{m.content}</p>
      </div>
    );
  }
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-secondary" aria-hidden>
        <Sparkles className="size-4" />
      </span>
      <div className="min-w-0 max-w-[85%]">
        <div className="rounded-[18px] rounded-tl-sm bg-white px-4 py-3 text-[15px] leading-6 shadow-[0_1px_2px_rgba(40,40,30,0.06),inset_0_0_0_1px_rgba(40,40,30,0.06)]">
          <p className="whitespace-pre-wrap">{m.content}</p>
          {m.sources && m.sources.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Quellen">
              {m.sources.map((s) => (
                <Link
                  key={s.id}
                  href={s.href ?? "#"}
                  title={s.excerpt}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-[999px] bg-brand-light px-2.5 py-1 text-[12px] font-semibold leading-[18px] hover:brightness-95"
                >
                  <FileText className="size-3 shrink-0" aria-hidden />
                  <span className="truncate">{s.title}</span>
                </Link>
              ))}
            </div>
          )}
          {m.handoff && (
            <Button className="mt-3" size="sm" onClick={onBook}>
              <CalendarPlus className="size-4" aria-hidden /> Termin mit dem Team buchen
            </Button>
          )}
          {m.trace && <Trace trace={m.trace} />}
        </div>
        <div className="mt-1 flex items-center gap-1 pl-1" role="group" aria-label="Antwort bewerten">
          {(["up", "down"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={m.feedback === v}
              aria-label={v === "up" ? "Hilfreich" : "Nicht hilfreich"}
              onClick={() => onFeedback(m.id, m.feedback === v ? null : v)}
              className={cn("rounded-sm p-1.5 text-ink-soft hover:bg-black/5 hover:text-ink", m.feedback === v && "bg-brand-light text-ink")}
            >
              {v === "up" ? <ThumbsUp className="size-3.5" aria-hidden /> : <ThumbsDown className="size-3.5" aria-hidden />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ChatPanel({ initialQuestion, onBook }: { initialQuestion?: string; onBook: () => void }) {
  const toast = useToast();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<Pending>();
  const scroller = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const busy = !!pending;

  useEffect(() => {
    let live = true; // StrictMode runs this twice: a stale history must not overwrite newer messages
    api.chat.history().then((h) => {
      if (!live) return;
      setMessages(h);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages, pending]);

  const send = useCallback(
    async (q: string) => {
      const question = q.trim();
      if (!question) return;
      setDraft("");
      setMessages((m) => [...m, { id: `tmp-${Date.now()}`, role: "user", content: question, at: new Date().toISOString() }]);
      setPending({ status: "Frage wird gesendet", text: "" });
      try {
        const reply = await api.chat.ask(question, (e) => {
          setPending((p) => {
            const cur = p ?? { status: "", text: "" };
            if (e.type === "status") return { ...cur, status: e.text };
            if (e.type === "retrieved") return { ...cur, retrieved: e.chunks };
            return { ...cur, text: cur.text + e.text };
          });
        });
        setMessages((m) => [...m, reply]);
      } catch (err) {
        toast.push({ tone: "danger", title: "Die Frage konnte nicht beantwortet werden", description: err instanceof Error ? err.message : undefined });
      } finally {
        setPending(undefined);
      }
    },
    [toast],
  );

  // a question handed over from the Übersicht ("Schnelle Frage") is asked once, after history has loaded
  useEffect(() => {
    if (loaded && initialQuestion && !started.current) {
      started.current = true;
      void send(initialQuestion);
    }
  }, [loaded, initialQuestion, send]);

  async function feedback(id: string, v: "up" | "down" | null) {
    setMessages((m) => m.map((x) => (x.id === id ? { ...x, feedback: v } : x)));
    await api.chat.feedback(id, v);
  }

  async function clear() {
    await api.chat.clear();
    setMessages([]);
  }

  const empty = loaded && messages.length === 0 && !pending;

  return (
    <section aria-label="Fragen stellen" className="glass-inner flex h-[min(70dvh,680px)] min-h-[460px] flex-col overflow-hidden rounded-lg">
      <header className="flex items-center justify-between gap-3 border-b border-black/8 px-5 py-3.5">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-full bg-brand-secondary" aria-hidden>
            <Sparkles className="size-[18px]" />
          </span>
          <div>
            <h2 className="text-[16px] font-bold leading-5">Fragen an die Wissensbasis</h2>
            <p className="text-[12px] leading-[18px] text-ink-soft">Demo: Antworten stammen aus FAQ und Projektschritten, ohne KI-Modell.</p>
          </div>
        </div>
        {messages.length > 0 && (
          <Button variant="quiet" size="sm" onClick={clear} disabled={busy}>
            <RotateCcw className="size-4" aria-hidden /> Neu starten
          </Button>
        )}
      </header>

      <div ref={scroller} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5" aria-live="polite">
        {!loaded && (
          <p className="flex items-center gap-2 text-[14px] text-ink-soft" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Unterhaltung wird geladen
          </p>
        )}
        {empty && (
          <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-8 text-center">
            <h3 className="text-[20px] font-bold leading-7">Wie kann ich helfen?</h3>
            <p className="text-[15px] leading-6 text-ink-soft">Stellen Sie eine Frage zu Ihrem Mieterstrom-Projekt oder wählen Sie einen Vorschlag.</p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="rounded-[999px] bg-white px-3.5 py-2 text-[13px] font-semibold shadow-[inset_0_0_0_1px_rgba(86,96,105,0.35)] transition-colors hover:bg-brand-light"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m) => (
          <Bubble key={m.id} m={m} onFeedback={feedback} onBook={onBook} />
        ))}
        {pending && (
          <div className="flex gap-3">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-secondary" aria-hidden>
              <Sparkles className="size-4" />
            </span>
            <div className="max-w-[85%] rounded-[18px] rounded-tl-sm bg-white px-4 py-3 text-[15px] leading-6 shadow-[0_1px_2px_rgba(40,40,30,0.06),inset_0_0_0_1px_rgba(40,40,30,0.06)]">
              {pending.text ? (
                <p className="whitespace-pre-wrap">{pending.text}</p>
              ) : (
                <p className="flex items-center gap-2 text-ink-soft" role="status">
                  <Loader2 className="size-4 animate-spin" aria-hidden /> {pending.status}
                  {pending.retrieved && <span className="text-[12px]">({pending.retrieved.length} Treffer)</span>}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void send(draft);
        }}
        className="flex items-end gap-2 border-t border-black/8 p-3"
      >
        <label htmlFor="chat-input" className="sr-only">
          Ihre Frage
        </label>
        <textarea
          id="chat-input"
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (!busy) void send(draft);
            }
          }}
          placeholder="Ihre Frage eingeben"
          className="glass-field max-h-32 min-h-11 flex-1 resize-none rounded-md px-4 py-2.5 text-[15px] leading-6 placeholder:text-ink-soft/70"
        />
        <Button type="submit" size="icon" disabled={busy || !draft.trim()} aria-label="Frage senden">
          <Send className="size-4" aria-hidden />
        </Button>
      </form>
    </section>
  );
}
