# AI Pre-Reading: D4D Portal

Every AI agent (Claude Code, Cursor, Copilot, Lovable, any LLM) MUST read this file before touching the codebase and MUST follow the logging protocol in Section 8 at the end of every working session. `CLAUDE.md` imports this file, so there is one source of truth.

Rules marked **[enforced]** are checked by hooks, git hooks or CI (Section 9). Everything else is checked by human review.

## 1. Read order

Before editing anything, read these with the Read tool, in this order:

1. `AGENTS.md` (this file)
2. `docs/ARCHITECTURE.md`
3. `docs/DESIGN.md`
4. `docs/DECISIONS.md`
5. `AI_LOGS.md` and the 3 most recent entries it links to in `ai-docs/`
6. Only then: the files relevant to your task

**[enforced]** In Claude Code, edits, write-style shell commands (redirects, `tee`, `sed -i`, `cp`, `mv`, `rm`, and similar) and `git commit` / `git push` / `gh pr` are blocked until items 1 to 5 were read in full in the current session. Partial reads (an offset or a limit below the file length) do not count. The shell check is a heuristic, not a sandbox. Other tools have no hook, so CI and review catch skipped reading indirectly.

If anything in your task contradicts these documents, stop and ask the human.

## 2. Project context

- **Company:** Dach für Dach GmbH (D4D), German B2B company enabling landlords (Vermieter) of multi-family buildings to run rooftop solar under Mieterstrom / GGV models.
- **Product:** D4D Portal (Kundenportal), a login area for landlords, plus an admin surface for D4D staff. Roles are `kunde` and `admin` only; tenants (Mieter) do NOT get access yet. Data is seeded and synthetic only, no real tenant data.
- **Core sections:** `/uebersicht` (Dashboard) and `/meine-daten` (the landlord's onboarding: project, meters, prices, contract data). Fragen & Antworten was removed on 2026-12-10 and comes back later.
- **Internal surface:** `/admin/*` for D4D staff (role `admin`), same Next.js app, role-gated.
- **Reference system:** `app.dachfuerdach.de` is an existing D4D application. Treat it as READ-ONLY reference material. Never modify it, never connect to its database unless a task explicitly says so.
- **Current phase:** the frontend runs on a mock API (`NEXT_PUBLIC_API_MODE=mock`, data in localStorage, plain-cookie mock session). `apps/api` is a skeleton with a dev-only session. Neither is secure yet. Do not treat mock behavior as production behavior.

## 3. Repo map

| Path | What | Lane |
|---|---|---|
| `apps/web/src/app`, `components`, `lib/mock`, `lib/content.ts` | Next.js UI, copy, mock data | frontend |
| `apps/web/src/middleware.ts`, `apps/web/src/lib/session*.ts` | Session and route gating | backend |
| `apps/api` | Express API (`routes/`, `services/`), Supabase JWT check, `requireRole()` | backend |
| `packages/shared` | Zod schemas and types shared by web and api | backend |
| `docs/`, `AGENTS.md`, `AI_LOGS.md`, `ai-docs/` | Process and documentation | everyone (append-only where stated) |
| `.github/`, `.claude/`, `.githooks/`, `scripts/` | Workflow enforcement | backend |

## 4. Who owns what

| Area | Owner | Notes |
|---|---|---|
| Look and feel: UI components, styling, layout, copy in `/uebersicht`, `/meine-daten` | Leo / Jasper (`@TODO-leo-github`, `@TODO-jasper-github`) | Frontend lane only. May use their own Claude, Lovable or Cursor account. |
| Backend, auth, database schema, `requireRole()`, shared schemas, infra, deployment | `@P1a6` | Backend lane. |

An agent working under any other account than `P1a6` must stay in the frontend lane. If a task seems to require backend, auth, schema or infra changes, open a clarification issue (Section 7) instead of doing it.

**[enforced]** In Claude Code, the lane is derived from `git config user.name`. Anyone other than `P1a6` is denied edits to backend-lane paths (listed in `.claude/hooks/lib.sh`). `CODEOWNERS` requires P1a6's review on those paths in every PR.

## 5. Locked technical decisions

Do not change these without explicit human approval:

| Area | Decision |
|---|---|
| Frontend | Next.js App Router, TypeScript |
| Backend | Node + Express routers under `/api`, REST routes per resource, self-hosted. Next.js renders pages only. Zod only for validation |
| Auth | Supabase Auth login. The Express API verifies the Supabase JWT and applies `requireRole()`. TOTP 2FA for admins via Supabase MFA. See `docs/DECISIONS.md` 2026-11-09 |
| Authorization | Custom `requireRole()` middleware (`kunde` / `admin`). Enforced in app code, NOT via Postgres RLS |
| Database | Postgres hosted on Supabase (database only), Drizzle ORM. Separate database from the tenant onboarding system |
| Hosting | Hetzner VPS, Docker Compose, behind Nginx/Caddy with TLS |
| Jobs and cache | Redis (cache only), BullMQ for background jobs. Socket.io only if live updates are needed |

## 6. Rules for agents

**Code**
- TypeScript strict mode. No `any` without a comment explaining why.
- Validate every request body and query with Zod at the route boundary.
- **[enforced]** Every non-public API route passes through `requireRole()`. CI fails on a route in `apps/api/src` without it (`scripts/check-routes.sh`).
- A `kunde` may only ever read or write data belonging to their own account. Always scope queries by the session user, never by an ID from the request alone.
- No secrets, tokens or real customer data in code, tests, fixtures, logs or ai-docs.

**Clean code**
- Small, single-purpose functions and components. If you need "and" to describe what one does, split it.
- Descriptive names over comments. Comment only the non-obvious "why", never the "what".
- No dead code, no commented-out code, no unused files or exports left behind.
- No premature abstraction: solve the task in front of you, not a hypothetical future one.
- Keep formatting consistent with the project's tooling; run `npm run typecheck` before committing.

**Language**
- Code, comments, commit messages and ai-docs: English.
- All user-facing UI text: German, formal "Sie" form unless `docs/DESIGN.md` says otherwise.
- Use the domain terms as-is: Mieterstrom, Zähler, Summenzähler, Netzbetreiber, Wohneinheiten, Abschlag, Grundgebühr, Vertragsstatus.

**Writing style (docs and ai-docs)**
- **[enforced]** No em dashes. Use colons, commas or separate sentences. CI checks added lines in Markdown files and the commit-msg hook checks commit messages.
- Short, factual, reviewable.

## 7. Stop and ask the human before

- Changing the database schema or writing a migration
- Changing anything in auth, sessions, 2FA or `requireRole()`
- Adding a new dependency
- Deleting or renaming files outside the scope of your task
- Anything that reads from or writes to `app.dachfuerdach.de` or its data
- Deviating from `docs/DESIGN.md` or `docs/ARCHITECTURE.md`
- Working in the frontend lane and the task needs backend, auth, schema or infra changes (Section 4)

**[enforced]** In Claude Code, edits to protected paths (schema, migrations, auth, session, middleware, `package.json`, lockfile, workflows, hooks, and this file) always trigger a permission prompt, even in permissive modes.

**How to ask:** don't just stop mid-task and wait. Open a GitHub issue with `gh issue create` so the question is tracked, then pause work on that part:
- Found a bug you can't safely fix within your current task's scope? Label `bug`. Describe what's broken, how to reproduce it, and what you expected.
- Need a product, design, or scope decision before you can continue? Label `needs-clarification` (quick question) or `needs-decision` (should also get an entry in `docs/DECISIONS.md` once resolved). Tag `@P1a6`.
- Never guess at an answer to keep moving, and never silently expand scope to work around a blocker.

## 8. Logging protocol (mandatory)

At the end of every working session that changed files, the agent MUST:

1. Create `ai-docs/YYYY-MM-DD_HHMM_<short-kebab-slug>.md` (example: `ai-docs/2026-09-23_1430_meine-daten-api.md`).
2. Fill it using `ai-docs/TEMPLATE.md`. Every section is required; write "None" if empty.
3. Add one line to the index table in `AI_LOGS.md` (newest on top), including which human and which AI tool did the work.
4. Never edit or delete previous log entries. If an earlier entry was wrong, write a new entry that corrects it and link back.

In Claude Code, `/log-session` does steps 1 to 3 from the template.

The log is for human review. Be honest about shortcuts, guesses, TODOs and anything you are unsure about. A log that hides problems is worse than no log.

**[enforced]** Claude Code cannot end a turn with uncommitted changes outside `docs/`, `ai-docs/` and `AI_LOGS.md` until a log entry exists. CI fails a PR that changes code without adding an `ai-docs/` entry and an `AI_LOGS.md` change.

## 9. Enforcement map

| Layer | Where | Covers | Tools |
|---|---|---|---|
| Claude Code hooks | `.claude/settings.json`, `.claude/hooks/` | Read gate, lane check, protected paths, log-before-stop | Claude Code only |
| Git hooks | `.githooks/` (activated by `npm install` via `prepare`) | Commit message format, em dashes, AI trailer | Any tool that runs `git commit` locally |
| CI | `.github/workflows/process.yml`, `scripts/` | Commit format, log entry, `requireRole()`, em dashes | Everything, including Lovable |
| Review | `.github/CODEOWNERS`, PR template | Backend lane, security checklist | Humans |

CI and CODEOWNERS only bind if branch protection on `main` requires the `process` check and code-owner review. That is a GitHub setting the repo owner must enable.

## 10. Commit structure

Use [Conventional Commits](https://www.conventionalcommits.org/) with a [gitmoji](https://gitmoji.dev/) shortcode prefix:

```
<gitmoji> <type>(<scope>): <subject>

<body, optional>

<trailers>
```

| Type | Gitmoji | Use for |
|---|---|---|
| `feat` | `:sparkles:` | new capability |
| `fix` | `:bug:` | corrects broken behavior |
| `fix` (security/data leak) | `:lock:` | auth, permission, or data-exposure fix |
| `fix` (urgent production issue) | `:ambulance:` | hotfix that can't wait for normal review |
| `refactor` | `:recycle:` | no behavior change, restructures code |
| `docs` | `:memo:` | docs, ai-docs, comments only |
| `test` | `:white_check_mark:` | adding or fixing tests |
| `chore` | `:wrench:` | config, tooling, deps, CI |
| `style` | `:art:` | formatting, no logic change |
| remove code/files | `:fire:` | deletions |

Use the shortcode text (`:sparkles:`), not a raw emoji character.

- **scope:** the area touched, e.g. `web`, `api`, `auth`, `db`, `meine-daten`, `admin`. Optional.
- **subject:** imperative mood, lowercase, no trailing period, under ~72 chars.
- **body:** only if the "why" isn't obvious from the subject. No em dashes.
- One logical change per commit.
- Reference the issue where relevant: `Refs #12` or `Closes #12`.

**Authorship trailer (mandatory for every AI-driven commit):**

```
Authored-By: <GitHub username>
```

Example: `Authored-By: P1a6`. Use the human's GitHub username only: no tool name, no email address, and not `Co-Authored-By`. Do not add any AI tool attribution (a co-author line naming the tool, a "Generated with" footer) to commits, merge commits, PR titles or bodies, or branch names. Which tool did the work is recorded in the `ai-docs/` entry.

**[enforced]** The commit-msg hook checks the format on every commit and requires the trailer when it detects Claude Code (`CLAUDECODE=1`). CI checks the format of every commit in a PR.

Example:

```
:lock: fix(auth): scope kunde queries to session user id

Zaehler list was filtering by the id in the query string, letting
one kunde read another's data. Now scoped to session.uid.

Closes #14
Authored-By: P1a6
```

## 11. Branches and pull requests

Two long-lived branches:

- `dev` is the default and integration branch. Everyone's work lands here.
- `main` is the release branch. Only `@P1a6` merges `dev` into `main`. Nobody else pushes or merges to `main`.

All work goes through a short-lived branch and a pull request into `dev`.

**Start from current dev:**

```
git switch dev && git pull
git switch -c frontend/<short-kebab-slug>
```

**Branch name:** `<prefix>/<short-kebab-slug>`, lowercase letters, digits and hyphens only, at most 50 characters in total. An issue number may lead the slug.

| Prefix | Use for | Who |
|---|---|---|
| `frontend/` | UI, styling, layout, copy, mock data | Leo, Jasper |
| `backend/` | API, auth, schema, shared, infra | `@P1a6` |
| `docs/` | docs, ai-docs, process files only | everyone |
| `hotfix/` | urgent production fix | `@P1a6` |

Examples: `frontend/meine-daten-price-cards`, `frontend/12-faq-accordion`, `backend/express-api-schema-v1`.

- Tools that create their own branch names (Claude Code worktrees, Cursor, Lovable) must be renamed to this form before the first push: `git branch -m <new-name>`.
- One branch per task, branched from the latest `dev`. Rebase or merge `dev` before opening the PR.
- Each commit follows Section 10, with the trailer `Authored-By: <your GitHub username>` and no AI tool attribution.
- Open a PR into `dev` with the PR template filled in. A frontend-lane PR must not touch backend-lane paths (Section 4).
- Releases: `@P1a6` opens a PR from `dev` into `main` and merges it. `dev` is the only allowed head branch for a PR into `main`.
- Never force-push `dev` or `main`.

**[enforced]** CI fails a PR whose head branch does not match the name rule (or is not `dev`). Whether direct pushes to `dev` and `main` are blocked depends on branch protection (Section 9), which needs GitHub Team on a private repository, so these rules are by agreement until that changes.
