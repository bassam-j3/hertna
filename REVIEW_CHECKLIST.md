# Haretna Pilot Release Checklist

**Status:** pilot admission is **CLOSED**. Every box starts unchecked.
Checking a box requires an attached execution record for the exact release
revision: command, workdir, toolchain/config (redacted), date, exit/result,
test counts, artifact path, worker/reviewer identity, verdict, and remediation.
Static review, a model verdict, or a successful build alone is not sign-off.

Authoritative scope: `docs/PILOT_SPEC.md`, `docs/PILOT_DECISIONS.md` (A1-A40),
`docs/PILOT_IMPLEMENTATION_PLAN.md` (W00-W12), `docs/PILOT_FIX_PLAN.md`.
Operating procedures: `docs/PILOT_RUNBOOK.md`.

## A. Automated candidate gates

### A1. Backend and database

- [ ] `npm ci` from locked dependencies.
- [ ] `npm run build` exits 0.
- [ ] `npx tsc --noEmit -p test/tsconfig.json` exits 0.
- [ ] `npm run test:owned-guards` passes every guard test.
- [ ] Unit tests pass with no skipped test counted as passed.
- [ ] `node test/run-owned.cjs e2e` passes the full owned PostgreSQL suite
      (auth/session rotation, privacy projections, exchange concurrency and
      lifecycle, consent, disputes/appeals, evidence authorization, initiatives,
      notifications, ratings, request browse, web contracts).
- [ ] Storage durability: primary/fallback write, authorized read, private
      denial, traversal/type rejection, restart/replacement persistence.
- [ ] Retention: 30-day attachment purge, 180-day redacted history, hold races,
      retry visibility, purge receipt, restore purge-ledger behavior.
- [ ] No test was weakened, deleted, or silently skipped to obtain a pass.

### A2. Web

- [ ] `npm run lint` (TypeScript `--noEmit`) exits 0.
- [ ] `npm run build` exits 0.
- [ ] Chromium installed from the pinned Playwright project.
- [ ] `node test/run-owned.cjs browser --web-worktree <candidate>` passes the
      real-backend browser harness, including cookie/CSRF/origin behavior.
- [ ] Browser run reports `containerRemoved=true` and leaves no owned container.

### A3. Mobile

- [ ] `flutter pub get` exits 0 on the pinned SDK.
- [ ] `flutter analyze` reports no issues.
- [ ] `flutter test` passes all widget/unit tests.
- [ ] `flutter build apk --debug` succeeds in required CI.
- [ ] Real-backend two-account device flow is evidenced separately (Gate B).

### A4. Release configuration and CI

- [ ] `node scripts/release/verify-release-config.mjs` passes.
- [ ] Required CI (`.github/workflows/ci.yml`) has bounded timeouts, pinned
      Node/Flutter, read-only permissions, and no secret/token printing.
- [ ] CI uploads non-secret failure/lifecycle artifacts only.
- [ ] No production demo seed in build/start/CI deploy paths.
- [ ] No embedded database/JWT/provider credential in tracked configuration.
- [ ] Durable upload volume/disk declared; private evidence root is separate and
      never statically served.
- [ ] `git diff --name-only -- backend/prisma` is empty for the candidate.
- [ ] No leftover `haretna-w00-*` containers; shared `haretna-db-1` and
      `haretna-frontend-1` untouched.

## B. Operator / environment provisioning (must remain unchecked until signed)

- [ ] **BLOCKED — OPERATOR PROVISIONING REQUIRED:** live staging HTTPS domain,
      valid TLS, exact `CORS_ORIGINS`, Secure/HttpOnly/SameSite cookies proven
      in a real browser.
- [ ] **BLOCKED — OPERATOR PROVISIONING REQUIRED:** live Supabase private
      bucket, least-privilege service credentials, private read, provider
      deletion limits, and purge proof.
- [ ] **BLOCKED — OPERATOR PROVISIONING REQUIRED:** human committee and Super
      Admin staffing, conflict-free assignment, supervised delivery channel,
      in-person lost-phone verification and independent attestation.
- [ ] **BLOCKED — OPERATOR PROVISIONING REQUIRED:** physical ARM Android device
      two-account real-backend flow (login, request/match, consents, handover,
      return, rating, dispute/appeal, logout, blocked user).
- [ ] **BLOCKED — OPERATOR PROVISIONING REQUIRED:** live backup retention,
      restore drill on isolated target, mandatory purge-ledger replay before
      traffic reopens, and bounded log retention with PII redaction.
- [ ] **BLOCKED — OPERATOR PROVISIONING REQUIRED:** incident-response contacts,
      resident notice procedure, and rollback authorization owner.

## C. Release decision

- [ ] Every Gate A item has an attached execution record on the exact revision.
- [ ] Every Gate B item is signed by the named operator with date and evidence.
- [ ] No critical/major review finding or unresolved security failure remains.
- [ ] Rollback/fix-forward plan reviewed; admission stays closed during rollback.
- [ ] Explicit written release authorization received.

**Until all three sections are complete, pilot admission remains CLOSED.**
