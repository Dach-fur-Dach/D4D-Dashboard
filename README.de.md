# D4D Portal (Dach für Dach Kundenportal)

[English](README.md) | Deutsch

Eigenständiges Vermieterportal. Frontend und Backend sind getrennte Apps in einem npm-Workspace.

```
apps/web         Next.js 15 (App Router), TypeScript, Tailwind v4. Läuft vollständig gegen eine Mock-API.
apps/api         Express-API auf Supabase Postgres (Drizzle). Siehe docs/API.md. Noch nicht mit dem Frontend verbunden.
packages/shared  Zod-Schemas, Typen, Rollen und Vertragsstatus. Von beiden Apps genutzt.
```

## Starten

```bash
npm install
npm run dev:web      # http://localhost:3000
npm run dev:api      # http://localhost:4000 (Gerüst)
npm run typecheck
```

Die Demo-Zugänge sind Schaltflächen auf `/login` (Mock-Modus). Die Daten liegen im localStorage Ihres Browsers; der Hinweis „Demo-Modus“ in der Seitenleiste weist darauf hin.

## Was im Frontend funktioniert

- `/login`: E-Mail und Passwort, TOTP-Schritt für Admins. Keine öffentliche Registrierung.
- `/meine-daten` (Kunde): sechs Bereiche, je mit eigener Zod-Validierung und Speichern, Vollständigkeits-Navigation, Vertragsstatus nur lesbar.
- `/fragen-antworten` (Kunde): Stepper für Schritt 2 bis 6, gesteuert über `projekt.vertragsstatus`, dazu FAQ-Akkordeon.
- `/admin` (Admin): Projektliste mit Suche und Statusfilter, Projektdetail mit allen Bereichen plus Interne Notiz, Statuswechsel („Kundenportal“ simuliert die Einladungs-E-Mail), Änderungsprotokoll für Preise und Steuer.
- `/admin/2fa`: TOTP-Einrichtung. Ein Admin ohne 2FA ist von allen anderen Admin-Routen ausgesperrt.
- Rollenprüfungen laufen serverseitig (Middleware und Server-Layouts), nicht als Client-Redirect.

## Die Naht zum Backend

`apps/web/src/lib/api/index.ts` definiert das `Api`-Interface. `apps/web/src/lib/mock/` implementiert es gegen localStorage. Sobald das Frontend an die Express-API angebunden ist, kommt eine `httpApi` mit derselben Form dazu, der Export wird umgestellt und `lib/mock` gelöscht. Seiten und Komponenten bleiben unverändert.

Der Mock erzwingt bereits, was die echte API leisten muss: Ein Kunde erreicht nur sein eigenes Projekt, `toKundeView()` entfernt `interneNotiz` per Allowlist, und das Bemerkung-Schema für Kunden ist `.strict()`.

## Design

Basis ist das Design System „Dach für Dach“ (Tokens in `apps/web/src/app/globals.css`), darüber eine Glasmorphismus-Schicht: ein Himmel-und-Dächer-Hintergrund, den Seitenleiste, Inhaltsfläche und Hero per `backdrop-filter` durchscheinen lassen. Bewusste Abweichungen vom System, alle in `globals.css`:

- Glasflächen haben eine 1px helle Innenkante statt keinem Rahmen. Erst das lässt Glas als Glas lesen.
- `--ink-soft` (#566069) ist neu für Sekundärtext auf transparenten Flächen, weil `ink-muted` über getöntem Glas unter 4,5:1 fällt.
- Feldränder sind dunkler als `line`, damit sie auf Glas über 3:1 bleiben.
- Nur helles Theme. Die Website hat keinen Dark Mode, die Dunkelwerte des Systems sind abgeleitet.
- Die offizielle Logodatei lag dem Design System nicht bei, daher steht im Kopf eine einfache Wortmarke (`components/logo.tsx`).

## Noch nicht entschieden (bewusst nicht angenommen)

- Mieter-Zugang. Das Portal ist wie geplant nur für Vermieter. app.dachfuerdach.de hat Mieteransichten; hier wird nichts darauf hin gebaut.
- Routennamen. Verwendet werden `/meine-daten` und `/fragen-antworten`. Die bestehende App nutzt `/dashboard`, `/immobilien` usw.
- Postgres-Hosting. Blockiert das echte Backend.

## Noch nicht gebaut

Better Auth, Drizzle-Schema und Migrationen, echte Routen in `apps/api`, die Tabelle `messdaten`, Einladungs-E-Mail über Resend, privater PDF-Speicher, Vertrags-Download in Schritt 1, Hinweis zu Schritt 5 („Zugriff ...“ ist in der Skizze unleserlich) und Playwright-Tests.

Texte für FAQ und Stepper stehen in `apps/web/src/lib/content.ts`. Sie enthalten nur Aussagen aus den Journey-Notizen und brauchen vor dem Pilot eine redaktionelle Prüfung.
