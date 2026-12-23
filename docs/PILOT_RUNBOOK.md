# Haretna Pilot Operations Runbook (W14)

**Status:** this is the W14 **QA / defense release**. Real resident pilot
admission remains **CLOSED**. This runbook describes required operator procedures. It is not
evidence that any external gate has passed. Automated evidence is recorded in
`docs/verification/`. Live HTTPS, R2 credentials, Neon restore, device testing
and human staffing are operator-provisioned gates. They are never inferred from
configuration.

**Authority:** A1, A13, A29, A34-A37 (see [PILOT_DECISIONS.md](PILOT_DECISIONS.md)),
[PILOT_SPEC.md](PILOT_SPEC.md) §8 and §11, and the W14 ADRs:
[0001](adr/0001-role-admission-single-source-of-truth.md) (identity authority),
[0002](adr/0002-single-origin-render-service.md) (single-origin Render service),
[0003](adr/0003-private-r2-through-api-fail-closed.md) (private R2, fail closed).
Deployment, secret ownership and staffing are operator decisions. This repository
only encodes the safe defaults.

> All W14 parts (R2 adapter, scheduler, `/api/health`, single-origin static
> serving, demo seed) are implemented on the release revision. Where this
> runbook and a checked-in descriptor disagree, the descriptor on the release
> revision wins. Record the discrepancy as a finding.

---

## 1. Environment contract and topology

### 1.1 Topology (W14 deployment design)

| Component | Provider | Notes |
| --- | --- | --- |
| Web + API | **One Render web service** (free tier, single instance) | NestJS serves `frontend/dist` and `/api/*` on one HTTPS origin. Cookies stay `HttpOnly; Secure; SameSite=Strict`, with CSRF double-submit. `trust proxy = 1` assumes Render's single edge hop: verify it in the live smoke (§7.2, client IP row). |
| Database | **Neon PostgreSQL** | Runtime uses the pooled (`-pooler`) connection string. Migrations use the direct string. Eleven migrations: nine W02, the additive `w14_s3_provider`, and `terms_optional_conditions` (relaxes one CHECK so terms free text may be empty). |
| Object storage | **Cloudflare R2** (storage only) | Two private buckets, `haretna-public` and `haretna-private`, both with public access disabled. Every read goes through the API. No `r2.dev` URL, no presigned URL. Cloudflare is **not** used for hosting, proxying or DNS. |
| Keep-alive | External uptime monitor | Pings `GET /api/health` (cheap, with no DB-heavy or storage calls) often enough to stop the free instance from sleeping. |
| Scheduler | In-process (`@nestjs/schedule`) | Outbox delivery every 30 s, loan reminders hourly, retention daily. Each job runs once on boot and then on its timer, with an in-memory overlap guard. |

Single-instance constraints: the throttler (rate limit) and the scheduler are
in-memory. **Do not scale horizontally.** That requires a shared throttle store
and a distributed job lock first. Render's free tier has no persistent disk,
so nothing durable may live on the instance filesystem.

There is no Supabase anywhere. `LocalStorageService` exists for development
and CI only. In production, storage is R2 or the request fails. There is no
local fallback.

### 1.2 Environment variables

Set these in the Render dashboard (or `render.yaml` `sync: false` entries).
Never commit them.

