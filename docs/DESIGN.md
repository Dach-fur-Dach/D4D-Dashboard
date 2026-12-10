# D4D Portal: Design

> Status: DRAFT, filled on 2026-11-26 from what the web app already does (`apps/web/src`), visual direction updated on 2026-12-03 (Sections 3, 4, 5, 7). Where the code and this file disagree, the code was the source; open points are in Section 11.
> All UI copy is German. This document is written in English.

## 1. Purpose and scope
- The portal is the landlord's (Vermieter) self-service view of their Mieterstrom project: where the project stands, the data D4D needs from them, and answers to common questions.
- D4D staff use the same app under `/admin` to see every Projekt, read and correct the landlord data, and set the Vertragsstatus.
- Out of scope for v1: tenant (Mieter) access, invoices and consumption data from a billing run on the landlord pages (D4D staff run the billing in `/admin/abrechnung` since 2026-12-07, see `docs/DECISIONS.md`), in-app chat, in-app appointment booking (Calendly instead), Google sign-in.

## 2. Users and roles
| Role | Who | Main goals |
|---|---|---|
| `kunde` | Landlord (Vermieter), may own several buildings | See the project step and what is still open, enter and correct Basisdaten, Mieter and Zähler, prices and tax data, find answers in Fragen & Antworten |
| `admin` | D4D staff, TOTP required | See all Projekte with progress and account status, open a Projekt, read and edit its sections, set the Vertragsstatus |

## 3. Reference: dachfuerdach.de
- Visual reference since 2026-12-03: `dachfuerdach.de/investoren` (decision by P1a6). Calm, flat and professional: a cool off-white page (`#f5f9fc`), white surfaces with a 1 px hairline, medium-weight headings with slightly tight tracking, small uppercase eyebrow labels in `--brand-ink`, numbers large and plain, pill buttons, solid colour bars. No gradients, no glass blur.
- The earlier animated warm-to-sky gradient of `partner.dachfuerdach.de` is gone. On P1a6's request `.sky` keeps a faint, static echo of it (`#fdecd2` to `#f8f6f2` to `#d6ecf6`). It is the only gradient allowed.
- Brand colours come from the "Dach für Dach" design system; neutrals, lines and tints from the investor page (Section 4).
- Interaction for the onboarding follows the Lovable template of `app.dachfuerdach.de/onboarding`: stepper, one step surface, sections inside it, back / next bar, FAQ under each step.
- `app.dachfuerdach.de` stays read-only reference material (`AGENTS.md` Section 2). Which of its screens to mirror: open (Section 11).

## 4. Brand foundations
Tokens live in `apps/web/src/app/globals.css` (`:root` and the Tailwind `@theme` block). Use the Tailwind names (`bg-brand`, `text-ink-muted`), never raw hex in components.

### 4.1 Colors
| Token | Hex | Usage |
|---|---|---|
| `--brand` | `#3db8eb` | Primary buttons, progress bars, stepper connectors, active navigation marker |
| `--brand-light` | `#e8f6fd` | Default badge, active navigation item, icon circles |
| `--brand-ink` | `#0a6c99` | Text on `--brand-light`, eyebrow labels, hover text (5.3:1 on its tint) |
| `--brand-secondary` | `#fcd78b` | Secondary buttons, avatar, text selection |
| `--brand-secondary-light` | `#fff6e0` | Soft warm highlights |
| `--ink` | `#14212e` | Headings, body text, the `dark` button, current stepper step, focus outline |
| `--ink-soft` | `#3e4c5b` | Running text in descriptions and answers |
| `--ink-muted` | `#5f6b7a` | Secondary text, table headers, placeholders (5.4:1 on white) |
| `--ink-faint` | `#8a96a3` | Decoration and hover borders only, never text (3:1) |
| `--surface` / `--surface-grau` / `--surface-cream` | `#ffffff` / `#f5f9fc` / `#fffbf3` | Surfaces / page background, empty prefilled fields, detail rows / spare |
| `--line` / `--line-strong` | `#e3e9ef` / `#cfd8e1` | Dividers and surface hairlines / field and ghost button borders |
| `--success` / `--success-light` | `#137a4a` / `#e6f5ee` | "erledigt", "Unterschrieben" |
| `--warning` / `--warning-light` | `#7a5a14` / `#fff6e0` | "offen" pill |
| `--danger` / `--danger-light` | `#b3361f` / `#fdeeeb` | Errors only. Missing or open data ("Nicht gesetzt", "Abrechnung: 3 offen") is a `muted` badge, not red: an unfinished project is normal, not a fault (P1a6, 2026-12-03) |

