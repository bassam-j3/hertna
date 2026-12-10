# Haretna Pilot Operations Runbook (W12)

**Status:** pilot admission remains **CLOSED**. This runbook describes required
operator procedures; it is not evidence that any external gate has passed.
Automated evidence is recorded in `docs/verification/`. Live domain/TLS,
private-bucket credentials, backup retention, device testing, and human
staffing are operator-provisioned gates, never inferred from configuration.

**Authority:** A1, A13, A29, A34-A37 (see `docs/PILOT_DECISIONS.md`) and
`docs/PILOT_SPEC.md` §8 and §11. Deployment, secret ownership, and staffing are
operator decisions; this repository only encodes the safe defaults.

---

## 1. Environment contract

The API refuses to boot in production without explicit configuration.

| Variable | Required in production | Rule |
| --- | --- | --- |
| `NODE_ENV` | yes | exactly `production` |
| `DATABASE_URL` | yes | least-privilege role. Compose runs `migrate deploy` with this same URL, so the role must be allowed to alter the pilot schema; where the platform supports separate roles, keep migration ownership out of long-lived runtime traffic |
| `JWT_SECRET` | yes | generated (e.g. `openssl rand -hex 64`); never the sample or a previous environment's value |
| `CORS_ORIGINS` | yes | exact HTTPS origin(s), comma separated; no `*`, no localhost |
| `COOKIE_SECURE` | yes | exactly `true`; the API refuses to boot otherwise |
| `STORAGE_PUBLIC_ROOT` | yes | persistent volume, public media only |
| `STORAGE_PRIVATE_ROOT` | yes | persistent volume, outside every static/web root |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | optional | least-privilege storage credentials; never a public bucket for evidence |
| `PILOT_DEMO_SEED` | yes | `disabled`; the demo seed additionally refuses `NODE_ENV=production` |

Templates: `.env.example`, `backend/.env.example`, `frontend/.env.example`.
Copy them, replace every `CHANGE_ME`, and never commit the filled file.
`node scripts/release/verify-release-config.mjs` is the static gate; it fails on
embedded secrets, demo seeding, missing persistence, or an incomplete CI
contract.

### Deployment topology

- **Render:** `render.yaml` declares a persistent disk mounted at
  `/var/lib/haretna/uploads`, generates `JWT_SECRET`, keeps `autoDeploy: false`,
  and never seeds. Rollout requires explicit authorization. The disk is
  single-instance, not replicated, and is **not** a platform backup: snapshot it
  on the operator schedule, and expect no horizontal scaling or zero-downtime
  deploy while it is attached.
- **Single host:** `docker-compose.yml` requires every credential from the
  environment, mounts `backend_uploads` at `/var/lib/haretna/uploads`, and
  starts with `prisma migrate deploy` only. The database port is not published;
  the API is published on `127.0.0.1:3000` for local diagnostics only.
- **Web edge:** `frontend/nginx.conf` proxies `/api` same-origin and returns
  404 for every `/uploads/` path. Private evidence is readable only through the
  authorized case-evidence endpoint with audited, `no-store` responses.
- After recreating the backend container, restart the web edge so nginx
  re-resolves the backend service address.

### Startup order

1. Provision database, volume, secrets, and exact HTTPS origin.
2. Run `npx prisma migrate deploy` (reviewed migrations only).
3. Start the API; confirm `/api/storage/health` reports `"status":"ok"`.
4. Start the web edge; confirm HTTPS, Secure HttpOnly cookies, and CSRF on an
   unsafe web command.
5. Keep admission closed until every gate in §10 is signed off.

---

## 2. Controlled Super Admin bootstrap

No password exists in the repository, CI, or deployment descriptors.

1. Generate a one-time password (minimum 12 characters; preferably 24+) and
   write it to a root-readable file, e.g.
   `/run/secrets/pilot_super_admin_password` with mode `0400`.
2. From `backend/`, with the production `DATABASE_URL` available:

   ```bash
   PILOT_BOOTSTRAP_CONFIRM=YES \
   PILOT_BOOTSTRAP_ALLOW_PRODUCTION=YES \
   PILOT_SUPER_ADMIN_PHONE=+963XXXXXXXXX \
   PILOT_SUPER_ADMIN_PASSWORD_FILE=/run/secrets/pilot_super_admin_password \
   npx ts-node scripts/pilot-bootstrap-super-admin.ts
   ```

   The script refuses a TTY password prompt, argv passwords, an existing
   non-super-admin account, and a second Super Admin without
   `PILOT_BOOTSTRAP_ROTATE=YES`. It prints only a masked phone and writes a
   redacted `ADMINISTRATION` audit event.