| Variable | Required in production | Rule |
| --- | --- | --- |
| `NODE_ENV` | yes | exactly `production` |
| `DEPLOYMENT_TIER` | yes | `staging` for the QA/defense release |
| `DATABASE_URL` | yes | Neon **pooled** connection string (host contains `-pooler`), `sslmode=require`. Runtime only. |
| `DIRECT_DATABASE_URL` | yes | Neon **direct** (non-pooled) connection string, used **only** by `prisma migrate deploy`. |
| `JWT_SECRET` | yes | generated (e.g. `openssl rand -hex 64`). Never the sample value or another environment's value. Rotating it makes stored initiative meeting places undecryptable; the server then shows the initiative's location text (A48). |
| `CORS_ORIGINS` | yes | the exact Render HTTPS origin (e.g. `https://<service>.onrender.com`). No `*`, no localhost. |
| `COOKIE_SECURE` | yes | exactly `true`. The API refuses to boot otherwise. |
| `S3_ENDPOINT` | yes | `https://<account-id>.r2.cloudflarestorage.com` |
| `S3_REGION` | yes | `auto` |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | yes | R2 API token scoped to the two buckets only, Object Read & Write |
| `S3_PUBLIC_BUCKET` | yes | `haretna-public` |
| `S3_PRIVATE_BUCKET` | yes | `haretna-private`. **Bucket names are immutable once objects exist**: rows store the logical key, and a purge proves absence only in the currently configured bucket. Never repoint `S3_*_BUCKET` to a different bucket. |
| `PILOT_DEMO_SEED` | yes | `disabled` on Render. The demo seed runs only from an operator laptop (§2.2). |
| `DEPLOYMENT_TIER` | yes | `staging` for the QA/defense service |
| `WEB_DIST_DIR` | yes | `../frontend/dist` (relative to `backend/`): enables same-origin web serving |
| `DATABASE_POOL_MAX` | no | runtime pool size, default `5` (keep small on the Neon free tier) |
| `DATABASE_TX_MAX_WAIT_MS` / `DATABASE_TX_TIMEOUT_MS` | no | interactive transaction wait/timeout, defaults `15000` / `20000` ms so a cold-woken Neon compute (~3 s first connection) does not fail requests with `P2028` |
| `RETENTION_ACTOR_ID` | recommended | ID of an admitted, uninvolved Super Admin acting as retention officer for the daily 30/180-day purges. Unset: due purges are only reported (`RETENTION_PENDING` log) and stay pending. |
| `SCHEDULER_ENABLED` | no | jobs run automatically in production; `false` disables them |
| `PORT` | provided by Render | do not override |

Development-only variables (`STORAGE_PUBLIC_ROOT`, `STORAGE_PRIVATE_ROOT`,
`THROTTLE_*`) configure the local adapter and test throttling. Production
ignores `THROTTLE_ENABLED=false`.

Templates: `.env.example`, `backend/.env.example`, `frontend/.env.example`.
Copy them, replace every `CHANGE_ME`, and never commit the filled file.
`node scripts/release/verify-release-config.mjs` is the static gate. It fails on
embedded secrets, demo seeding in build/start, or an incomplete CI contract.

### 1.3 Migrations

Migrations are reviewed, forward-only and additive for W14. Run them against
Neon through the **direct** connection:

```bash
cd backend
# DIRECT_DATABASE_URL must be set; prisma.config.ts points migrate at it.
npx prisma migrate deploy
npx prisma migrate status   # expect 10 applied, none pending
```

Never point `migrate deploy` at the pooled URL: PgBouncer transaction pooling
breaks the advisory locks and session state that migrations rely on. Never run
`migrate reset`, `db push` or a seed against a shared database.

**Throwaway-branch proof (release gate).** Before the first deploy, create a
Neon branch from the target database. Apply all twelve migrations there and run
the full E2E proof against it: the `w02_retention_executor` role, the SECURITY
DEFINER functions, the GRANTs and the triggers. Record the branch ID and the
results, then delete the branch.

### 1.4 Startup order

1. Provision the Neon project and database, the two R2 buckets with a
   bucket-scoped token, the Render service with its env (§1.2), and the
   keep-alive monitor.
2. Run `npx prisma migrate deploy` with `DIRECT_DATABASE_URL` (§1.3).
3. Deploy the Render service (`autoDeploy` stays off; deploying needs explicit
   operator authorization).
4. Confirm `GET /api/health` returns 200, and that `/` serves the web app from
   the same origin.
5. Run the live smoke (§7.2): HTTPS, cookie flags, CSRF, private R2 read and
   purge, cold start.
