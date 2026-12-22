# Haretna Pilot Release Checklist

**Status:** this is the W14 **QA / defense release**. Real resident pilot
admission is **CLOSED**. To check a box, attach an execution record: command,
workdir, toolchain/config (redacted), date, exit code or result, test counts,
artifact path, worker or reviewer identity, verdict and remediation. Static review,
a model verdict, or a successful build alone is not sign-off.

Authoritative scope: [`docs/PILOT_SPEC.md`](docs/PILOT_SPEC.md),
[`docs/PILOT_DECISIONS.md`](docs/PILOT_DECISIONS.md) (A1-A40),
[`docs/PILOT_IMPLEMENTATION_PLAN.md`](docs/PILOT_IMPLEMENTATION_PLAN.md),
[`docs/adr/`](docs/adr/). Operating procedures:
[`docs/PILOT_RUNBOOK.md`](docs/PILOT_RUNBOOK.md).

**How to read the checkmarks.** `[x]` means evidence exists in
`docs/verification/` for the cited baseline revision:
**W12** = [W12_EXECUTION.md](docs/verification/W12_EXECUTION.md) (candidate
`76f2d69`), **W13** = [SECURITY_AUDIT_REPORT.md](docs/verification/SECURITY_AUDIT_REPORT.md)
(commit `d8cf249`). Baseline evidence does **not** carry over automatically. Every
Gate A item must be re-run on the W14 release revision and recorded before
Gate D can be signed.

## A. Automated candidate gates

### A1. Backend and database

- [ ] `npm ci` from locked dependencies (enforced in CI; no local record).
- [x] `npm run build` exits 0. (W12, W13)
- [x] `npx tsc --noEmit -p test/tsconfig.json` exits 0. (W12, W13)
- [x] `npx prisma validate` passes. (W12)
- [x] `npm run test:owned-guards` passes every guard test. (W12 83/83, W13 87/87)
- [x] Unit tests pass with none skipped. (W12, W13 14/14)
- [x] `node test/run-owned.cjs e2e` passes the full owned PostgreSQL suite
      (auth/session rotation, privacy projections, exchange concurrency and
      lifecycle, consent, disputes/appeals, evidence authorization, initiatives,
      notifications, ratings, request browse, web contracts). (W12 234/234,
      W13 247/247 incl. 13 OWASP red-team tests)
- [x] Storage durability: authorized read, private denial, traversal/type
      rejection, restart/replacement persistence. (W12, local adapter)
- [x] Retention: 30-day attachment purge, 180-day redacted history, hold races,
      retry visibility, purge receipt, purge-ledger behavior. (W12, accelerated clock)
- [ ] No test was weakened, deleted or silently skipped to obtain a pass
      (reviewer attestation on the W14 diff).
- [ ] W14: API-created request completes the full exchange over HTTP only
      (request, apply, terms, accept, handover x2, fulfillment x2, rate).
- [ ] W14: legacy no-header login and session-less (`sid`-less) JWTs rejected;
      authorization reads only `role`/`accountStatus`/`admission` (ADR-0001).
- [ ] W14: R2 adapter contract tests against MinIO in CI (upload, read,
      delete, 404, fail closed) (ADR-0003).
- [ ] W14: scheduler jobs (outbox 30 s, reminders hourly, retention daily) run on
      boot and on a timer; `GET /api/health` responds without DB/storage calls.

### A2. Web

- [x] `npm run lint` (TypeScript `--noEmit`) exits 0. (W12, W13)
- [x] `npm run build` exits 0. (W12, W13)
- [x] Chromium installed from the pinned Playwright project. (W12 browser run)
- [x] `node test/run-owned.cjs browser --web-worktree <candidate>` passes the
      real-backend browser harness, including cookie/CSRF/origin behavior. (W12 5/5, W13 5/5)
- [x] The browser run reports `containerRemoved=true` and leaves no owned container. (W12)
- [ ] W14: authenticated Playwright flow (login, create request, exchange,
      complete) with no silent skips.

