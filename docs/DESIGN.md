# D4D Portal: Design

> Status: DRAFT, filled on 2026-11-26 from what the web app already does (`apps/web/src`). Where the code and this file disagree, the code was the source; open points are in Section 11.
> All UI copy is German. This document is written in English.

## 1. Purpose and scope
- The portal is the landlord's (Vermieter) self-service view of their Mieterstrom project: where the project stands, the data D4D needs from them, and answers to common questions.
- D4D staff use the same app under `/admin` to see every Projekt, read and correct the landlord data, and set the Vertragsstatus.
- Out of scope for v1: tenant (Mieter) access, invoices and consumption data from a billing run, in-app chat, in-app appointment booking (Calendly instead), Google sign-in.

## 2. Users and roles
| Role | Who | Main goals |
|---|---|---|
| `kunde` | Landlord (Vermieter), may own several buildings | See the project step and what is still open, enter and correct Basisdaten, Mieter and Zähler, prices and tax data, find answers in Fragen & Antworten |
| `admin` | D4D staff, TOTP required | See all Projekte with progress and account status, open a Projekt, read and edit its sections, set the Vertragsstatus |

## 3. Reference: dachfuerdach.de
- The page backdrop reuses the warm-to-sky gradient of `partner.dachfuerdach.de` (`.sky` in `globals.css`).
- Colors and radii come from the "Dach für Dach" design system (Section 4).
- `app.dachfuerdach.de` stays read-only reference material (`AGENTS.md` Section 2). Which of its screens to mirror: open (Section 11).

## 4. Brand foundations
Tokens live in `apps/web/src/app/globals.css` (`:root` and the Tailwind `@theme` block). Use the Tailwind names (`bg-brand`, `text-ink-muted`), never raw hex in components.

### 4.1 Colors
| Token | Hex | Usage |
|---|---|---|
| `--brand` | `#3db8eb` | Primary buttons, active navigation, links |
| `--brand-light` | `#e6f6fd` | Default badge, light highlights |
| `--brand-secondary` | `#fcd78b` | Secondary buttons, text selection |
| `--brand-secondary-light` | `#ffeeca` | Soft warm highlights |
| `--ink` | `#1c1c1c` | Body text, text on brand colors, focus outline |
| `--ink-muted` | `#69727d` | Secondary text on white |
| `--ink-soft` | `#566069` | Secondary text on glass (keeps 4.5:1 contrast) |
| `--surface` / `--surface-grau` / `--surface-cream` | `#ffffff` / `#f9f9f9` / `#fffbf3` | Card and section backgrounds |
| `--line` | `#e0e0e0` | Borders and dividers |
| `--success` / `--danger` | `#2e8540` / `#c8402f` | Status badges, field errors. No warning color yet |

Page background is `#e8f5fc` under an animated sky gradient (`.sky`), still when the user prefers reduced motion.

### 4.2 Typography
- Font: DM Sans (400, 500, 600, 700) via `next/font`, system sans as fallback.
- Body: 16 px, line height 24 px.
- Headings in use (px, bold): hero 30 to 38, page title 27, section 20, card 18, small heading 16. Small print 13 to 14.
- Fixed pixel sizes per element (`text-[20px] leading-7`), no type scale tokens yet.

### 4.3 Spacing, radius, shadows
- Radius tokens: `xs` 3, `sm` 6, `md` 10, `lg` 20, `xl` 28 px. Buttons are fully rounded (pill).
- Shadows: `shadow-soft` for small lift, `shadow-card` for cards.
- Glass surfaces: `.glass`, `.glass-strong`, `.glass-inner` (no second blur inside a glass sheet), `.glass-field` for inputs, `.glass-sidebar`, `.glass-panel` for the main content card.
- Spacing follows Tailwind's 4 px scale; page padding 16 px on phones, 24 px on tablets, 32 px on desktop.

### 4.4 Logo and imagery
- Logo component: `apps/web/src/components/logo.tsx`.
- Icons: `lucide-react`, outline style, one icon per navigation item.
- No photography or illustrations in the portal yet.

## 5. Layout and navigation
- App shell (`components/shell.tsx`): from `lg` (1024 px) a glass sidebar (288 px) on the left and one content card on the right, max width 1600 px. Below `lg` a glass top bar with icon navigation and the building switcher as its own card.
- The building switcher (`projekt-switcher.tsx`) selects the active Projekt; every customer page follows it.
- Navigation for `kunde`: Dashboard, Immobilien, Wohneinheiten, Abrechnung, Zähler, Reststrom, Meine Daten, Fragen & Antworten, Konto. Immobilien to Reststrom are locked until the active Projekt reaches the portal step (`portalFreigeschaltet` from the API).
- Navigation for `admin`: Projekte, Protokoll, Einladungen, Sicherheit (2FA), Konto.
- Breakpoints: Tailwind defaults (`sm` 640, `md` 768, `lg` 1024 px).

