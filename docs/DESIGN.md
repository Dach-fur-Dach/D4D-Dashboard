# D4D Portal: Design

> Status: SKELETON. Sections marked TODO will be filled in once design input is provided.
> All UI copy is German. This document is written in English.

## 1. Purpose and scope
- What the portal is for (landlord self-service view of their Mieterstrom project)
- What is explicitly out of scope for v1 (tenant access, ...)
- TODO

## 2. Users and roles
| Role | Who | Main goals |
|---|---|---|
| `kunde` | Landlord (Vermieter) | TODO |
| `admin` | D4D staff | TODO |

## 3. Reference: app.dachfuerdach.de
- Which screens, patterns and components to mirror: TODO
- Which to deliberately do differently: TODO
- Screenshots / links: TODO

## 4. Brand foundations
### 4.1 Colors
| Token | Hex | Usage |
|---|---|---|
| `--color-primary` | TODO | |
| `--color-secondary` | TODO | |
| `--color-bg` | TODO | |
| `--color-text` | TODO | |
| `--color-success` / `--color-warning` / `--color-error` | TODO | |

### 4.2 Typography
- Font families: TODO
- Scale (h1 to small): TODO

### 4.3 Spacing, radius, shadows
- TODO

### 4.4 Logo and imagery
- TODO

## 5. Layout and navigation
- App shell (sidebar vs top nav): TODO
- Navigation items for `kunde`: Meine Daten, Fragen & Antworten, Konto
- Navigation items for `admin`: TODO
- Breakpoints: TODO

## 6. Pages
| Route | Role | Purpose | Status |
|---|---|---|---|
| `/login` | public | Login + 2FA | TODO |
| `/meine-daten` | kunde | Project, Zähler, Preise, Mieter overview | TODO |
| `/fragen-antworten` | kunde | FAQ / Q&A | TODO |
| `/konto` | kunde | Account, password, 2FA | TODO |
| `/admin` | admin | Customer list | TODO |
| `/admin/kunden/[id]` | admin | Customer detail incl. Vertragsstatus, Interne Notiz | TODO |

For each page, fill in: goal, content blocks, actions, empty state, loading state, error state.

## 7. Components
- UI library: TODO (e.g. shadcn/ui + Tailwind)
- Core components: data card, key-value list, table, status badge, accordion (FAQ), form fields, toast
- TODO

## 8. States and feedback
- Loading, empty, error, success patterns: TODO
- Session expired behavior: TODO

## 9. Content and tone
- Address form: "Sie" (TODO confirm)
- Number and date formats: German locale (`1.234,56 €`, `23.09.2026`, `kWh`)
- Glossary of domain terms shown to users: TODO

## 10. Accessibility
- Target: WCAG 2.1 AA
- Keyboard navigation, focus states, contrast: TODO

## 11. Open questions
- TODO