### A3. Mobile

- [x] `flutter pub get` exits 0 on the pinned SDK. (W12)
- [x] `flutter analyze` reports no issues. (W12, W13)
- [x] `flutter test` passes all widget/unit tests. (W12 33/33, W13 33/33)
- [ ] `flutter build apk` succeeds in hosted CI and the signed release APK is
      uploaded as an artifact (W12 recorded it as BLOCKED, not run).
- [ ] Release builds refuse a non-https `API_URL`.

### A4. Release configuration and CI

- [x] `node scripts/release/verify-release-config.mjs` passes. (W12 77 checks, W13 117 checks)
- [x] Required CI (`.github/workflows/ci.yml`) declares bounded timeouts, pinned
      Node/Flutter, read-only permissions, and no secret/token printing. (W12, static)
- [x] CI uploads only non-secret failure/lifecycle artifacts. (W12, static)
- [x] No production demo seed in build/start/CI deploy paths. (W12: production seed refused)
- [x] No embedded database/JWT/provider credential in tracked deployment
      configuration. (W12 guard, W13 static scan)
- [x] W13 HTTP hardening: Helmet CSP, body limits, `trust proxy = 1`,
      fail-closed production throttling. (W13)
- [ ] **Hosted GitHub Actions run** of the Pilot CI on the release revision
      (W12 records only static validation; no hosted run claimed).
- [ ] W14 descriptors: single Render service (no Render Postgres, no disk),
      `DATABASE_URL` pooled + `DIRECT_DATABASE_URL` for migrations, R2 env
      contract, guard updated to the new topology.
- [ ] Migration set is exactly the nine W02 migrations plus the additive
      `w14_s3_provider` and the CHECK-relaxing `terms_optional_conditions` and
      `anonymous_free_text`.
- [ ] No leftover `haretna-w00-*` containers after the release run.

## B. Operator gates required for the QA/defense release

- [ ] Neon throwaway branch: all 12 migrations applied plus the full E2E proof
      (`w02_retention_executor` role, SECURITY DEFINER, GRANTs, triggers).
- [ ] Neon point-in-time restore rehearsal on a throwaway branch with the
      purge-ledger check (runbook §4.2).
- [ ] Live Render smoke: HTTPS/TLS, exact `CORS_ORIGINS`, `HttpOnly; Secure;
      SameSite=Strict` cookies, CSRF refusal, page vs `/api` CSP, R2 private
      read through the API, R2 purge receipt only after `HeadObject` 404, fail
      closed, cold start (runbook §7.2).
- [ ] Keep-alive monitor configured against `GET /api/health`.
- [ ] Real Android phone, two accounts, running the CI-built APK against Render (login,
      request/apply/terms/accept, handover, fulfillment, rating, consent,
      dispute, logout).
- [ ] Demo seed run from the operator laptop under its guards; credentials
      delivered to QA out of band only.

## C. Deferred: required before real resident admission, not for QA/defense

- [ ] **BLOCKED (deferred):** human committee and Super Admin staffing,
      conflict-free assignment, supervised delivery channel, in-person
      lost-phone verification and independent attestation.
- [ ] **BLOCKED (deferred):** incident-response contacts, resident notice
      procedure, rollback authorization owner.
- [ ] **BLOCKED (deferred):** **independent external code/security review**
      of the release revision.
- [ ] **BLOCKED (deferred):** single-session revoke; bounded production log
      retention with verified PII redaction.

## D. Release decision

- [ ] Every Gate A item has an execution record on the W14 release revision.
- [ ] Every Gate B item is signed by the named operator with date and evidence.
- [ ] Independent review of the W14 diff completed; no critical/major finding
      or unresolved security failure remains.
- [ ] Rollback/fix-forward plan reviewed; admission stays closed during rollback.
- [ ] Explicit written authorization for the QA/defense release received.

**Real resident pilot admission remains CLOSED until Gate C is also signed off
and separate written authorization is given.**