3. Delete the password file, record the operator and timestamp in the release
   evidence, and force the first login to change the password through the
   supervised process.
4. Bootstrap is an offline, one-time action. It is not a login bypass and does
   not create invitations or skip phone ownership.

---

## 3. Admission, invitation, and recovery rehearsal

Rehearse on isolated staging with synthetic identities; never use real
residents' data.

| Step | Procedure |
| --- | --- |
| Invitation | Super Admin creates a single-use, phone/neighborhood-bound invitation valid seven days; deliver the secret through the supervised channel, never chat/email logs. |
| Activation | Claimant opens the invitation, completes the supervisor-mediated phone challenge, and chooses their own password. Replays and expired/consumed secrets must fail. |
| Normal recovery | Supervisor-mediated single-use challenge to the registered phone; claimant chooses a new password. No universal reset. |
| Lost phone | In-person verification **plus** independent attestation from a pre-existing verified neighborhood relationship **plus** Super Admin approval. Public profile facts alone are insufficient. |
| Phone change | New-number ownership proof and existing-number confirmation, or the lost-phone procedure; revoke affected sessions. |
| Committee conflict | Reassign the case to an assigned, conflict-free committee member; the participant's own moderator and privileged peers are refused. |
| Appeal | Each party may submit once within seven days of notice; an uninvolved Super Admin reviews one consolidated round. If no independent reviewer exists, hold adjudication. |
| Blocked user with an outstanding return | Blocking denies normal access immediately but does not erase the obligation or evidence. Coordinate the return through supervised moderation and record the verified statement. |

Record the exact invitation/challenge/recovery identifiers (hashed where the
API returns only hashes), timestamps, operator names, and outcomes. A rehearsal
that cannot complete a step is **BLOCKED**, not passed.

---

## 4. Backup and restore verification

Configured persistence is not recovery proof. Perform this on an isolated
target before admission and after any storage provider change.

### 4.1 Capture

1. Enter maintenance: stop the web edge so no new uploads or mutations occur.
2. Capture a custom-format database backup:

   ```bash
   pg_dump --format=custom --no-owner --file=/backups/haretna-$(date -u +%Y%m%dT%H%M%SZ).dump "$DATABASE_URL"
   ```

3. Snapshot the media volume (`/var/lib/haretna/uploads`) with the database
   backup so both represent the same instant.
4. Export the independent purge ledger **before** the backup:

   ```sql
   COPY (
     SELECT id, provider, bucket, key, checksum, deleted_at, deletion_receipt_hash
     FROM stored_objects
     WHERE deleted_at IS NOT NULL
   ) TO STDOUT WITH (FORMAT csv, HEADER true);
   ```

   Store this export with restricted access, separately from the database
   backup. Without it, restoring an older database can resurrect blobs that
   were legitimately purged after that backup.
5. Inspect pending deletion work:

   ```sql
   SELECT status, count(*) FROM purge_tasks GROUP BY status;
   SELECT id, provider, bucket, key, purpose
   FROM stored_objects
   WHERE deleted_at IS NULL AND purge_after IS NOT NULL AND purge_after <= now();
   ```

   Drain `PENDING`/`RETRY` tasks or record why each is held before continuing.

### 4.2 Restore

1. Restore into a new empty database with the same role/ownership model:

   ```bash
   pg_restore --clean --if-exists --no-owner --dbname="$RESTORE_DATABASE_URL" /backups/<backup>.dump
   ```

2. Restore the media snapshot to an isolated path; do not mount it over the
   live volume.
3. **Purge-ledger enforcement is mandatory before any traffic reopens.** Replay
   the exported ledger: for every row, delete the blob for its
   provider/bucket/key if it exists, then confirm the restored row keeps
   `key = NULL` and a `deletion_receipt_hash`:

   ```sql
   SELECT count(*) FROM stored_objects
   WHERE deleted_at IS NOT NULL AND key IS NOT NULL;   -- must be 0

   SELECT count(*) FROM stored_objects
   WHERE deleted_at IS NOT NULL AND deletion_receipt_hash IS NULL; -- must be 0
   ```

4. Re-run the application purge worker for any task still eligible; failures
   remain `RETRY` and alarmed.
5. Verify a returned upload from before the backup is retrievable through
   `/api/media/:id`, and that a purged object is **not** retrievable.
6. Only then restart the API and web edge, reset the maintenance window, and
   record the restore drill (revision, backup IDs, checksums, operators,
   results).