Every text colour above keeps at least 4.5:1 on white and on its own tint. Progress is always shown as text plus a bar, so the bar (`--brand` on `--line`) does not need text contrast.

### 4.2 Typography
- Font: DM Sans via `next/font`, system sans as fallback.
- Body: 16 px, line height 24 px. Descriptions 14 to 15 px.
- Headings use weight 500 (`font-medium`) with slightly negative tracking, as on the investor page: page title 30 px (34 px from `xl`), step title 22 to 24 px, section 17 px. Table headers and eyebrow labels: 12 to 12.5 px, uppercase, tracking 0.06 to 0.09 em.
- Running text is limited to about 80 characters (`max-w-[80ch]`) even on wide screens.
- Fixed pixel sizes per element (`text-[17px] leading-6`), no type scale tokens yet.

### 4.3 Spacing, radius, surfaces
- Radius tokens: `xs` 3, `sm` 8, `md` 12, `lg` 20, `xl` 28 px. Buttons, badges and the status select are fully rounded (pill) or `sm`.
- Shadows: `shadow-soft` and `shadow-card` are faint (investor page values). Most surfaces use only a hairline.
- Surfaces are flat. The class names `.glass`, `.glass-strong`, `.glass-inner`, `.glass-panel`, `.glass-sidebar`, `.glass-field` stay for existing pages but render white with a 1 px `--line` hairline; no blur.
- No boxes in boxes: inside a surface, structure comes from `StepSection` dividers, table rows and expandable rows, not from nested cards. On phones the `StepCard` drops its own frame.
- No gradients, progress bars included. The one exception is the faint page backdrop (`.sky`).
- Spacing follows Tailwind's 4 px scale. Content padding grows with the screen: 16, 24, 32, 40 px, and 56 px sideways from `2xl`.

### 4.4 Logo and imagery
- Logo component: `apps/web/src/components/logo.tsx`.
- Icons: `lucide-react`, outline style, one icon per navigation item.
- No photography or illustrations in the portal yet.

## 5. Layout and navigation
- App shell (`components/shell.tsx`): from `lg` (1024 px) a white sidebar (288 px) on the left and one white content surface on the right. The shell grows with the screen up to 2400 px, so 1440 to 2560 px screens keep only a small outer margin. Below `lg` a top bar with icon navigation and the building switcher as its own surface.
- The building switcher (`projekt-switcher.tsx`) selects the active Projekt; every customer page follows it.
- Navigation for `kunde`: Dashboard, Immobilien, Wohneinheiten, Abrechnung, Zähler, Reststrom, Meine Daten, Fragen & Antworten, Konto. Immobilien to Reststrom are locked until the active Projekt reaches the portal step (`portalFreigeschaltet` from the API).
- Navigation for `admin`: Projekte, Abrechnung, Protokoll, Einladungen, Sicherheit (2FA), Konto.
- Breakpoints: Tailwind defaults (`sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` 1536 px). Checked at 375, 1280, 1920 and 2560 px.

