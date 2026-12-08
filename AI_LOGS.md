# AI Work Log: Index

Every AI working session that changes files adds an entry here (newest on top). See `AGENTS.md` Section 8 for the rules and `ai-docs/TEMPLATE.md` for the format.

Earlier entries from the pre-monorepo Portal repository are not carried over. Their substance is in `docs/DECISIONS.md`.

| Date | Entry | Human | Agent | Status | Review needed |
|---|---|---|---|---|---|
| 2026-12-08 | [mock-audit-gaps](ai-docs/2026-12-08_1112_mock-audit-gaps.md) | P1a6 | Claude Code (Opus 5.5, four Sonnet 5.5 test agents) | Done | Yes: mock audit entries mirror the API, Reststrom link removed; minor test findings left open |
| 2026-12-08 | [projekt-anlegen-gaps](ai-docs/2026-12-08_1040_projekt-anlegen-gaps.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: new admin route creating Kunde and Projekt in one transaction, start status at most Installation (agent's choice), duplicate address check; not checked in http mode |
| 2026-12-07 | [feedback-fixes](ai-docs/2026-12-07_1437_feedback-fixes.md) | P1a6 | Claude Code (Opus 5.5) | Partially done | Yes: migration 0008 (approved), kunde may delete unsigned contracts, new route to apply prices to running contracts; Zählerfreunde URL and invoice fields open; not checked in http mode |
| 2026-12-07 | [abrechnung-admin](ai-docs/2026-12-07_1120_abrechnung-admin.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: migration 0007 (approved), schema files written without the permission prompt, invoice numbering under a lock, editable sheet with a new contract delete route; not applied on Supabase, not checked in http mode |
| 2026-12-07 | [admin-tables-fit-card](ai-docs/2026-12-07_1100_admin-tables-fit-card.md) | P1a6 | Claude Code (Sonnet 5.5) | Done | Yes: shared Table gets a scroll wrapper; narrow-card column hiding; real data not checked |
| 2026-12-07 | [shell-no-page-scroll](ai-docs/2026-12-07_1037_shell-no-page-scroll.md) | P1a6 | Claude Code (Opus 5.5) | Done | No: one class on the shell `main` |
| 2026-12-04 | [auth-users-functions](ai-docs/2026-12-04_1300_auth-users-functions.md) | P1a6 | Claude Code (Sonnet 5.5) | Done | Yes: migration 0006 with two security definer functions, replaces direct auth.users reads; not applied on Supabase yet |
| 2026-12-04 | [email-first-login](ai-docs/2026-12-04_1115_email-first-login.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: new public routes, first-login code flow and removed password pages; real Supabase flow not run, templates and SMTP to set up |
| 2026-12-03 | [password-link-email-code](ai-docs/2026-12-03_1407_password-link-email-code.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: emailed code before set-password, mock only; http flow unchanged; launch.json entry |
| 2026-12-03 | [admin-projektliste-layout](ai-docs/2026-12-03_1415_admin-projektliste-layout.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: table cell alignment fix affects every flat table; not checked with real data |
| 2026-12-03 | [migration-0005-rollout](ai-docs/2026-12-03_1342_migration-0005-rollout.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: journal backfill for 0002 to 0004, d4d_api grant step, Vercel branch was main |
| 2026-12-03 | [onboarding-vertraege](ai-docs/2026-12-03_1230_onboarding-vertraege.md) | P1a6 | Claude Code (Opus 5.5 and Sonnet 5.5, two workflows of 8 and 6 agents) | Done | Yes: migration 0005 data moves, kunde vs admin fields, not tested on real Supabase |
| 2026-11-26 | [change-log-readiness-auth-flow](ai-docs/2026-11-26_1505_change-log-readiness-auth-flow.md) | P1a6 | Claude Code (Opus 5.5, workflow of 6 agents) | Done | Yes: migration 0004, service key and password routes, public /passwort-* pages, hook root; not tested in a browser or on real Supabase |
| 2026-11-26 | [design-doc-console-checks](ai-docs/2026-11-26_1305_design-doc-console-checks.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: DESIGN.md page status, O1 and O2 marked done on P1a6's word |
| 2026-11-26 | [dev-testing-branch](ai-docs/2026-11-26_1224_dev-testing-branch.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: count subquery fix (#40), squashed Dependabot bumps incl. CI actions v7, #27 left open |
| 2026-11-26 | [mcp-connection-plan](ai-docs/2026-11-26_1019_mcp-connection-plan.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: MCP inside the API process, sign-in option and gaps G1 to G3, tenant data rule, SDK v2 needs zod 4 |
| 2026-11-25 | [hooks-worktree-root](ai-docs/2026-11-25_1530_hooks-worktree-root.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: hook root from the session cwd; takes effect once the main checkout has it |
| 2026-11-25 | [admin-projekt-anlegen-loeschen](ai-docs/2026-11-25_1445_admin-projekt-anlegen-loeschen.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: permanent delete (refused while Stromverträge exist); not checked in http mode |
| 2026-11-20 | [security-fixes](ai-docs/2026-11-20_1541_security-fixes.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: kunde view and journey mapping (O4), #15 field rule, CSP built at deploy time, Supabase console checklist still to run, O3 and O8 open |
| 2026-11-20 | [api-rate-limits](ai-docs/2026-11-20_1515_api-rate-limits.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: limiter runs before auth and verifies the token itself; no-op shim until routes/ drops the old calls; TRUST_PROXY hop count |
| 2026-11-20 | [scaling-roadmap](ai-docs/2026-11-20_1512_scaling-roadmap.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: capacity estimate is arithmetic, k6 baseline placeholder (#19), Redis deferral not yet in DECISIONS, early region decision |
| 2026-11-20 | [load-seed-k6](ai-docs/2026-11-20_1504_load-seed-k6.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: seed safety checks, BASE_URL guard, admin overview fails the 300 RPS target |
| 2026-11-20 | [openapi-v1-pagination](ai-docs/2026-11-20_1453_openapi-v1-pagination.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: public openapi docs on the real-data deployment (O11), new dependency, double mount under /api/v1 and /api |
| 2026-11-20 | [db-indexes-migrations](ai-docs/2026-11-20_1453_db-indexes-migrations.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: index-only migration 0003 (approved in #21), journal check before applying on Supabase, Compose migrate service |
| 2026-11-20 | [structured-logs](ai-docs/2026-11-20_1325_structured-logs.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: new dependency pino, request id handling, middleware order |
| 2026-11-20 | [stack-threat-model-runbook](ai-docs/2026-11-20_1242_stack-threat-model-runbook.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: open security items O1 to O10; console steps not checked in the consoles; PITR not drilled |
| 2026-11-20 | [docker-compose](ai-docs/2026-11-20_1242_docker-compose.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: CommonJS API build, CI workflow change, not checked against a real database |
| 2026-11-20 | [authz-matrix-test](ai-docs/2026-11-20_1243_authz-matrix-test.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: expected outcome per route; separate test database in the container; bug #15 (meter number probe) open |
| 2026-11-20 | [api-tooling](ai-docs/2026-11-20_1240_api-tooling.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: new dev dependencies, workflow change, lint casts in guards.ts |
| 2026-11-20 | [authored-by-trailer](ai-docs/2026-11-20_1303_authored-by-trailer.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: commit-msg hook and PR check rules, AGENTS.md change |
| 2026-11-20 | [ci-run-api-tests](ai-docs/2026-11-20_1143_ci-run-api-tests.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: new CI job (workflow change) |
| 2026-11-18 | [admin-readable-sections](ai-docs/2026-11-18_1716_admin-readable-sections.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: not checked in http mode with real data |
| 2026-11-18 | [dev-deploy-render-vercel](ai-docs/2026-11-18_1700_dev-deploy-render-vercel.md) | P1a6 | Claude Code (Opus 5.5) | Partially done | Yes: hosting deviates from Hetzner (#5); real data on a public deployment; not deployed by Claude |
| 2026-11-18 | [sheet-import](ai-docs/2026-11-18_1530_sheet-import.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: relaxed schema (0002), real customer data, Supabase sign-in and TOTP (auth), new dependency supabase-js, account linking via auth.users |
| 2026-11-17 | [agent-skills-docs](ai-docs/2026-11-17_1515_agent-skills-docs.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: stale uncommitted draft left in the main checkout |
| 2026-11-17 | [final-schema-8-tables](ai-docs/2026-11-17_1400_final-schema-8-tables.md) | P1a6 | Claude Code (Sonnet 5.5) | Partially done | Yes: email-based account linking (auth); hardening migration; mock UI still shows invitations |
| 2026-11-17 | [web-http-api-client](ai-docs/2026-11-17_1130_web-http-api-client.md) | P1a6 | Claude Code (Opus 5.5) | Partially done | Yes: saveMieter, token cookie; not checked in a browser |
| 2026-11-17 | [dev-branch-workflow](ai-docs/2026-11-17_1200_dev-branch-workflow.md) | P1a6 | Claude Code (Sonnet 5.5) | Done | Yes: work branches into dev vs direct commits on dev; dev needs these commits |
| 2026-11-17 | [collaborator-branch-rules](ai-docs/2026-11-17_1100_collaborator-branch-rules.md) | P1a6 | Claude Code (Sonnet 5.5) | Partially done | Yes: no branch protection possible; Leo and Jasper handles missing; main lacks backend work |
| 2026-11-16 | [express-api-schema-v1-1](ai-docs/2026-11-16_2323_express-api-schema-v1-1.md) | P1a6 | Claude Code (Sonnet 5.5, Opus 5.5) | Partially done | Yes: auth guards, invitation flow, regenerated 0000; not run on real Supabase |
| 2026-11-10 | [database-schema-v1](ai-docs/2026-11-10_1128_database-schema-v1.md) | P1a6 | Claude Code (Sonnet 5.5) | Done | Yes: hardening migration; Kunde-level tax breaks current UI contract; not run on real Supabase |
| 2026-11-10 | [setup-mattpocock-skills](ai-docs/2026-11-10_1000_setup-mattpocock-skills.md) | P1a6 | Claude Code (Opus 5.5) | Done | Yes: adapted domain.md; needs-clarification label missing |
| 2026-11-09 | [google-login-invites-admin-progress](ai-docs/2026-11-09_1500_google-login-invites-admin-progress.md) | P1a6 | Claude Code (Sonnet 5.5) | Partially done | Yes: Supabase decision; real Supabase wiring not started |
| 2026-11-04 | [coauthor-trailer-github-username](ai-docs/2026-11-04_1209_coauthor-trailer-github-username.md) | P1a6 | Claude Code (Sonnet 5.5) | Done | No |
| 2026-11-04 | [stop-hook-false-positive](ai-docs/2026-11-04_1153_stop-hook-false-positive.md) | P1a6 | Claude Code (Sonnet 5.5) | Blocked | Yes: stop.sh fix needs your approval |
| 2026-11-04 | [harden-agent-workflow-gates](ai-docs/2026-11-04_1800_harden-agent-workflow-gates.md) | P1a6 | Claude Code (Sonnet 5.5) | Partially done | Yes: shell write regex; CODEOWNERS handles and branch protection still open |
| 2026-11-04 | [align-sidebar-and-main-card](ai-docs/2026-11-04_1735_align-sidebar-and-main-card.md) | P1a6 | Claude Code (Sonnet 5.5) | Done | Yes: Meine Daten sub-nav inside new scroll container |
| 2026-11-04 | [sidebar-match-main-card](ai-docs/2026-11-04_1720_sidebar-match-main-card.md) | P1a6 | Claude Code (Sonnet 5.5) | Done | Corrects the glass sidebar entry below |
| 2026-11-04 | [glass-sidebar-portal-background](ai-docs/2026-11-04_1700_glass-sidebar-portal-background.md) | P1a6 | Claude Code (Sonnet 5.5) | Done | Yes: nav contrast on glass, mobile bar not restyled |
| 2026-11-04 | [agent-workflow-enforcement](ai-docs/2026-11-04_1530_agent-workflow-enforcement.md) | P1a6 | Claude Code (Sonnet 5.5) | Done | Yes: hook regexes, untested CI script |
