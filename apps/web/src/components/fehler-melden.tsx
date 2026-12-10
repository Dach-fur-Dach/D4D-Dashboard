"use client";

import { useRef, useState } from "react";
import { toJpeg } from "html-to-image";
import { Bug, X } from "lucide-react";
import {
  FEHLER_DRINGLICHKEITEN,
  FEHLER_DRINGLICHKEIT_LABEL,
  FEHLER_KATEGORIEN,
  FEHLER_KATEGORIE_LABEL,
  SCREENSHOT_MAX_CHARS,
  fehlermeldungSchema,
  type Fehlermeldung,
} from "@d4d/shared";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { SelectField, TextareaField } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { useActiveProjekt } from "@/components/active-projekt";

type Formular = Pick<Fehlermeldung, "kategorie" | "dringlichkeit" | "beschreibung">;
const LEER: Formular = { kategorie: "funktion", dringlichkeit: "mittel", beschreibung: "" };

/** The page as the user sees it, taken before the dialog opens. html-to-image, because html2canvas cannot read Tailwind 4's oklch colours. */
async function bildschirmfoto(): Promise<string | null> {
  try {
    const bild = await toJpeg(document.body, { quality: 0.8, pixelRatio: 1, backgroundColor: "#ffffff" });
    return bild.length <= SCREENSHOT_MAX_CHARS ? bild : null;
  } catch {
    return null;
  }
}

function kontext(projektId: string | null): Fehlermeldung["kontext"] {
  return {
    url: window.location.pathname + window.location.search,
    projektId,
    userAgent: navigator.userAgent.slice(0, 500),
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    zeitpunkt: new Date().toISOString(),
    appVersion: process.env.NEXT_PUBLIC_APP_VERSION ?? "dev",
  };
}

/** "Fehler melden" in the shell: category, urgency, description and an optional screenshot, mailed to D4D. */
export function FehlerMelden({ className, kompakt = false }: { className?: string; kompakt?: boolean }) {
  const toast = useToast();
  const { activeId } = useActiveProjekt();
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState(LEER);
  const [foto, setFoto] = useState<string | null>(null);
  const [mitFoto, setMitFoto] = useState(true);
  const [fehler, setFehler] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function oeffnen() {
    setBusy(true);
    setFoto(await bildschirmfoto());
    setBusy(false);
    setMitFoto(true);
    setFehler(undefined);
    dialog.current?.showModal();
  }

  function schliessen() {
    dialog.current?.close();
    setForm(LEER);
    setFoto(null);
  }

  async function senden() {
    const parsed = fehlermeldungSchema.safeParse({ ...form, screenshot: mitFoto ? foto : null, kontext: kontext(activeId ?? null) });
    if (!parsed.success) {
      setFehler(parsed.error.issues.find((i) => i.path[0] === "beschreibung")?.message ?? parsed.error.issues[0]?.message);
      return;
    }
    setBusy(true);
    try {
      await api.fehlermeldung.senden(parsed.data);
      schliessen();
      toast.push({ tone: "success", title: "Danke, Ihre Meldung ist bei Dach für Dach angekommen." });
    } catch (e) {
      toast.push({ tone: "danger", title: "Meldung nicht gesendet", description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        onClick={oeffnen}
        disabled={busy}
        aria-label={kompakt ? "Fehler melden" : undefined}
        className={className}
      >
        <Bug className={kompakt ? "size-4" : "size-[18px]"} strokeWidth={1.75} aria-hidden />
        {!kompakt && "Fehler melden"}
      </button>

      <dialog
        ref={dialog}
        onClose={() => setForm(LEER)}
        aria-labelledby="fehler-melden-titel"
        className="glass-strong m-auto w-[min(560px,calc(100vw-2rem))] rounded-xl p-6 text-ink backdrop:bg-black/30"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="fehler-melden-titel" className="text-[20px] font-semibold leading-7">
            Fehler melden
          </h2>
          <Button variant="quiet" size="icon" onClick={schliessen} aria-label="Schließen">
            <X className="size-4" aria-hidden />
          </Button>
        </div>
        <p className="mt-1 text-[14px] leading-5 text-ink-soft">Ihre Meldung geht per E-Mail an das Team von Dach für Dach.</p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Kategorie"
            value={form.kategorie}
            onChange={(v) => setForm((f) => ({ ...f, kategorie: v as Formular["kategorie"] }))}
            options={FEHLER_KATEGORIEN.map((k) => ({ value: k, label: FEHLER_KATEGORIE_LABEL[k] }))}
          />
          <SelectField
            label="Dringlichkeit"
            value={form.dringlichkeit}
            onChange={(v) => setForm((f) => ({ ...f, dringlichkeit: v as Formular["dringlichkeit"] }))}
            options={FEHLER_DRINGLICHKEITEN.map((d) => ({ value: d, label: FEHLER_DRINGLICHKEIT_LABEL[d] }))}
          />
          <TextareaField
            className="sm:col-span-2"
            label="Was ist passiert? *"
            value={form.beschreibung}
            onChange={(v) => {
              setForm((f) => ({ ...f, beschreibung: v }));
              setFehler(undefined);
            }}
            error={fehler}
            hint="Was wollten Sie tun, und was ist stattdessen passiert?"
          />
        </div>

        <label className="mt-4 flex cursor-pointer items-start gap-3 text-[15px] leading-6">
          <input type="checkbox" className="mt-1 size-4 accent-ink" checked={mitFoto && foto !== null} disabled={!foto} onChange={(e) => setMitFoto(e.target.checked)} />
          {foto ? "Bildschirmfoto der aktuellen Seite anhängen" : "Kein Bildschirmfoto möglich"}
        </label>
        {foto && mitFoto && <img src={foto} alt="Vorschau des Bildschirmfotos" className="mt-3 max-h-40 w-full rounded-md object-cover object-top shadow-[inset_0_0_0_1px_var(--line-strong)]" />}

        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={schliessen} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="dark" onClick={senden} loading={busy}>
            Meldung senden
          </Button>
        </div>
      </dialog>
    </>
  );
}