## 6. Pages
| Route | Role | Purpose | Status |
|---|---|---|---|
| `/login` | public | Email first. Known email with a password: password field and "Passwort vergessen?". First login or forgotten password: six-digit code by email, then a new password twice. Unknown email: "kein Zugang hinterlegt". Admins add the TOTP code | Built |
| `/registrieren` | public | Self sign-up | Mock only; sign-ups are off in Supabase |
| `/uebersicht` | kunde | Dashboard: journey step card, counts (Wohneinheiten, Zähler, Angaben), open items, service cards | Built |
| `/meine-daten` and `/meine-daten/[section]` | kunde | Sections Basisdaten, Mieter & Zähler, Weitere Zähler, Preise & Abschläge, Steuerliche Angaben, Bemerkungen, with progress | Built |
| `/immobilien`, `/wohneinheiten`, `/zaehler` | kunde | Building, flats and meters of the active Projekt, read views | Built, locked until portal step |
| `/abrechnung`, `/reststrom` | kunde | Prices, Abschlag, Reststromtarif | Built from existing data only, no invoices or consumption yet |
| `/fragen-antworten` | kunde | FAQ accordion | Built |
| `/admin` | admin | Projekt list with landlord, Vertragsstatus, Abrechnungsbereitschaft badge ("Bereit" or "N offen"), progress, account status, last change (date, actor email, Vermieter or Dach für Dach) | Built |
| `/admin/projekte/[id]` | admin | Projekt detail: onboarding stepper whose steps jump to their panel, Abrechnungsbereitschaft checklist (open points first, fulfilled ones folded) with links to the panel to fix, panel "Netz, Messung und Reststrom", sections read-only with an edit button, Vertragsstatus, "Einladen" button that tells the landlord the access is ready, Änderungsprotokoll (changes to the Projekt and its Vermieter, the Vermieter's sign-ins) | Built |
| `/admin/abrechnung` | admin | Readiness for billing: one row per landlord with their buildings and a coloured chip per year (current year and the two before): Bereit, Teilweise bereit, Daten fehlen, Erstellt, Verschickt, Keine Verträge, with "ready / positions". Ready landlords first; year pills set the Kennzahlen and sorting; search and a filter by state | Built |
| `/admin/abrechnung/vermieter/[kundeId]` | admin | One landlord, each building with a fold-out row per year. An open year shows status, default Autarkie, Notiz, To-do and "Abrechnungen erstellen" above one editable sheet row per contract, like the "Mieter Daten" tab: Zähler, Vertragspartner, Vertrag, Anfangs- and Endstand, Verbrauch, Aufteilung, Preise, Abschläge, Ergebnis. Cells: red missing, yellow to check, green complete (exception to the grey rule, `docs/DECISIONS.md` 2026-12-07). New row and delete row per contract. Below: all readings with CSV import (template "Zählernummer;Datum;Zählerstand") and the written invoices. Locked after "erstellt" | Built. Rechnung PDF and sending: next PR |
| `/admin/protokoll` | admin | Every change and sign-in across the portal, filter by role, loaded page by page | Built |
| `/admin/einladungen` | admin | Invitations (mock only) | No backend. In http mode the "Einladen" button on the Projekt sends a notice that the access is ready |
| `/admin/2fa` | admin | TOTP enrollment | Built |
| `/konto` | kunde, admin | Change the password (current password, new one twice) | Built. Admins need a finished 2FA session |

Every page has a loading state (`LoadingBlocks`) and an error state with retry (`ErrorState`), both in `components/page-state.tsx`, under a `PageHeader` with title, subtitle and actions.

## 7. Components
- UI library: own components in `components/ui` styled with Tailwind 4 and `class-variance-authority`, Radix for the accordion. No shadcn package.
- Button (`ui/button.tsx`): variants `primary` (brand blue, ink text), `dark` (ink, white text: the main step action such as "Weiter"), `secondary` (warm yellow), `ghost` (white with a hairline), `glass` (field look), `quiet`; sizes `sm`, `md`, `lg`, `icon`. Flat, no coloured shadow. Shows a spinner while loading.
- Badge (`ui/badge.tsx`): tones `default`, `secondary`, `success`, `warning`, `danger`, `muted`, as light tints. `StatusBadge` for the Vertragsstatus, `KontoBadge` for account status, `BereitschaftBadge` for the Abrechnungsbereitschaft. The admin project list stacks the Vertragsstatus and the Abrechnungsbereitschaft in one "Status" column next to Objekt, Vermieter and Onboarding, so it fits 1280 px without scrolling; "Zuletzt geändert" joins from `2xl`. The account status there is only a green check after the landlord's name once invited (label "Eingeladen" or "Konto aktiv"), no badge.
- Form fields (`ui/fields.tsx`): `TextField`, `NumberField`, `TextareaField`, `SelectField`, `PasswordField`, `SwitchField`, all wrapped by `Field` with label, hint and error. `controlBase` holds the control classes without the surface.
- Accordion (`ui/accordion.tsx`): rows with dividers. Toast (`ui/toast.tsx`) for save feedback. `ProgressMeter` for section progress, one solid `--brand` bar.
- `components/chat` and `components/termin` remain from the earlier prototype; both features were dropped (DECISIONS 2026-11-16).

### 7.1 Onboarding primitives
Built for the 5-step onboarding (Basisdaten, Zähler, Verträge, Installation, Portal). Other code builds on these names.

| Component | File | Use |
|---|---|---|
| `Stepper` | `ui/stepper.tsx` | The five steps in a row with number circles, solid connectors (brand when the step is done) and a state pill. Below `md` one line "Schritt N von 5" plus a segment bar. Optional `onSelect` makes steps clickable |
| `StepStatePill` | `ui/step-state-pill.tsx` | "offen" (warning tint) or "erledigt" (success tint); `aktiv` reads "offen" |
| `StepCard` | `ui/step-card.tsx` | The white step surface with "Schritt N: Titel", optional icon and state pill |
| `StepSection` | `ui/step-section.tsx` | A part of a step with title, description and actions on the right; separated by a divider |
| `Table`, `THead`, `TH`, `TBody`, `TRow`, `TCell`, `ExpandableRow` | `ui/data-table.tsx` | Flat table with row dividers. Below `md` rows stack and each `TCell` shows its `label`. `ExpandableRow` opens a detail row (for example contract prices) with a chevron |
| `FaqBlock` | `ui/faq-block.tsx` | "Häufige Fragen" under each step, one answer open at a time |
| `StepNav` | `ui/step-nav.tsx` | "Zurück / Schritt N von 5 / Weiter" under the step card |
| `StatusSelect` | `ui/status-select.tsx` | Compact select for the contract status: "Vertrag noch nicht erstellt", "Wartet auf Unterschrift", "Unterschrieben" |

Step 1 (Basisdaten) has two columns since 2026-12-10: "Kunde" (Kundenname, Kontakt, Rechnungsadresse with "Identisch mit Objektadresse", Steuerliche Angaben) and "Objekt" (Objektadresse), Bemerkungen below. Every field is required except the Bemerkung.

Page layout for a step: `Stepper`, then `StepCard` with `StepSection`s, then `StepNav`, then `FaqBlock`. An open `StepCard` lists under its heading what keeps the step open ("Noch zu erledigen", warning tint).

Saving: every form saves with an explicit "Speichern" button. A status select in a table row keeps a draft and shows "Speichern" and "Abbrechen" next to it (feedback 2026-12-07). The billing sheet's cells under `/admin/abrechnung` are the exception: they save on Enter or leaving the cell, like the spreadsheet they replace.

## 8. States and feedback
- Loading: grey placeholder blocks, not spinners, for page content. Buttons show a spinner while saving.
- Error: message plus "retry" button in the content card.
- Success: toast after saving a section.
- Empty fields from the imported data show as not set; a missing Vertragsstatus keeps the portal locked.
- Session expired behavior: open (Section 11).

## 9. Content and tone
- Address form: "Sie", warm and plain ("Damit startet Ihr Projekt."). Copy lives in `apps/web/src/lib/content.ts` and the components.
- Number and date formats: German locale (`1.234,56 €`, `23.09.2026`, `kWh`); `formatDecimal` in `lib/utils.ts`.
- Domain terms shown as-is: Mieterstrom, Zähler, Summenzähler, Netzbetreiber, Wohneinheiten, Abschlag, Grundgebühr, Vertragsstatus.

## 10. Accessibility
- Target: WCAG 2.1 AA.
- Visible focus: 3 px ink outline on every focusable element.
- Text colours keep 4.5:1 on white and on their tints (Section 4.1). `--ink-faint` is never used for text.
- Animations stop under `prefers-reduced-motion`.
- Navigation landmarks are labelled ("Hauptnavigation"). Not audited with a screen reader yet.

## 11. Open questions
- Which screens of `app.dachfuerdach.de` to mirror, and which to do differently.
- Type scale tokens (a warning colour exists since 2026-12-03).
- Session expired behavior (redirect to `/login` with a message?).
- `/konto` page: what a landlord can change besides the password.
- Remove the dropped chat, booking, invitation and self sign-up UI, or keep it for later.
- Navigation for tenants once they get access.
- Journey vs onboarding stepper: the 6-step journey on `/uebersicht` (Vertragsstatus) and the new 5-step onboarding stay separate for now, by P1a6's decision of 2026-12-03. Whether and how to merge them is open in issue #48.
- Existing pages still use nested cards (`glass-inner` inside the content surface). Moving them to sections and divider rows is open.