## 6. Pages
| Route | Role | Purpose | Status |
|---|---|---|---|
| `/login` | public | Email and password sign-in, admin TOTP code, link to "Passwort vergessen?" | Built |
| `/passwort-setzen` | public | Opens an invitation or reset link (`token_hash`, `type`), new password twice, then signs in (admin TOTP step if needed) | Built |
| `/passwort-vergessen` | public | Requests a reset email, same neutral answer whether the account exists or not | Built |
| `/registrieren` | public | Self sign-up | Mock only; sign-ups are off in Supabase |
| `/uebersicht` | kunde | Dashboard: journey step card, counts (Wohneinheiten, Zähler, Angaben), open items, service cards | Built |
| `/meine-daten` and `/meine-daten/[section]` | kunde | Sections Basisdaten, Mieter & Zähler, Weitere Zähler, Preise & Abschläge, Steuerliche Angaben, Bemerkungen, with progress | Built |
| `/immobilien`, `/wohneinheiten`, `/zaehler` | kunde | Building, flats and meters of the active Projekt, read views | Built, locked until portal step |
| `/abrechnung`, `/reststrom` | kunde | Prices, Abschlag, Reststromtarif | Built from existing data only, no invoices or consumption yet |
| `/fragen-antworten` | kunde | FAQ accordion | Built |
| `/admin` | admin | Projekt list with landlord, Vertragsstatus, Abrechnungsbereitschaft badge ("Bereit" or "N offen"), progress, account status, last change (date, actor email, Vermieter or Dach für Dach) | Built |
| `/admin/projekte/[id]` | admin | Projekt detail: Abrechnungsbereitschaft checklist with links to the section to fix, sections read-only with an edit button, Vertragsstatus, "Einladen" button for the landlord's login, Änderungsprotokoll (changes to the Projekt and its Vermieter, the Vermieter's sign-ins) | Built |
| `/admin/protokoll` | admin | Every change and sign-in across the portal, filter by role, loaded page by page | Built |
| `/admin/einladungen` | admin | Invitations | No backend (invitations dropped from the schema) |
| `/admin/2fa` | admin | TOTP enrollment | Built |
| `/konto` | kunde, admin | Change the password (current password, new one twice) | Built. Admins need a finished 2FA session |

Every page has a loading state (`LoadingBlocks`) and an error state with retry (`ErrorState`), both in `components/page-state.tsx`, under a `PageHeader` with title, subtitle and actions.

## 7. Components
- UI library: own components in `components/ui` styled with Tailwind 4 and `class-variance-authority`, Radix for the accordion. No shadcn package.
- Button (`ui/button.tsx`): variants `primary` (brand blue), `secondary` (warm yellow), `ghost` (outlined), `glass`, `quiet`; sizes `sm`, `md`, `lg`, `icon`. Shows a spinner while loading.
- Badge (`ui/badge.tsx`): tones `default`, `secondary`, `success`, `danger`, `muted`. `StatusBadge` for the Vertragsstatus, `KontoBadge` for account status.
- Form fields (`ui/fields.tsx`): `TextField`, `NumberField`, `TextareaField`, `SelectField`, `PasswordField`, `SwitchField`, all wrapped by `Field` with label, hint and error.
- Accordion (`ui/accordion.tsx`) for the FAQ, toast (`ui/toast.tsx`) for save feedback, `ProgressMeter` for section progress.
- `components/chat` and `components/termin` remain from the earlier prototype; both features were dropped (DECISIONS 2026-11-16).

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
- `--ink-soft` exists so muted text on glass keeps 4.5:1 contrast.
- Animations stop under `prefers-reduced-motion`.
- Navigation landmarks are labelled ("Hauptnavigation"). Not audited with a screen reader yet.

## 11. Open questions
- Which screens of `app.dachfuerdach.de` to mirror, and which to do differently.
- A warning color and type scale tokens.
- Session expired behavior (redirect to `/login` with a message?).
- `/konto` page: what a landlord can change besides the password.
- Remove the dropped chat, booking, invitation and self sign-up UI, or keep it for later.
- Navigation for tenants once they get access.