6. Keep real resident admission closed (§10).

### 1.5 Cold start and keep-alive

The free instance sleeps after a period without traffic. A request that wakes
it takes **about 30-60 s**. While the keep-alive monitor is running, QA should
not see this. If the monitor stops, the first request is slow and scheduled jobs
pause until the next request wakes the instance. On boot, each job runs once and
catches up (outbox and reminders are retry-safe; retention is idempotent). Jobs
are never reported as done when they did not run.

---

## 2. Controlled Super Admin bootstrap and demo data

### 2.1 Controlled Super Admin bootstrap

No password exists in the repository, CI or the deployment descriptors.

1. Generate a one-time password (minimum 12 characters, preferably 24+) and
   write it to a file only you can read, e.g.
   `/run/secrets/pilot_super_admin_password` with mode `0400`.
2. From `backend/`, with the target `DATABASE_URL` available:

   ```bash
   PILOT_BOOTSTRAP_CONFIRM=YES \
   PILOT_BOOTSTRAP_ALLOW_PRODUCTION=YES \
   PILOT_SUPER_ADMIN_PHONE=+963XXXXXXXXX \
   PILOT_SUPER_ADMIN_PASSWORD_FILE=/run/secrets/pilot_super_admin_password \
   npx ts-node scripts/pilot-bootstrap-super-admin.ts
   ```

   The script refuses a TTY password prompt, a password passed on the command
   line, an existing non-super-admin account, and a second Super Admin without
   `PILOT_BOOTSTRAP_ROTATE=YES`. It prints only a masked phone and writes a
   redacted `ADMINISTRATION` audit event.
3. Delete the password file. Record the operator and timestamp in the release
   evidence. Force the first login to change the password through the
   supervised process.
4. Bootstrap is an offline, one-time action. It is not a login bypass, and it
   does not create invitations or skip phone ownership.

> **Known issue (found in W14, pre-existing since W12):** on a fresh W02 database
> this script fails with `BOOTSTRAP_FAILED`, because it writes an already
> `ADMITTED` Super Admin without the admission provenance the W02 triggers
> require (`W02_ADMISSION_PROVENANCE_REQUIRED`), and without a canonical
> neighborhood. For the W14 QA/defense staging environment, use the demo seed
> (§2.2), which admits both Super Admins through the real provenance chain
> (each admitted by the other). Fixing the real-pilot bootstrap is a deferred
> gate (§9.2).

### 2.2 Demo seed (QA/defense data, laptop only)

The QA/defense environment is populated by the W14 Arabic demo seed. It
creates the 116 reference neighborhoods of Damascus, Homs, Aleppo and Hama
(`backend/src/neighborhoods/reference-neighborhoods.ts`, coarse centers) plus
one disabled neighborhood (exclusion demo), two super_admins, one committee member
assigned to الميدان, six clean QA users (أبو خالد and أم سامر in الميدان، سامي
in المزة، ليلى in الشعلان، رنا in الحاضر، نور in القصور), 12 OPEN requests
in seven neighborhoods — الميدان، المزة، الشعلان، المالكي in Damascus and
الحاضر، القصور، النصر in Hama (six categories, two urgent, two
anonymous), and two approved and one pending initiative. The header comment
of `backend/seed.ts` lists every account and request and what QA
should see.

- The QA accounts start with **zero** exchanges, disputes, ratings and
  notifications, and own only OPEN requests: every exchange a tester sees is
  one they created. The seed checks this and fails otherwise.
- Each user's Home feed (`GET /posts`) is every OPEN request except their own
  (10 of 12 for each QA user); own requests are under `GET /posts?scope=mine`.
  Bands: same neighborhood "نفس الحي", another within 10 km "قريب", farther
  or in another city "بعيد". The seed prints the feeds of أبو خالد and رنا and the per-neighborhood
  counts.