### 4.3 Retention and PII redaction

- Private attachments: 30 days after final case closure, absent an active
  case/appeal/legal hold. Deletion is retryable and observable; failure is
  never reported as success.
- Closed history/outcome/access audit: 180 days from final closure, PII-redacted,
  then purged/anonymized absent a hold.
- Backups: bounded, access-controlled, encrypted at rest where the provider
  supports it. Define daily/weekly/offsite counts and deletion limits with the
  provider; do not keep indefinite accessible copies.
- Logs: bounded retention (recommended ≤14 days for application logs), no
  passwords, tokens, authorization headers, private evidence bodies, phone
  numbers, or exact meeting points. Actor/subject references are hashed.
- A restore never reopens access until §4.2 step 3 passes. A later hold cannot
  restore legitimately purged data.

---

## 5. Incident response

1. Contain: block compromised accounts (immediate token denial), revoke the
   affected session family/all sessions, and rotate `JWT_SECRET` only with the
   planned session-invalidation notice.
2. Preserve: keep evidence, obligations, and audit records; do not delete
   disputed files or force completion.
3. Assess: determine whether private evidence, credentials, or location data
   were exposed; record the purpose-scoped access audit.
4. Notify: follow the operator's approved resident/committee notice procedure.
5. Recover: fix-forward or roll back under §6, with admission kept closed.
6. Record: timeline, affected identifiers (hashed), actions, and residual risk.

---

## 6. Fix-forward and rollback

- **Prefer fix-forward.** A rollback must not reintroduce a privacy/auth bypass,
  misread `CANCELLED` initiatives, or discard real user work.
- An old backend/client that lacks session revocation, consent checks, private
  evidence authorization, or truthful initiative states must not be reenabled.
- Rollback keeps **pilot admission closed**, preserves created evidence/
  obligations, keeps session revocations effective, and runs the §4.2 purge
  enforcement before any access reopens.
- Database rollback is restore-to-isolated-target plus reviewed forward repair;
  never run a blanket destructive reset or demo seed on pilot data.
- Record the rollback decision, revision, operator, and re-verification results.

---

## 7. Verification commands (candidate revision)

Run from the candidate worktree; record revision, command, counts, and
artifacts. Never paste tokens or `.env` values into evidence.

```powershell
# backend
npm.cmd run build
node node_modules/typescript/bin/tsc --noEmit -p test/tsconfig.json
npm.cmd run test:owned-guards
npm.cmd test -- --testPathIgnorePatterns "test/e2e" --runInBand
node test/run-owned.cjs e2e

# web (from frontend, then backend)
npm.cmd run lint
npm.cmd run build
node test/run-owned.cjs browser --web-worktree C:\Users\bassam\haretna-w12-release

# mobile
& 'C:\flutter\bin\flutter.bat' pub get
& 'C:\flutter\bin\flutter.bat' analyze
& 'C:\flutter\bin\flutter.bat' test

# release configuration and hygiene
node scripts/release/verify-release-config.mjs
git diff --check
docker ps -a --filter "name=haretna-w00-"
```

Required CI (`.github/workflows/ci.yml`) runs the same gates with pinned Node
24 / Flutter 3.47.5, bounded job timeouts, read-only token permissions, and
non-secret failure artifacts only.

---

## 8. Release evidence format

For every gate record: revision, command/workdir, toolchain/config (redacted),
date, exit/result, test names and counts, artifact path, worker/reviewer
identity or `unknown`, verdict, and remediation. Mark missing
SDK/device/staff/provider/domain/secrets as **BLOCKED**, never PASS.

---

## 9. Pilot admission checklist (summary)

The authoritative checklist is in `docs/verification/W12_EXECUTION.md`.
Automated gates evidenced on the candidate can be checked; the following
remain operator-provisioned and must stay unchecked until signed off:

- Live staging HTTPS domain, TLS certificate, Secure/HttpOnly/SameSite cookies.
- Live Supabase private bucket, least-privilege policy, and provider purge proof.
- Human committee/Super Admin staffing, in-person lost-phone procedure, and
  supervised delivery channel.
- Physical ARM Android device two-account real-backend flow.
- Live backup/log retention, restore drill, and purge-ledger enforcement
  outside CI.

---

## 10. Pilot admission decision

**Pilot admission remains CLOSED until every automated gate is evidenced on the
release revision and every operator provisioning gate is signed off.** A green
build, a static configuration review, or a model verdict alone does not open
admission. Opening admission requires explicit release authorization from the
operator after reviewing the evidence record.
