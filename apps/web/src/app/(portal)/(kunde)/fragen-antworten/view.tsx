"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FAQ } from "@/lib/content";
import { api } from "@/lib/api";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { PageHeader } from "@/components/page-state";
import { ChatPanel } from "@/components/chat/chat-panel";
import { BookingDialog } from "@/components/termin/booking-dialog";
import { useToast } from "@/components/ui/toast";
import { useAsync } from "@/lib/hooks";
import { useActiveProjekt } from "@/components/active-projekt";

export function FragenView() {
  const router = useRouter();
  const toast = useToast();
  const [question, setQuestion] = useState<string>();
  const [booking, setBooking] = useState(false);
  const { activeId } = useActiveProjekt();
  const { data: projekt } = useAsync(() => api.projekte.mine(activeId), [activeId]);

  // A question handed over from the Übersicht arrives as ?q=. Read it once, then drop it from the URL.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) {
      setQuestion(q);
      router.replace("/fragen-antworten");
    }
  }, [router]);

  return (
    <>
      <PageHeader title="Fragen & Antworten" subtitle="Fragen Sie direkt nach oder stöbern Sie in den häufigsten Fragen." />
      <div className="space-y-8">
        <ChatPanel initialQuestion={question} onBook={() => setBooking(true)} />

        <section aria-labelledby="faq-h">
          <h2 id="faq-h" className="mb-4 text-[27px] font-bold leading-10">
            Häufige Fragen
          </h2>
          <Accordion type="single" collapsible className="border-t border-line">
            {FAQ.map((f, i) => (
              <AccordionItem key={f.q} value={`q-${i}`}>
                <AccordionTrigger>{f.q}</AccordionTrigger>
                <AccordionContent>{f.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      </div>
      <BookingDialog
        open={booking}
        onClose={() => setBooking(false)}
        defaultEmail={projekt?.basisdaten.kontakt.email ?? ""}
        defaultThema="Sonstiges"
        onBooked={() => toast.push({ tone: "success", title: "Termin gebucht" })}
      />
    </>
  );
}