- Lifecycle fixtures for the defense demo (a completed exchange rated 5/5 both
  ways, and a dispute with a committee decision and an appeal) exist only
  between two separate accounts, "تجريبي — وليد" and "تجريبي — هالة" (phones
  `+96399…`; QA and staff phones are `+96393…`). Never hand them to QA as
  ordinary accounts.
- Run it **manually from an operator laptop only**, never from Render's build
  or start command, never from CI.
- It refuses to run unless **all** of these hold: `PILOT_DEMO_SEED=enabled`,
  `DEPLOYMENT_TIER=staging`, `NODE_ENV` is not `production`, and **zero pilot
  users** in the target database. It is not idempotent by design: a second run
  on a seeded database is refused (`DEMO_SEED_REQUIRES_EMPTY_PILOT_USERS`).
- It prints **random passwords once**, to the terminal. Copy them straight into
  the out-of-band delivery channel for QA (see [QA_HANDOFF.md](QA_HANDOFF.md)).
  Never commit them, paste them into tickets or chat logs, or store them in
  the repository.
- Command, from `backend/` with dev dependencies installed and `NODE_ENV`
  unset. Use the Neon **direct** connection string: the seed does no DDL, but
  it runs many interactive transactions and needs no pooler.

  ```bash
  PILOT_DEMO_SEED=enabled DEPLOYMENT_TIER=staging   DATABASE_URL='<Neon direct connection string>'   npx ts-node seed.ts
  ```

  PowerShell (one line):

  ```powershell
  Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue; $env:PILOT_DEMO_SEED='enabled'; $env:DEPLOYMENT_TIER='staging'; $env:DATABASE_URL='<Neon direct connection string>'; npx ts-node seed.ts; Remove-Item Env:PILOT_DEMO_SEED, Env:DEPLOYMENT_TIER, Env:DATABASE_URL
  ```

  It admits users through the real invitation/challenge/setup chain and creates
  everything else through the public HTTP API of a temporary in-process app,
  so every business rule and trigger applies. It ends by printing two users'
  Home feeds with distance bands, the OPEN requests per neighborhood, each
  account's unread notification count, the credentials and a
  suggested `RETENTION_ACTOR_ID` (Super Admin 1); set it on Render.
- A failed run leaves partial data and the zero-pilot-users guard then refuses
  a rerun: reset the staging database (§2.3) and run again.
- Unset `PILOT_DEMO_SEED` afterwards. Never delete users by hand: the W02
  triggers forbid deleting PILOT rows.

#### Adding the neighborhoods to a database already in use

This does **not** need a reset. After the deploy, from `backend/` on the
operator laptop:

```bash
DATABASE_URL='<Neon direct connection string>' npx ts-node scripts/sync-neighborhoods.ts
```

PowerShell (one line):

```powershell
$env:DATABASE_URL='<Neon direct connection string>'; npx ts-node scripts/sync-neighborhoods.ts; Remove-Item Env:DATABASE_URL
```

