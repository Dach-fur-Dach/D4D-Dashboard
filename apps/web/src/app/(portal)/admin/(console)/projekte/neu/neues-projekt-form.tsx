"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import {
  neuerKundeSchema,
  neuesProjektSchema,
  VERTRAGSSTATUS_BEI_ANLAGE,
  VERTRAGSSTATUS_LABEL,
  type KundeOption,
  type NeuerKunde,
  type NeuesProjekt,
} from "@d4d/shared";
import { api, ApiError } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/fields";
import { useToast } from "@/components/ui/toast";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";

type KundeArt = "neu" | "bestehend";
type Errors = Record<string, string>;

const EMPTY_KUNDE: NeuerKunde = { vorname: "", nachname: "", email: "", firma: "", telefon: "" };
const EMPTY_PROJEKT: NeuesProjekt = { projektname: "", strasse: "", hausnummer: "", plz: "", ort: "", vertragsstatus: "beauftragung" };

const kundeOption = (k: KundeOption) => ({ value: k.id, label: `${k.name} (${k.email ?? "ohne E-Mail"})` });

function issuesOf(result: { success: false; error: { issues: { path: (string | number)[]; message: string }[] } }, prefix: string): Errors {
  return Object.fromEntries(result.error.issues.map((i) => [`${prefix}.${i.path.join(".")}`, i.message]));
}

