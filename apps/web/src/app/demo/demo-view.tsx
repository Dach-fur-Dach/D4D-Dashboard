"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, MailPlus, RotateCcw, ShieldCheck, UserRound } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { DEMO_ACCOUNTS, DEMO_INVITE_TOKEN } from "@/lib/mock/seed";

const ANNA = DEMO_ACCOUNTS[0];
const ADMIN = DEMO_ACCOUNTS[2];

const card = "glass-inner flex flex-col gap-3 rounded-lg p-5";

export function DemoView() {
  const router = useRouter();
  const [busy, setBusy] = useState<string>();

  async function run(id: string, action: () => Promise<string>) {
    setBusy(id);
    try {
      await api.session.logout();
      const target = await action();
      router.push(target);
      router.refresh();
    } finally {
      setBusy(undefined);
    }
  }

  const asCustomerGoogle = () => api.session.loginWithGoogle().then(() => "/uebersicht");
  const asCustomerEmail = () => api.session.login(ANNA.email, ANNA.password).then(() => "/uebersicht");

  async function asAdmin() {
    const r = await api.session.login(ADMIN.email, ADMIN.password);
    if (r.status === "totp_required") await api.session.verifyTotp("123456");
    return r.status === "totp_enrollment_required" ? "/admin/2fa" : "/admin";
  }

  async function reset() {
    await api.session.logout();
    await api.dev.resetDemoData();
    router.refresh();
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[1040px] flex-col gap-8 p-4 sm:p-8">
      <Logo />
      <header>
        <h1 className="text-[36px] font-bold leading-[44px] tracking-[-0.02em]">Demo: so funktioniert das Portal</h1>
        <p className="mt-2 max-w-2xl text-[16px] leading-6 text-ink-soft">
          Wählen Sie eine Rolle. Sie werden direkt angemeldet. Alle Daten sind erfunden und bleiben nur in diesem Browser.
        </p>
      </header>

      <div className="grid gap-5 md:grid-cols-2">
        <section className={card} aria-labelledby="d1">
          <UserRound className="size-6" aria-hidden />
          <h2 id="d1" className="text-[20px] font-bold leading-7">1. Vermieter mit Google</h2>
          <p className="text-[15px] leading-6 text-ink-soft">
            Bernd Beispiel, Projekt in Schritt 5. Achten Sie auf die Übersicht: aktueller Schritt, offene Angaben und Terminbuchung.
          </p>
          <Button className="mt-auto self-start" loading={busy === "g"} onClick={() => void run("g", asCustomerGoogle)}>
            Als Vermieter ansehen <ArrowRight className="size-4" aria-hidden />
          </Button>
        </section>

        <section className={card} aria-labelledby="d2">
          <UserRound className="size-6" aria-hidden />
          <h2 id="d2" className="text-[20px] font-bold leading-7">2. Vermieterin mit E-Mail</h2>
          <p className="text-[15px] leading-6 text-ink-soft">
            Anna Muster, Projekt in der Vertragsphase mit offenen Angaben. Öffnen Sie „Meine Daten“ und füllen Sie einen Bereich aus.
          </p>
          <Button className="mt-auto self-start" loading={busy === "e"} onClick={() => void run("e", asCustomerEmail)}>
            Als Vermieterin ansehen <ArrowRight className="size-4" aria-hidden />
          </Button>
        </section>

        <section className={card} aria-labelledby="d3">
          <ShieldCheck className="size-6" aria-hidden />
          <h2 id="d3" className="text-[20px] font-bold leading-7">3. Admin mit 2FA</h2>
          <p className="text-[15px] leading-6 text-ink-soft">
            Beim ersten Mal richten Sie die Zwei-Faktor-Anmeldung ein (jeder sechsstellige Code gilt). Danach sehen Sie je Kunde den Fortschritt und den Kontostatus.
          </p>
          <Button className="mt-auto self-start" loading={busy === "a"} onClick={() => void run("a", asAdmin)}>
            Als Admin ansehen <ArrowRight className="size-4" aria-hidden />
          </Button>
        </section>

        <section className={card} aria-labelledby="d4">
          <MailPlus className="size-6" aria-hidden />
          <h2 id="d4" className="text-[20px] font-bold leading-7">4. Einladung annehmen</h2>
          <p className="text-[15px] leading-6 text-ink-soft">
            So registriert sich eine neu eingeladene Vermieterin (Cora Neu). Danach sehen Sie als Admin, dass ihr Konto aktiv ist.
          </p>
          <Link href={`/registrieren?token=${DEMO_INVITE_TOKEN}`} className={`${buttonVariants({ variant: "primary" })} mt-auto self-start`}>
            Einladungslink öffnen <ArrowRight className="size-4" aria-hidden />
          </Link>
        </section>
      </div>

      <footer className="flex flex-wrap items-center gap-4 text-[14px] text-ink-soft">
        <Button variant="glass" size="sm" onClick={() => void reset()}>
          <RotateCcw className="size-4" aria-hidden /> Demo zurücksetzen
        </Button>
        <span>Setzt alle Daten, Konten und Einladungen auf den Anfang zurück.</span>
      </footer>
    </main>
  );
}
