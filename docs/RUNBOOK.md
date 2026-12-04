# D4D Portal: Runbook

How to deploy, roll back, rotate secrets and restore the database. Written 2026-11-20 (issue #9) for the current dev deployment and the planned Hetzner setup.

Markers used below:

- **[console]** needs a login to the Render, Vercel, Supabase or Hetzner console.
- **[paid]** needs a paid plan or add-on. Check the plan before relying on the step.
- **[planned]** describes a setup that does not exist yet. Adjust file and service names once #8 (Docker) has landed.

Console menu names are as of November 2026. If a label has moved, look for the same function nearby.

Never paste secrets into issues, PRs, ai-docs, chat or logs. Store them only in the hosting consoles and in a password manager.

## 1. Inventory

| Piece | Where | Config source |
|---|---|---|
| API | Render Web Service, tracks `dev` | Render env vars (`docs/DECISIONS.md` 2026-11-18 lists them) |
| Web | Vercel project, root `apps/web`, production branch `dev` | Vercel env vars |
| Auth and Postgres | One Supabase project, eu-west-1 | Supabase console |
| Migrations | `apps/api/drizzle/`, applied by hand with `npm run db:migrate -w @d4d/api` (Render); by the one-shot `migrate` service (Docker Compose) | Check the journal first: `docs/DATABASE.md` Section 10 |

Render start command: `cd apps/api && npx tsx src/server.ts`. Build: `npm ci --include=dev`. Health check: `/health`. Do not change these without a decision entry: `dev` must stay deployable.

## 2. Deploy

### 2.1 Current: Render and Vercel from `dev`

Every merge into `dev` deploys both services automatically.

1. Before merging, check the PR: CI is green (`process`, `CI`), and if it contains a migration, decide the order:
   - Additive migration (new nullable column, new table): apply it to Supabase **before** merging, so the old code keeps working and the new code finds the column.
   - Anything that removes or renames: split into two PRs. First deploy code that no longer uses the old column, then apply the migration.
2. Apply a migration, if any **[console for the connection string]**:
   ```bash
   DATABASE_URL='<owner connection string from Supabase, Session pooler>' npm run db:migrate -w @d4d/api
   ```
   Run it from a checkout of the PR branch. Use the owner role only for migrations, never as the API's `DATABASE_URL`. Before the first run, and whenever migrations may have been pasted into the SQL Editor, do the journal check in `docs/DATABASE.md` Section 10, Step 1: `drizzle-kit migrate` trusts `drizzle.__drizzle_migrations` and re-runs everything it does not know. If the migration creates a table, grant it to the API role `d4d_api` right after (`docs/DATABASE.md` Section 10, Step 4); otherwise every route that reads it answers 500.
3. Merge the PR into `dev` on GitHub.
4. Watch the deploys **[console]**:
   - Render: service, **Events**. Wait for "Deploy live". A failed build leaves the previous version running.
   - Vercel: project, **Deployments**. Wait for the new production deployment to be "Ready".
5. Verify:
   ```bash
   curl -s https://<render-service>.onrender.com/health      # {"ok":true}
   curl -s -o /dev/null -w '%{http_code}\n' https://<render-service>.onrender.com/api/me   # 401 without a token
   ```
   Then sign in on the Vercel URL as an admin (password and TOTP), open the overview, and open one Projekt. In the browser network tab, API calls go to the Render URL with no CORS errors.
6. The Render free tier sleeps when idle **[paid to avoid]**: the first request after a pause can take up to a minute. That is not a failed deploy.

### 2.2 Planned: Docker Compose on Hetzner **[planned]**

Assumes a VPS with Docker, the repository at `/opt/d4d`, a `docker-compose.yml` from #8 with services `caddy`, `api`, `web`, `redis`, `worker`, and a `.env` next to it that is not in git (mode 600, owned by the deploy user).

1. Note the running version so you can roll back: `cd /opt/d4d && git rev-parse HEAD > ../d4d-previous-sha`.
2. Migrations run on their own: the `migrate` service applies pending ones before `api` starts, with the owner string from `.env.migrate` (mode 600, next to `.env`; `docs/DOCKER.md`). To apply them ahead of the code, run `docker compose run --rm migrate` after step 3's `git checkout`.
3. Update and build:
   ```bash
   ssh deploy@<vps>
   cd /opt/d4d
   git fetch origin
   git checkout --detach origin/main      # production deploys from main; use origin/dev for a staging box
   docker compose build --pull
   docker compose up -d
   ```
4. Verify:
   ```bash
   docker compose ps                       # every service "running" or "healthy"
   docker compose logs --since 5m api      # "api listening on :4000", no errors
   curl -s https://<portal-domain>/health
   ```
   Then the browser check from 2.1 step 5.
5. Clean up old images now and then: `docker image prune -f`.

## 3. Rollback

A code rollback never rolls back the database. If the bad release ran a migration, fix forward with a new migration or restore (Section 5).

### 3.1 Render (API) **[console]**

1. Service, **Events** (or **Deploys**). Find the last good deploy and click **Rollback**.
2. Render may turn off auto-deploy after a rollback. Check **Settings, Build & Deploy, Auto-Deploy** and leave it off until the revert or fix is merged (3.3). Otherwise any unrelated merge into `dev` would deploy the bad code again.
3. Verify `/health` as in 2.1 step 5.

### 3.2 Vercel (web) **[console]**

1. Project, **Deployments**. On the last good production deployment, choose **Instant Rollback** (or **Promote to Production**). **[paid]** On the Hobby plan only the previous production deployment can be the target; older ones need a Pro plan or a redeploy of that commit.
2. After an instant rollback, Vercel stops assigning new `dev` deployments to the production domain until you promote one again. Promote the fixed deployment once it is ready.

### 3.3 Permanent fix in git

The console rollback is temporary. Revert the change on `dev` through a PR, never by pushing to `dev`:

```bash
git switch dev && git pull
git switch -c hotfix/revert-<short-slug>
git revert -m 1 <merge-commit-sha>        # for a merged PR; plain `git revert <sha>` for a single commit
git push -u origin hotfix/revert-<short-slug>
gh pr create --base dev --title ":bug: fix(<scope>): revert <what>" --body "Reverts #<PR>. Closes #<incident issue>"
```

Edit the revert commit message to pass the commit-msg hook (`git commit --amend`): subject `:bug: fix(<scope>): revert <what>` (the hook accepts only the gitmojis in `AGENTS.md` Section 10) and the trailer `Co-Authored-By: <GitHub username>`. After the merge, turn Render auto-deploy back on and promote the new Vercel deployment.

### 3.4 Hetzner **[planned]**

```bash
cd /opt/d4d
git checkout --detach "$(cat ../d4d-previous-sha)"
docker compose build
docker compose up -d
curl -s https://<portal-domain>/health
```

## 4. Rotating secrets

Rotate on a schedule (suggestion: every 6 months), when a person with access leaves, and immediately when a secret may have leaked. On a leak: rotate first, investigate second.

General order: create the new secret, put it where it is used, redeploy, verify, then revoke the old one.

### 4.1 Supabase JWT signing keys (API uses JWKS) **[console]**

The API verifies tokens against `SUPABASE_JWKS_URL` (`apps/api/src/auth/token.ts`). `jose` caches the key set and refetches it when a token carries an unknown key id, so a rotation needs no API restart and no env change.

1. Supabase, **Project Settings, JWT Keys**. Create a **standby key**.
2. Wait until the standby key shows up in the JWKS:
   ```bash
   curl -s https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json
   ```
   It should list two keys.
3. Click **Rotate keys**. New tokens are signed with the new key; the old key stays in the JWKS as "previously used", so existing sessions keep working.
4. Wait at least the access token lifetime (default 1 hour, see **Authentication** settings), then **revoke** the old key. Users with an older session are asked to sign in again.
5. Verify: sign in as an admin and as a landlord; both reach their data. `curl` the JWKS again: only the new key (plus any standby) is listed.

On a suspected key leak, revoke the old key right after step 3 instead of waiting. Everyone has to sign in again.

### 4.2 Supabase API keys (publishable and secret) **[console]**

The web uses the publishable key (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`). The API uses no Supabase API key. A secret key or the legacy `service_role` key bypasses RLS (`apps/api/db/tests/02_security.sql`) and must never be in the web app or the repo.

1. Supabase, **Project Settings, API Keys**. Create a new publishable key (or secret key).
2. Vercel, **Settings, Environment Variables**: set `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the new value for Production. `NEXT_PUBLIC_*` values are baked in at build time, so **redeploy** the latest production deployment (**Deployments, Redeploy**, without the build cache).
3. Verify sign-in on the Vercel URL.
4. Delete the old key in Supabase.

If the project still uses the legacy `anon` and `service_role` JWT keys: those are tied to the legacy JWT secret. Move to the new publishable and secret keys instead of rotating the legacy secret, which would sign everyone out and break every legacy key at once.

### 4.3 `DATABASE_URL` (API database password) **[console]**

The API should connect as a dedicated non-owner role (`apps/api/.env.example`). Threat model item O6: confirm which role the Render value uses.

For a dedicated role, for example `d4d_api`:

1. Generate a password locally: `openssl rand -base64 36 | tr -d '/+='`.
2. Supabase, **SQL Editor**:
   ```sql
   ALTER ROLE d4d_api WITH PASSWORD '<new password>';
   ```
   Do not save this query as a snippet. The old password stops working for new connections at once; open pool connections stay until they close.
3. Render, **Environment**: update `DATABASE_URL` with the new password and choose **Save, rebuild and deploy** (or save, then **Manual Deploy**).
4. Verify `/health` and one signed-in page. In Render logs, no `password authentication failed`.

Expect a short window of failed requests between step 2 and the new deploy being live. To avoid it, create a second role with the same grants, switch `DATABASE_URL` to it, then drop or lock the old role.

For the `postgres` owner role (only used for migrations): Supabase, **Project Settings, Database, Reset database password**. Update your local password manager. Nothing deployed should use it.

### 4.4 `SUPABASE_JWT_SECRET`

Not set on Render (the deployed API uses JWKS; `apps/api/src/config.ts` allows exactly one of the two). It is only used locally and in tests with `DEMO_LOGINS`. To rotate locally: `openssl rand -base64 48`, put it in `apps/api/.env`, restart `npm run dev -w @d4d/api`. Demo tokens signed with the old value stop working.

### 4.5 After any rotation

- Search the repo for the old value by its first characters to be sure it was never committed: `git log -p -S '<first 8 chars>' --all`. If it was, the secret is leaked regardless of rotation; note it in the incident issue.
- Note date, secret name (never the value) and reason in the incident or ops issue.

## 5. Supabase point-in-time recovery

**[paid]** Point-in-time recovery (PITR) is an add-on on the Pro plan and above, and needs a compute size above the smallest. Without it, Pro plans keep daily backups (7 days) that restore to the time of the backup only. The Free plan offers no restorable backups in the console: on Free, the only fallback is your own `pg_dump` (5.4). Threat model item O7.

A restore replaces the **whole** database of the project, including `auth.users`, MFA factors and profiles. Everything written after the target time is lost: data changes, new sign-ups, newly enrolled TOTP factors.

### 5.1 Before the restore

1. Open an incident issue (`bug` label) with what happened and the suspected time of the damage, in UTC.
2. Stop writes so nothing new is lost or mixed in **[console]**: Render service, **Settings, Suspend Web Service**. The web app will show errors; that is expected.
3. Record the current state so you can compare afterwards. In the Supabase **SQL Editor**, run and save the output in the incident issue (counts only, no personal data):
   ```sql
   SELECT 'kunde' AS t, count(*) FROM kunde UNION ALL
   SELECT 'projekt', count(*) FROM projekt UNION ALL
   SELECT 'wohnung', count(*) FROM wohnung UNION ALL
   SELECT 'zaehler', count(*) FROM zaehler UNION ALL
   SELECT 'stromvertrag', count(*) FROM stromvertrag UNION ALL
   SELECT 'abrechnung', count(*) FROM abrechnung UNION ALL
   SELECT 'profile', count(*) FROM profile UNION ALL
   SELECT 'audit_log', count(*) FROM audit_log UNION ALL
   SELECT 'auth.users', count(*) FROM auth.users;
   ```
4. Pick the target time: just before the damage. The audit log helps find it:
   ```sql
   SELECT at, actor_role, entitaet, aktion, changes FROM audit_log ORDER BY at DESC LIMIT 50;
   ```
5. If possible, take a dump of the current (damaged) state first, so later writes can be recovered by hand (5.4).

### 5.2 Restore **[console]** **[paid]**

1. Supabase, **Database, Backups, Point in time**.
2. Choose the target date and time. Check the time zone shown in the picker.
3. Confirm. The project is unavailable during the restore; duration grows with database size.
4. If the console offers **Restore to a new project**, prefer it for a partial problem: restore into a new project, copy the needed rows back by hand, and leave the live project untouched. The rest of this section assumes an in-place restore.

### 5.3 Verify after the restore

Run these in the **SQL Editor**:

1. Row counts: the query from 5.1 step 3. Counts should match the state at the target time, not the damaged state.
2. Schema is complete (migration `0002` applied: these columns are nullable):
   ```sql
   SELECT table_name, column_name, is_nullable FROM information_schema.columns
   WHERE table_schema = 'public' AND (table_name, column_name) IN (('kunde','vorname'), ('projekt','vertragsstatus'), ('zaehler','art'));
   -- all three: is_nullable = YES
   ```
3. Lockdown is intact (same checks as `apps/api/db/tests/02_security.sql`):
   ```sql
   SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity;   -- 0 rows
   SELECT count(*) FROM pg_policies WHERE schemaname = 'public';                                                         -- 0
   SELECT has_table_privilege('anon', 'public.kunde', 'SELECT'), has_table_privilege('authenticated', 'public.kunde', 'SELECT');  -- false, false
   ```
4. Roles and links:
   ```sql
   SELECT role, count(*) FROM profile GROUP BY role;
   SELECT count(*) FROM kunde WHERE user_id IS NOT NULL;   -- linked landlord logins
   ```
5. Resume the API **[console]**: Render, **Resume Web Service**. Then:
   ```bash
   curl -s https://<render-service>.onrender.com/health    # {"ok":true}
   ```
6. Sign in as an admin (password and TOTP) and open the overview; sign in as a landlord, if one is linked, and open their Projekt.
7. Tell affected users what was lost: changes and sign-ups after the target time, and TOTP factors enrolled after it (those admins enroll again).
8. Run the security advisor: Supabase, **Advisors, Security Advisor**. No new findings.
9. Close the incident issue with the before and after counts and the target time.

### 5.4 Own dump as a fallback

Works on every plan. Needs the owner connection string **[console]** and a local `pg_dump` of the same major version as the server (Postgres 17).

```bash
pg_dump '<owner connection string, Session pooler>' --format=custom --no-owner --file=d4d-$(date -u +%Y%m%dT%H%MZ).dump
```

The dump contains real personal data. Store it encrypted outside the repository and delete it when it is no longer needed. It does not include `auth` schema users unless you dump that schema too (`--schema=public --schema=auth`), and restoring `auth` by hand is not supported by Supabase; prefer the console restore when it exists.

### 5.5 Restore drill

Do this once before relying on it, and after plan changes **[paid]**:

1. Create a scratch Supabase project, apply the migrations (`npm run db:migrate -w @d4d/api`) and load synthetic data (`apps/api/db/fixtures.sql` or the seed), never the real data.
2. Note the counts, change some rows, wait a few minutes, then restore to a time before the change (5.2).
3. Run 5.3 steps 1 to 4 and confirm the change is gone.
4. Record the date and the restore duration in `docs/DECISIONS.md` (backup decision) or the ops issue, and delete the scratch project.

## 6. Supabase Auth hardening checklist **[console]**

For P1a6. Closes threat model O1, O2 and O9 once every box is ticked. Nothing here can be done from code, and no agent changes these settings. Work in the Supabase project that holds the real data (eu-west-1). Read-only SQL runs in the SQL Editor; it contains no secrets but returns real emails, so do not copy the results into issues or chat.

### 6.1 TOTP for every admin (O1)

Until an admin has a verified TOTP factor, anyone with that admin's password can enroll their own factor and pass aal2.

1. Authentication > Multi-Factor: TOTP is enabled (it is, the web enrollment uses it). Leave phone MFA off.
2. List admins without a verified TOTP factor:
   ```sql
   SELECT u.email, u.last_sign_in_at
   FROM profile p JOIN auth.users u ON u.id = p.user_id
   WHERE p.role = 'admin'
     AND NOT EXISTS (
       SELECT 1 FROM auth.mfa_factors f
       WHERE f.user_id = p.user_id AND f.factor_type = 'totp' AND f.status = 'verified');
   ```
3. Ask each listed admin to sign in on the portal now and finish the 2FA setup (QR code) in one sitting.
4. Unverified leftovers from aborted enrollments: `SELECT u.email, f.created_at FROM auth.mfa_factors f JOIN auth.users u ON u.id = f.user_id WHERE f.status = 'unverified';`. Delete them in Authentication > Users > the user > Factors, after asking the person.
5. Run step 2 again. Done when it returns no rows.
6. An admin who cannot finish today: remove the admin profile until then (`DELETE FROM profile WHERE user_id = '<id>';` only after checking the row is the right one), so the password alone opens nothing.

### 6.2 Sign-ups off, email confirmation on (O2)

Account linking trusts a confirmed email (`apps/api/src/services/kunde.ts`). With sign-ups open, anyone can create a login; with "Confirm email" off, the email would not be proven.

1. Authentication > Sign In / Providers > User Signups: turn **off** "Allow new users to sign up". Landlord logins are created by D4D until invitations exist (Authentication > Users > Add user > Send invitation).
2. Same page, Email provider: "Confirm email" stays **on**.
3. Check: the setting shows as off after a page reload, and Authentication > Users > Add user still works for staff. The portal has no self-registration page in http mode, so the console setting is the only gate.
4. Before ever turning sign-ups on again: compare the imported Kunde emails with the people they belong to (sheet import log, security review Medium).

### 6.3 Demo profiles and stale accounts (O9)

The 2026-11-18 import kept 4 profiles. The demo personas (`apps/api/src/db/demo-personas.ts`, emails on `.test` domains, user ids `00000000-0000-4000-8000-0000000000a*`) must not exist in this project.

1. List every profile with its login:
   ```sql
   SELECT p.role, u.email, u.created_at, u.last_sign_in_at
   FROM profile p JOIN auth.users u ON u.id = p.user_id
   ORDER BY p.role, u.email;
   ```
2. Any row with a `.test` email or a `00000000-0000-4000-8000-...` id: delete the user in Authentication > Users (the profile goes with it, `ON DELETE CASCADE`).
3. Any `kunde` profile whose Kunde is not linked (`SELECT p.user_id FROM profile p LEFT JOIN kunde k ON k.user_id = p.user_id WHERE p.role = 'kunde' AND k.id IS NULL;`): it blocks that person's account linking. Delete it after checking who it is.
4. Render env still has `DEMO_LOGINS=false` (Section 2.1); the config refuses demo logins in production anyway.

### 6.4 After the checklist

Tick O1, O2 and O9 in `docs/THREAT-MODEL.md` Section 5 in a docs PR with the date, without pasting any query results.

## 7. Anmeldung, Code und Passwort (Supabase) **[console]**

How a landlord signs in for the first time, and how anyone resets or changes a password. The login page asks for the email first. `POST /api/anmeldung/status` answers whether a password is set, the first-login code is needed, or the email has no access. `POST /api/anmeldung/code` (`apps/api/src/services/anmeldung.ts`) emails a six-digit code through the Supabase Auth admin API; the web exchanges it with supabase-js `verifyOtp`, sets the password with `updateUser` and links the login to the Kunde (`POST /api/konto/verknuepfen`). `/konto` calls `POST /api/konto/passwort` (`apps/api/src/services/passwort.ts`), which checks the current password on the server. The admin "Einladen" button (`apps/api/src/services/einladung.ts`) only sends a notice that the access is ready. Nothing here works until 7.1 to 7.3 are done. Decision: `docs/DECISIONS.md` 2026-12-04.

### 7.1 API settings on Render

Render, API service, **Environment** (mark the key as secret):

| Variable | Value |
|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase, Project Settings > API Keys, the secret (service role) key. Server only: never in Vercel, never with a `NEXT_PUBLIC_` prefix, never in chat or issues |
| `WEB_URL` | The web app's URL, e.g. the Vercel production URL, without a trailing slash. Needed for the admin notice email |

Without `SUPABASE_URL` and the key, the login code and `/konto` cannot work (API: `503 anmeldung_nicht_konfiguriert` and `503 passwort_nicht_konfiguriert`). Without all three the invite button answers "Einladungen sind auf diesem Server noch nicht eingerichtet". The key bypasses every Supabase restriction, so rotate it like the other API keys (Section 4.2) and update Render the same day.

### 7.1a Database functions for the login check

The API role `d4d_api` cannot be granted `USAGE` on Supabase's `auth` schema (Supabase owns it; the grant silently does nothing), so `POST /api/anmeldung/status` and the account linking read `auth.users` through two functions from migration `0006_auth_users_functions`: `public.anmelde_login(email)` and `public.login_confirmed_email(user_id)`. They run with the migration role's rights, `d4d_api` has `EXECUTE` only, and the password hash never leaves the database. Apply the migration first (Section 2.1, `docs/DATABASE.md` Section 10). Then check, in the SQL Editor:

```sql
SELECT has_function_privilege('d4d_api', 'public.anmelde_login(text)', 'EXECUTE')        AS login_fn,
       has_function_privilege('d4d_api', 'public.login_confirmed_email(uuid)', 'EXECUTE') AS email_fn,
       has_function_privilege('anon', 'public.anmelde_login(text)', 'EXECUTE')            AS anon_login_fn,
       has_table_privilege('d4d_api', 'auth.users', 'SELECT')                             AS table_read;   -- true, true, false, false
```

If `login_fn` is `false`, the role `d4d_api` did not exist when the migration ran (the migration prints a notice and skips the grant): `GRANT EXECUTE ON FUNCTION public.anmelde_login(text) TO d4d_api;` and the same for `login_confirmed_email(uuid)`. A login page that answers "Unbekannter Fehler" is the API returning 500 for `/anmeldung/status`: read the Render log for `unhandled error`.

If column grants on `auth.users` were made for `d4d_api` while debugging, remove them, the functions replace them:

```sql
REVOKE SELECT (id, email, email_confirmed_at, encrypted_password) ON auth.users FROM d4d_api;
```

### 7.2 Auth settings

Supabase, Authentication:

1. URL Configuration > **Site URL**: the web app's production URL. **Redirect URLs**: `<web URL>/login` and `http://localhost:3000/login` (the notice email links there).
2. Sign In / Providers > Email: keep sign-ups off (Section 6.2). The API creates the login of a first-time landlord itself, already confirmed, without a password. Set the minimum password length to 10, the same rule the web shows.
3. Emails > "Email OTP expiration": 600 seconds (10 minutes) and "Email OTP length" 6.
4. Turn **on** "Secure password change". The password is set right after the code, on a fresh session, which Supabase accepts. If it refuses ("Bitte melden Sie sich ab und setzen Sie Ihr Passwort über „Passwort vergessen?“ neu."), turn the setting off again and note it in `docs/THREAT-MODEL.md`.
5. Security notifications (where offered): turn on "Password changed". Every change through `/konto` is also in the audit log (`Anmeldung geändert`, field `passwort`).

### 7.3 Email templates (German, formal)

Supabase, Authentication > Emails > Templates. The code replaces the old links, so no template may contain `{{ .ConfirmationURL }}` or `{{ .TokenHash }}`.

**Magic Link** (carries the login code, used for the first login and for "Passwort vergessen?")

- Subject: `Ihr Anmeldecode für das Dach für Dach Kundenportal`
- Body:
  ```html
  <p>Guten Tag,</p>
  <p>Ihr Code für das Dach für Dach Kundenportal lautet:</p>
  <p style="font-size:24px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
  <p>Der Code ist 10 Minuten gültig und funktioniert einmal. Wenn Sie ihn nicht angefordert haben, können Sie diese E-Mail ignorieren.</p>
  <p>Freundliche Grüße<br>Ihr Team von Dach für Dach</p>
  ```

**Invite user** (sent by the admin "Einladen" button, a notice without a link that sets anything)

- Subject: `Ihr Zugang zum Dach für Dach Kundenportal ist bereit`
- Body:
  ```html
  <p>Guten Tag,</p>
  <p>Dach für Dach hat für Sie einen Zugang zum Kundenportal eingerichtet. Dort sehen Sie, wie weit Ihr Mieterstrom-Projekt ist, und ergänzen die Daten, die wir noch von Ihnen brauchen.</p>
  <p><a href="{{ .SiteURL }}/login">Zur Anmeldung</a></p>
  <p>Geben Sie dort Ihre E-Mail-Adresse ein. Beim ersten Mal senden wir Ihnen einen Code, mit dem Sie Ihr Passwort festlegen.</p>
  <p>Freundliche Grüße<br>Ihr Team von Dach für Dach</p>
  ```

Use the **Magic Link** template for the first login too: the API creates the login confirmed, so Supabase sends the Magic Link mail, not "Confirm signup". `{{ .SiteURL }}` always points at the production web app.

### 7.4 Mail delivery limits

- The built-in Supabase mailer only delivers to addresses of the project's team members (Organization > Team) and only a few mails per hour. Real landlords never receive it, and the login code would never arrive.
- For testing: use the team members' own addresses, or set up custom SMTP first.
- Before real landlords sign in: Project Settings > Authentication > SMTP Settings with the D4D mail provider, a sender like `portal@<D4D domain>`, and the rate limit under Authentication > Rate Limits raised to what the provider allows. A code refused by the limit shows "Der E-Mail-Versand ist gerade ausgelastet" (API: `429 mail_limit`). The API also allows 5 codes per email and hour.

### 7.5 Known limits

- Admins never get a login code: the code opens an aal1 session, and an inbox alone must not open an admin session. An admin who forgot the password, or has none, is shown "kein Zugang". D4D resets passwords and creates admin logins in Authentication > Users.
- The login page tells whether an email belongs to a customer ("kein Zugang hinterlegt"). Accepted on 2026-12-04, limited to 30 checks per 15 minutes per IP address.
- A Kunde who asked for a code gets a Supabase login without a password at that moment. It cannot sign in without a fresh code and has no profile until the landlord has set a password and linked.
- The account status in the admin list is "Konto aktiv" or "Nicht eingeladen" and does not track the notice email. Each notice writes an audit row (`kunde`, `aendern`, `einladung`) without the address.
- Sending the notice to a landlord whose login already exists is refused ("Für diese E-Mail-Adresse gibt es bereits ein Konto"). That landlord just signs in.

### 7.6 Test checklist for P1a6

Use your own addresses that are team members of the Supabase project (7.4), here `<test-adresse-1>` for the landlord and your admin login. Never use a real landlord's address. Mark the test data as synthetic so it can be deleted afterwards.

1. Settings 7.1 to 7.3 are in place, Render and Vercel have redeployed.
2. Sign in as admin (email, password, TOTP). Create a Kunde "Testvermieter" with `<test-adresse-1>` and a Projekt "Teststraße 1" for it. The web has no form for new Kunden yet: use Swagger UI at `<API URL>/api/v1/docs` with your admin access token (`POST /admin/kunden`, then `POST /admin/kunden/{kundeId}/projekte`), or insert both rows in the Supabase SQL Editor.
3. Sign out. On `/login` enter an address without an account: expect "Für diese E-Mail-Adresse ist kein Zugang hinterlegt" and no mail.
4. Enter `<test-adresse-1>`: expect "Erste Anmeldung". Click **Code senden**, open the mail, enter the code. A wrong code shows an error. Try a short password and two different ones: the rules and errors show. Set a valid one. Expect to land on `/uebersicht` as Testvermieter.
5. Sign out, enter `<test-adresse-1>` again: expect the password field. A wrong password shows an error, the right one signs in.
6. Sign out, click **Passwort vergessen?**, enter the code from the mail, set a new password, land on `/uebersicht`.
7. Open **Konto**: a wrong current password shows "Das aktuelle Passwort ist falsch"; a correct one plus a new password shows "Passwort geändert".
8. As admin, open **Konto** and change your own password with your TOTP session. If Supabase refuses, note the German message and the setting in 7.2.
9. Clean up: delete the Testvermieter login in Authentication > Users, then the Kunde and Projekt rows (or keep them marked as test data).