export function NeuesProjektForm() {
  const router = useRouter();
  const toast = useToast();
  const kunden = useAsync(() => api.admin.kunden(), []);
  const [art, setArt] = useState<KundeArt>("neu");
  const [kundeId, setKundeId] = useState("");
  const [kunde, setKunde] = useState<NeuerKunde>(EMPTY_KUNDE);
  const [projekt, setProjekt] = useState<NeuesProjekt>(EMPTY_PROJEKT);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const ohneEmail = art === "bestehend" && kunden.data?.find((k) => k.id === kundeId)?.email === null;

  const setKundeField = (key: keyof NeuerKunde) => (v: string) => setKunde((k) => ({ ...k, [key]: v }));
  const setProjektField = (key: keyof NeuesProjekt) => (v: string) => setProjekt((p) => ({ ...p, [key]: v }));

  function validate(): Errors {
    const found: Errors = {};
    if (art === "bestehend" && !kundeId) found["kunde.id"] = "Vermieter wählen";
    if (art === "neu") {
      const k = neuerKundeSchema.safeParse(kunde);
      if (!k.success) Object.assign(found, issuesOf(k, "kunde"));
      const email = kunde.email.trim().toLowerCase();
      if (email && kunden.data?.some((x) => x.email?.toLowerCase() === email)) {
        found["kunde.email"] = "Diesen Vermieter gibt es schon. Wählen Sie ihn unter „Bestehender Vermieter“.";
      }
    }
    const p = neuesProjektSchema.safeParse(projekt);
    if (!p.success) Object.assign(found, issuesOf(p, "projekt"));
    return found;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      const vermieter = art === "bestehend" ? { kundeId } : { neu: neuerKundeSchema.parse(kunde) };
      const { id } = await api.projekte.create(vermieter, neuesProjektSchema.parse(projekt));
      toast.push({
        tone: "success",
        title: "Projekt angelegt",
        description: "Tragen Sie jetzt Zähler, Konditionen und Verträge ein und laden Sie den Vermieter ein, sobald er starten kann.",
      });
      router.push(`/admin/projekte/${id}`);
    } catch (err) {
      if (err instanceof ApiError && err.issues) setErrors(Object.fromEntries(err.issues.map((i) => [i.path.join("."), i.message])));
      toast.push({ tone: "danger", title: "Projekt konnte nicht angelegt werden", description: err instanceof Error ? err.message : undefined });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Link href="/admin" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Alle Projekte
      </Link>
      <PageHeader title="Neues Projekt" subtitle="Legen Sie ein Gebäude an. Alles Weitere tragen Sie danach auf der Projektseite ein." />
      {kunden.loading && !kunden.data && <LoadingBlocks rows={2} />}
      {kunden.error && !kunden.data && <ErrorState message={kunden.error.message} onRetry={kunden.reload} />}
      {kunden.data && (
        <form onSubmit={submit} noValidate className="max-w-3xl space-y-5">
          <section className="glass-inner space-y-4 rounded-lg p-5" aria-labelledby="vermieter-h">
            <h2 id="vermieter-h" className="text-[18px] font-bold leading-6">Vermieter</h2>
            <div role="group" aria-label="Vermieter wählen oder neu anlegen" className="flex flex-wrap gap-2">
              {(["neu", "bestehend"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setArt(a)}
                  aria-pressed={art === a}
                  className={cn(
                    "rounded-[999px] px-3.5 py-1.5 text-[13px] font-semibold transition-colors",
                    art === a ? "bg-brand text-on-brand shadow-soft" : "bg-white/60 text-ink hover:bg-white/90 shadow-[inset_0_0_0_1px_rgba(86,96,105,0.35)]",
                  )}
                >
                  {a === "neu" ? "Neuer Vermieter" : "Bestehender Vermieter"}
                </button>
              ))}
            </div>

            {art === "bestehend" ? (
              <SelectField
                label="Vermieter"
                value={kundeId}
                onChange={setKundeId}
                options={kunden.data.map(kundeOption)}
                placeholder="Vermieter wählen"
                error={errors["kunde.id"]}
                hint={
                  ohneEmail
                    ? "Für diesen Vermieter ist keine E-Mail-Adresse hinterlegt. Er kann sich erst anmelden, wenn Sie sie auf der Projektseite in den Basisdaten eintragen."
                    : undefined
                }
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField label="Vorname" value={kunde.vorname} onChange={setKundeField("vorname")} error={errors["kunde.vorname"]} autoComplete="off" />
                <TextField label="Nachname" value={kunde.nachname} onChange={setKundeField("nachname")} error={errors["kunde.nachname"]} autoComplete="off" />
                <TextField
                  label="E-Mail"
                  type="email"
                  value={kunde.email}
                  onChange={setKundeField("email")}
                  error={errors["kunde.email"]}
                  hint="Mit dieser Adresse meldet sich der Vermieter später an."
                  autoComplete="off"
                />
                <TextField label="Telefon (optional)" type="tel" value={kunde.telefon} onChange={setKundeField("telefon")} error={errors["kunde.telefon"]} autoComplete="off" />
                <TextField label="Firma (optional)" value={kunde.firma} onChange={setKundeField("firma")} error={errors["kunde.firma"]} className="sm:col-span-2" autoComplete="off" />
              </div>
            )}
          </section>

          <section className="glass-inner space-y-4 rounded-lg p-5" aria-labelledby="gebaeude-h">
            <h2 id="gebaeude-h" className="text-[18px] font-bold leading-6">Gebäude</h2>
            <TextField
              label="Projektname"
              value={projekt.projektname}
              onChange={setProjektField("projektname")}
              error={errors["projekt.projektname"]}
              hint="Ein Name oder die Straße genügt. Die übrigen Angaben sind optional."
            />
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_140px]">
              <TextField label="Straße" value={projekt.strasse} onChange={setProjektField("strasse")} error={errors["projekt.strasse"]} />
              <TextField label="Hausnummer" value={projekt.hausnummer} onChange={setProjektField("hausnummer")} error={errors["projekt.hausnummer"]} />
            </div>
            <div className="grid gap-4 sm:grid-cols-[140px_minmax(0,1fr)]">
              <TextField label="PLZ" inputMode="numeric" value={projekt.plz} onChange={setProjektField("plz")} error={errors["projekt.plz"]} />
              <TextField label="Ort" value={projekt.ort} onChange={setProjektField("ort")} error={errors["projekt.ort"]} />
            </div>
            <SelectField
              label="Vertragsstatus"
              value={projekt.vertragsstatus}
              onChange={(v) => {
                const s = VERTRAGSSTATUS_BEI_ANLAGE.find((x) => x === v);
                if (s) setProjekt((p) => ({ ...p, vertragsstatus: s }));
              }}
              options={VERTRAGSSTATUS_BEI_ANLAGE.map((s) => ({ value: s, label: VERTRAGSSTATUS_LABEL[s] }))}
              hint="Kundenportal und Jahresabrechnung setzen Sie auf der Projektseite, sobald Zähler und Verträge eingetragen sind."
            />
          </section>

          <Button type="submit" loading={busy}>
            <Plus className="size-4" aria-hidden /> Projekt anlegen
          </Button>
        </form>
      )}
    </>
  );
}