It adds the missing reference neighborhoods, enabled, and corrects the name and
center of those already there (including the first demo seed's). It touches no
account, request or exchange, deletes nothing, keeps a neighborhood you
disabled disabled, and prints `NEIGHBORHOODS_SYNCED created=… updated=…
unchanged=…`. Repeating it is safe.

### 2.3 Staging reset and reseed (Neon)

Use this only for the QA/defense **staging** database. `prisma migrate reset`
does not work there: the W02 triggers refuse to delete PILOT rows, and the
`w02_history_retention` migration creates the cluster-level role
`w02_retention_executor`, which survives a schema or database drop. On Neon
the database owner (`neondb_owner`) is not a superuser and, by the
migration's design, keeps no membership or ADMIN option on that role. A second
`migrate deploy` into a fresh database on the same branch therefore fails
with `permission denied to grant role "w02_retention_executor"`, and the owner
cannot `DROP ROLE` it from SQL either (both reproduced on PostgreSQL 16 with a
non-superuser CREATEROLE owner). The role has to be removed through Neon's
control plane together with the database.

Prerequisites: `neonctl` (`npm i -g neonctl`, then `neonctl auth`), the project
ID and the staging branch name (Neon console), and the database name and owner
(normally `neondb` / `neondb_owner`).

1. Suspend the Render service (Dashboard → Settings → Suspend) so nothing
   holds connections or writes during the reset.
2. Keep a rollback point (it costs nothing until it diverges):

   ```bash
   neonctl branches create --project-id <project> --parent <staging-branch> --name pre-reseed-$(date +%Y%m%d)
   ```

3. Drop the database, then the retention role (the role owns objects only in
   that database, so delete the database first), then recreate the database:

   ```bash
   neonctl databases delete neondb --project-id <project> --branch <staging-branch>
   neonctl roles list --project-id <project> --branch <staging-branch>          # expect w02_retention_executor listed
   neonctl roles delete w02_retention_executor --project-id <project> --branch <staging-branch>
   neonctl databases create --name neondb --owner-name neondb_owner --project-id <project> --branch <staging-branch>
   ```

   If `roles list` does not show `w02_retention_executor` or the delete is
   refused, do not work around it in SQL. Instead start from a database that
   never ran the migrations: a branch of the staging branch at a time before
   the first migration (`neonctl branches create --project-id <project>
   --parent <staging-branch>@<ISO timestamp> --name qa-empty`, only inside the
   plan's history window) or a new Neon project. Point Render's
   `DATABASE_URL` (pooled) and `DIRECT_DATABASE_URL` (direct) at it, then
   continue with step 4.
4. Apply the migrations through the **direct** endpoint (`backend/`):

   ```bash
   DIRECT_DATABASE_URL='<direct>' DATABASE_URL='<direct>' npx prisma migrate deploy
   DIRECT_DATABASE_URL='<direct>' DATABASE_URL='<direct>' npx prisma migrate status   # 12 applied, none pending
   ```

   PowerShell: `$env:DIRECT_DATABASE_URL='<direct>'; $env:DATABASE_URL='<direct>'; npx prisma migrate deploy; npx prisma migrate status`
5. Run the seed (§2.2, PowerShell one-liner) with the same direct string.
6. On Render, set `RETENTION_ACTOR_ID` to the new Super Admin 1 ID printed by
   the seed (the old IDs no longer exist), keep `PILOT_DEMO_SEED=disabled`,
   then resume the service. The connection strings do not change when the
   database is recreated on the same branch.
7. Smoke: log in as أبو خالد and as رنا; each Home feed shows 10 OPEN
   requests (none of their own) with all three distance bands between them;
   each sees their own two requests under "my requests"; the QA accounts have
   no exchanges and no notifications.
8. Delete the rollback branch once QA confirms the new data.

---

## 3. Admission, invitation, and recovery rehearsal

Rehearse on isolated staging with synthetic identities. Never use real residents'
data.

| Step | Procedure |
| --- | --- |
| Invitation | A Super Admin creates a single-use invitation bound to a phone and a neighborhood, valid for seven days. Deliver the secret through the supervised channel, never through chat or email logs. |
| Activation | The claimant opens the invitation, completes the supervisor-mediated phone challenge, and chooses their own password. Replays and expired or consumed secrets must fail. |
| Normal recovery | A supervisor-mediated single-use challenge to the registered phone; the claimant chooses a new password. No universal reset. |
| Lost phone | In-person verification **plus** independent attestation from a pre-existing verified neighborhood relationship **plus** Super Admin approval. Public profile facts alone are not enough. |
| Phone change | Proof of ownership of the new number plus confirmation from the existing number, or the lost-phone procedure. Revoke the affected sessions. |
| Committee conflict | Reassign the case to an assigned, conflict-free committee member. The participant's own moderator and privileged peers are refused. |
| Appeal | Each party may submit once within seven days of notice. An uninvolved Super Admin reviews one consolidated round. If no independent reviewer exists, hold adjudication. |
| Blocked user with an outstanding return | Blocking sets `accountStatus = BLOCKED`, revokes sessions, and denies normal access immediately. It does not erase the obligation or the evidence. Coordinate the return through supervised moderation and record the verified statement. |

Record the exact invitation, challenge and recovery identifiers (hashed where the
API returns only hashes), timestamps, operator names and outcomes. A rehearsal
that cannot complete a step is **BLOCKED**, not passed.

---

## 4. Backup and restore verification

Configured persistence is not proof that you can recover. Perform this
rehearsal before the QA/defense release and after any storage change. W14 performs it on
Neon point-in-time restore plus R2.

### 4.1 Capture

1. Quiesce: suspend the Render service (or confirm no QA traffic) so that no new
   uploads or mutations occur.
2. Note the current timestamp/LSN (the restore point). Optionally also take a
   logical backup through the direct connection:

   ```bash
   pg_dump --format=custom --no-owner --file=haretna-$(date -u +%Y%m%dT%H%M%SZ).dump "$DIRECT_DATABASE_URL"
   ```

   Neon's point-in-time history window depends on the plan and is short on the
   free tier. Check it in the Neon console before relying on it.
3. Export the independent purge ledger **before** any restore:

   ```sql
   COPY (
     SELECT id, provider, bucket, key, checksum, deleted_at, deletion_receipt_hash
     FROM stored_objects
     WHERE deleted_at IS NOT NULL
   ) TO STDOUT WITH (FORMAT csv, HEADER true);
   ```

   Store this export with restricted access, separately from the database.
   R2 deletions are permanent. Restoring an older database without the purge
   ledger would resurrect rows for blobs that were legitimately purged after
   the restore point, or it would make purged data look recoverable.
4. Inspect pending deletion work:

   ```sql
   SELECT status, count(*) FROM purge_tasks GROUP BY status;
   SELECT id, provider, bucket, key, purpose
   FROM stored_objects
   WHERE deleted_at IS NULL AND purge_after IS NOT NULL AND purge_after <= now();
   ```

   Drain `PENDING`/`RETRY` tasks, or record why each one is held, before continuing.

### 4.2 Restore rehearsal (Neon throwaway branch)

1. In Neon, create a **new branch** from the restore point (point-in-time
   restore). Never restore over the live branch during a rehearsal.
2. Point a local API (or a second, temporary Render service) at the branch's
   pooled URL for runtime and its direct URL for migrations. Confirm that
   `prisma migrate status` shows 10 applied.
3. **Purge-ledger enforcement is mandatory before any traffic reopens.** Replay
   the exported ledger. For every row, issue `DeleteObject` for each variant of
   its bucket/key and confirm `HeadObject` returns 404. Then confirm that the
   restored rows keep `key = NULL` and a `deletion_receipt_hash`:

   ```sql
   SELECT count(*) FROM stored_objects
   WHERE deleted_at IS NOT NULL AND key IS NOT NULL;   -- must be 0

   SELECT count(*) FROM stored_objects
   WHERE deleted_at IS NOT NULL AND deletion_receipt_hash IS NULL; -- must be 0
   ```

4. Re-run the retention/purge job for any task that is still eligible. Failures
   stay `PENDING`/`RETRY` with a warning log. They never become a receipt.
5. Verify that an upload from before the restore point can be retrieved through
   `GET /api/media/:id`, and that a purged object **cannot** be retrieved.
6. Record the drill (revision, Neon branch ID, restore timestamp, ledger row
   count, checksums, operators, results), then delete the throwaway branch.

### 4.3 Retention and PII redaction

- The daily retention job deletes private attachments 30 days after final case closure, unless an
  active case, appeal or legal hold applies. A purge counts as done only after `DeleteObject`
  succeeds **and** `HeadObject` returns 404 for every variant (ADR-0003). Until
  then it stays `PENDING`. Failure is never reported as success.
- Closed history, outcomes and access audit are kept 180 days from final closure
  with PII redacted, then purged or anonymized unless a hold applies.
- Backups (Neon history, any `pg_dump`) must be bounded and access-controlled.
  Do not keep indefinite accessible copies.
- Logs (Render) must have bounded retention and contain no passwords, tokens,
  authorization headers, private evidence bodies, phone numbers or exact
  meeting points. Actor and subject references are hashed.
- A restore never reopens access until §4.2 step 3 passes. A later hold cannot
  restore legitimately purged data.

---

## 5. Incident response

1. Contain: block compromised accounts (tokens are denied immediately), revoke
   all of the user's sessions, and rotate `JWT_SECRET` only with the planned
   session-invalidation notice. Rotate the R2 token if storage credentials may
   be exposed. Single-session revoke is deferred (§9); use revoke-all.
2. Preserve: keep evidence, obligations and audit records. Do not delete
   disputed files or force completion.
3. Assess: determine whether private evidence, credentials or location data
   were exposed, and record the purpose-scoped access audit.
4. Notify: follow the operator's approved notice procedure. Named incident
   contacts are a deferred gate (§9).
5. Recover: fix forward or roll back under §6, with admission kept closed.
6. Record: timeline, affected identifiers (hashed), actions and residual risk.

---

## 6. Fix-forward and rollback

- **Prefer fix-forward.** A rollback must not reintroduce a privacy or auth bypass,
  misread `CANCELLED` initiatives, or discard real user work.
- Do not re-enable an old backend or client that lacks session revocation, consent checks,
  private evidence authorization, the W14 removal of legacy no-header login, or
  truthful initiative states.
- Render: redeploy the previous known-good commit. The W14 migration
  (`w14_s3_provider`) is additive, and `terms_optional_conditions` only relaxes a
  CHECK, so the previous code tolerates both (it simply never writes empty terms text).
- A rollback keeps **pilot admission closed**, preserves the evidence and obligations
  created, keeps session revocations effective, and runs the §4.2 purge
  enforcement before any access reopens.
- A database rollback is a Neon branch restore plus reviewed forward repair.
  Never run a blanket destructive reset or the demo seed on a database that has users.
- Record the rollback decision, revision, operator and re-verification results.

---

## 7. Verification commands

### 7.1 Candidate revision (automated)

Run these from the candidate worktree. Record the revision, command, counts and
artifacts. Never paste tokens or `.env` values into evidence.

```powershell
# backend
npm.cmd run build
node node_modules/typescript/bin/tsc --noEmit -p test/tsconfig.json
npx prisma validate
npm.cmd run test:owned-guards
npm.cmd test -- --testPathIgnorePatterns "test/e2e" --runInBand
node test/run-owned.cjs e2e
# R2/S3 adapter contract (CI runs it against the adobe/s3mock emulator; MinIO
# images are no longer publicly pullable). Fails if S3_* are not set.
npm.cmd run test:s3-contract

# web (from frontend, then backend)
npm.cmd run lint
npm.cmd run build
node test/run-owned.cjs browser --web-worktree <absolute-path-to-candidate-worktree>

# mobile
flutter pub get
flutter analyze
flutter test

# release configuration and hygiene (repo root)
node scripts/release/verify-release-config.mjs
git diff --check
docker ps -a --filter "name=haretna-w00-"
```

The required CI (`.github/workflows/ci.yml`) runs the same gates with pinned Node
24 and Flutter 3.47.5, bounded job timeouts, read-only token permissions, and
non-secret failure artifacts only. The hosted run on the release revision is
itself a gate.

### 7.2 Live smoke (hosted service)

| Check | Pass condition |
| --- | --- |
| HTTPS | the Render origin serves `/` and `/api/health` over valid TLS; HTTP redirects to HTTPS |
| Client IP (`trust proxy = 1`) | from two different networks, trip the login throttle on one (repeated wrong passwords): the other network must still log in. If both are locked together, Render added a hop; stop and fix `trust proxy` before QA |
| Same-origin cookie GETs | after web login, the app loads the feed and swaps (browsers send no `Origin` on same-origin GETs; the CSRF guard accepts that only without a cross-site `Sec-Fetch-Site`) |
| Cookies | web login sets access and refresh cookies `HttpOnly; Secure; SameSite=Strict`; refresh is scoped to `Path=/api/auth` |
| CSRF | a cookie-authenticated unsafe request without or with a mismatched `X-CSRF-Token`, or with a foreign `Origin`, is refused with 403 |
| CSP | `/api/*` responses carry `default-src 'none'`; static pages carry the page CSP; unknown `/api/*` returns JSON 404, not the SPA |
| R2 private read | a direct bucket URL is refused; `GET /api/media/:id` returns the file only to an authorized user; evidence is sent `Cache-Control: no-store` |
| R2 purge | a forced purge produces a receipt only after `HeadObject` returns 404 for every variant |
| R2 fail closed | with R2 unreachable or credentials invalid, uploads fail visibly; nothing is written locally |
| Cold start | after the instance sleeps, the first request succeeds within about 60 s; scheduled jobs log a boot run |
| Legacy auth removed | login or refresh without `X-Client-Class`, and a JWT without `sid`, are rejected |

---

## 8. Release evidence format

For every gate, record: revision, command and working directory, toolchain and config (redacted),
date, exit code or result, test names and counts, artifact path, worker or reviewer
identity (or `unknown`), verdict, and remediation. Mark a missing SDK, device,
staff member, provider, domain or secret as **BLOCKED**, never PASS.

---

## 9. Release gates

The authoritative checklist is [`REVIEW_CHECKLIST.md`](../REVIEW_CHECKLIST.md).
The W12 baseline evidence is in [`verification/W12_EXECUTION.md`](verification/W12_EXECUTION.md).

### 9.1 Required for the W14 QA/defense release

- Every automated gate (§7.1) green on the release revision, including a
  **hosted** Pilot CI run.
- Neon throwaway-branch migration of all twelve migrations, plus the E2E proof (§1.3).
- Neon restore rehearsal with the purge ledger check (§4.2).
- Live Render smoke: HTTPS, cookie flags, CSRF, R2 private read and purge, cold
  start (§7.2).
- A real Android phone running the CI-built APK through the two-account flow
  against the Render service: login, request, apply, terms, accept, handover,
  completion (loans: return), rating, consent disclosure, dispute, logout.

### 9.2 Explicitly deferred (not required for QA/defense; required before real admission)

These are documented decisions, not bugs:

- Human committee and Super Admin **staffing**, a conflict-free roster, the
  supervised delivery channel, and in-person lost-phone attestation.
- Named **incident-response contacts** and the resident notice procedure.
- **Independent external** code and security review, and written release authorization
  for real residents.
- **Single-session revoke** (revoke-all exists).
- A provenance-correct **first Super Admin bootstrap** for a fresh real-pilot
  database (§2.1 known issue).
- Admission wall hardening: today the session wall refuses `admission` null or
  `REVOKED`; requiring exactly `ADMITTED` (and the same in initiative Super
  Admin checks) needs the test authorizer fixtures moved to the provenance chain.
  Production rows are created and admitted in one transaction, and the demo seed
  admits every account, so no UNADMITTED account exists unless a seed run
  crashes (then reset the staging database, §2.3).
- Rotation of the TestSprite API key that was committed before W14 (removed
  from the scripts in W14; still present in git history).
- Streaming storage interface, the legacy `userType`/`status` column drop, in-app chat,
  live GPS, and initiatives/admin on mobile.

---

## 10. Pilot admission decision

**Real resident pilot admission remains CLOSED.** The W14 release is for QA
and the graduation defense only, with demo data from §2.2. Opening admission requires:
every gate in §9.1 evidenced on the release revision, every deferred
item in §9.2 signed off, and explicit written release authorization from the operator
after reviewing the evidence record. A green build, a static configuration
review or a model verdict alone does not open admission.
