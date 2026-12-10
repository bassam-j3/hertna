# W12 Release Execution Evidence

- Date: 2026-12-11
- Worktree: `C:\Users\bassam\haretna-w12-release`
- Branch: `pilot/w12-release`
- Base and current HEAD: `2ddd046e712c5f13519d9b4a4bf9dcc48874217d`
- Candidate state: committed as `76f2d6992276770c8e1ac0e76e7ae2734a66fb14`
  and fast-forward merged into `pilot/w02-w03-auth`; not pushed, no PR, not
  deployed
- Implementation model: `opencode/deepseek-v4.1-flash-free` (active free model;
  no subagents, no paid providers)
- Read-only Judge model: `opencode/deepseek-v4.1-flash-free` (same active free
  model; no subagents, no paid providers)
- Pipeline note: the `pipeline` skill's MCP delegation was deliberately not used
  because the operator's Model Policy forbids subagents and the named external
  models. Every edit, rehearsal, and review ran directly on the active free
  model.

## Environment

```text
Windows PowerShell 5.1
Node v24.18.0 / npm 11.16.0
Docker 29.6.1
Flutter 3.47.5 (stable, revision 6a19cca564) / Dart 3.13.4 / DevTools 2.60.0
```

Flutter was invoked as:

```powershell
$env:PATH = "C:\flutter\bin;$env:PATH"
& 'C:\flutter\bin\flutter.bat' <command>
```

## Tracked candidate scope

Deployment, CI, hardening, runbook, and the two narrow production-safety code
guards only. No Prisma schema/migration edit, no test edit, no test deletion,
no W00-W11 behavior change.

```text
M  .env.example
M  .github/workflows/ci.yml
M  REVIEW_CHECKLIST.md
A  backend/.dockerignore
M  backend/.env.example
M  backend/Dockerfile
M  backend/package.json
A  backend/scripts/pilot-bootstrap-super-admin.ts
M  backend/seed.ts
M  backend/src/auth/auth.controller.ts
M  backend/src/main.ts
M  docker-compose.yml
A  docs/PILOT_RUNBOOK.md
A  frontend/.dockerignore
M  frontend/.env.example
M  frontend/Dockerfile
M  frontend/nginx.conf
M  render.yaml
A  scripts/release/verify-release-config.mjs
```

19 staged files (14 modified, 5 added). No untracked file is staged.

`git diff --name-only -- backend/prisma` is empty: all nine migration folders
and `schema.prisma` are untouched.

## Verification executed on the candidate

### Backend

| Gate | Command (cwd `backend`) | Result |
| --- | --- | --- |
| Build | `npm.cmd run build` | exit 0 |
| Test typecheck | `node node_modules/typescript/bin/tsc --noEmit -p test/tsconfig.json` | exit 0 |
| Prisma schema | `npx prisma validate` | schema valid, exit 0 |
| Owned DB guards | `npm.cmd run test:owned-guards` | **83/83 pass**, 0 fail, 0 skipped |
| Unit | `npm.cmd test -- --testPathIgnorePatterns "test/e2e" --runInBand` | **14/14 pass** |
| Full owned PostgreSQL E2E | `node test/run-owned.cjs e2e` | **234/234 pass**, 0 fail, 0 skipped, 0 startup failures; `containerRemoved=true` |

E2E artifact:
`backend/test/.artifacts/w00-e2e-1066c123272ef463b09f151077da4f80/`
(`backend-results.json`, `lifecycle.json`).

All backend rows above were re-run after the read-only review fixes and on the
final frozen candidate. The browser harness and mobile gates were also re-run
after the fixes.

The suite covers W00-W09.5 auth/session rotation and races, privacy
projections, browse/request contracts, exchange concurrency/lifecycle/loan
completion, consent/disclosures, storage durability (restart/replacement),
30/180-day accelerated-clock retention and purge-ledger behavior, supervised
admission/recovery/lost-phone attestation, disputes/appeals/conflict
reassignment, initiatives, notifications/reminders, ratings, evidence
authorization, and web contracts.

### Web

| Gate | Command (cwd) | Result |
| --- | --- | --- |
| Typecheck | `npm.cmd run lint` (`frontend`) | exit 0 |
| Production build | `npm.cmd run build` (`frontend`) | exit 0 |
| Real-backend browser harness | `node test/run-owned.cjs browser --web-worktree C:\Users\bassam\haretna-w12-release` (`backend`) | **5/5**, expected 5, skipped 0, unexpected 0, flaky 0; `containerRemoved=true` |

Browser artifact:
`backend/test/.artifacts/w00-browser-d6137e48094bb6a85b1990f4e59dc911/`
(`browser/playwright/results.json`, HTML report, `lifecycle.json`).
Result detail: expected 5, skipped 0, unexpected 0, flaky 0.

### Mobile

| Gate | Command (cwd `haretna_mobile`) | Result |
| --- | --- | --- |
| Resolve | `flutter pub get` | exit 0 |
| Analyze | `flutter analyze` | exit 0, `No issues found!` |
| Tests | `flutter test` | **33/33 pass** |

### Release configuration and safety guards

| Gate | Command | Result |
| --- | --- | --- |
| Deployment/CI guard | `node scripts/release/verify-release-config.mjs` | **PASS**, 77 checks, 4 CI jobs |
| YAML parse | `js-yaml` load of `ci.yml`, `render.yaml`, `docker-compose.yml` | all parse; 4 CI jobs |
| Compose schema | `docker compose config --quiet` with validation-only env | exit 0 |
| Prisma schema | `npx prisma validate` with validation-only URL | schema valid, exit 0 |
| Production demo seed | `NODE_ENV=production node -r ts-node/register seed.ts` | refused: `DEMO_SEED_REFUSED_IN_PRODUCTION`, exit 1 |
| Bootstrap confirmation | bootstrap without `PILOT_BOOTSTRAP_CONFIRM` | refused: `PILOT_BOOTSTRAP_CONFIRM_REQUIRED`, exit 1 |
| Bootstrap production flag | `NODE_ENV=production` without allow flag | refused: `PILOT_BOOTSTRAP_PRODUCTION_FLAG_REQUIRED`, exit 1 |
| Bootstrap phone validation | allow flag + missing phone | refused: `PILOT_SUPER_ADMIN_PHONE_INVALID`, exit 1 |

### Hygiene

| Gate | Result |
| --- | --- |
| `git diff --check` | exit 0 |
| `git diff --name-only -- backend/prisma` | empty (0 files) |
| `docker ps -a --filter "name=haretna-w00-"` | 0 containers |
| `haretna-db-1` / `haretna-frontend-1` | still running; untouched |

## Pilot Admission Release Checklist

### [x] EVIDENCED ON CANDIDATE REVISION

Every item below was executed on `2ddd046e712c5f13519d9b4a4bf9dcc48874217d`
with the staged candidate diff applied.

- [x] Backend build (`npm run build`, exit 0).
- [x] Test-project typecheck (`tsc --noEmit -p test/tsconfig.json`, exit 0).
- [x] Owned database guards (`83/83`).
- [x] Backend unit tests (`14/14`).
- [x] Full owned PostgreSQL E2E (`234/234`, no skips, startup failures 0).
- [x] Storage durability, restart/replacement persistence, private read denial.
- [x] 30/180-day accelerated retention/purge and purge-ledger behavior.
- [x] Supervised admission/recovery/lost-phone, disputes/appeals/conflict
      reassignment, and blocked outstanding-return coverage in E2E.
- [x] Web typecheck (`npm run lint`, exit 0).
- [x] Web production build (`npm run build`, exit 0).
- [x] Real-backend browser harness (`5/5`; cookie/CSRF/origin behavior).
- [x] Flutter `pub get`, `analyze` (no issues), `test` (`33/33`).
- [x] Required CI workflow authored with bounded timeouts, pinned Node 24 /
      Flutter 3.47.5, read-only permissions, no token printing, and
      non-secret failure artifacts.
- [x] Release-config guard PASS (77 checks) including no production demo seed,
      no embedded JWT/DB/provider credential, durable upload volume, separate
      private evidence root, loopback-only API publication, Prisma schema
      validation in CI, and `/uploads/` denial at the edge.
- [x] Production demo seed refuses to run (`DEMO_SEED_REFUSED_IN_PRODUCTION`).
- [x] Controlled Super Admin bootstrap refuses missing confirmation, missing
      production acknowledgement, and invalid phone; password comes from a
      file/stdin only.
- [x] `git diff --check` clean; zero Prisma/migration changes; zero leftover
      owned containers; shared containers untouched.

### [ ] BLOCKED — OPERATOR / ENVIRONMENT PROVISIONING REQUIRED

These gates are **not** satisfied by local execution or static configuration
and remain unchecked. Pilot admission stays closed.

- [ ] BLOCKED — live staging HTTPS domain, valid TLS certificate, exact
      `CORS_ORIGINS`, and Secure/HttpOnly/SameSite cookie proof in a real
      browser against the deployed edge.
- [ ] BLOCKED — live Supabase private bucket, least-privilege service
      credentials, private-read proof, provider deletion limits, and provider
      purge proof.
- [ ] BLOCKED — human committee/Super Admin staffing, conflict-free assignment
      roster, supervised delivery channel, and in-person lost-phone
      verification with independent attestation.
- [ ] BLOCKED — physical ARM Android device (or approved real device) running
      the two-account real-backend flow: login, request/match, disclosures,
      handover/return, rating, dispute/appeal, blocked user, logout.
- [ ] BLOCKED — live backup retention, restore drill on an isolated target,
      mandatory purge-ledger replay before reopening traffic, and bounded log
      retention with verified PII redaction.
- [ ] BLOCKED — hosted GitHub Actions run of `.github/workflows/ci.yml`
      (workflow is authored and statically validated here; no hosted CI run is
      claimed) and `flutter build apk --debug` on a physical/CI runner (not run
      in this local rehearsal).
- [ ] BLOCKED — incident-response contacts, resident notice procedure, and
      rollback/fix-forward authorization owner.
- [ ] BLOCKED — independent external code/security review and explicit written
      release authorization.

**Conclusion: Pilot admission remains CLOSED until all operator provisioning
gates are signed off.**

## Freeze and Judge review

- Staged file list: 19 files (14 modified, 5 added); every file is a tracked
  candidate file. No copied `docs/PILOT_*.md`, `docs/agents/`,
  `docs/verification/`, `.scratch/`, `backend/prisma/`, `opencode.json`, or
  build output is staged.
- Frozen diff:
  `C:\Users\bassam\haretna-frozen\w12-20261210T220559Z\candidate.diff`
  (66,873 bytes; second render `candidate.render2.diff` is byte-identical,
  `MATCH=True`).
- Raw SHA256:
  `476876FDD25779B184FBB24C2C555FEFD485ED19984F04CE1EC029AFC9A28E39`
- Judge verdict: see below.

## Read-only Judge review

The full staged diff was read directly on `opencode/deepseek-v4.1-flash-free`.
The first pass produced six findings. All six were fixed, re-staged, and
re-verified; the frozen diff above is the post-fix candidate.

| # | Finding | Resolution |
| --- | --- | --- |
| 1 | Unused `access` import in `verify-release-config.mjs`. | Import reduced to `readFile`. |
| 2 | Bootstrap audit event used the newly created admin as its own actor. | `actorId: null` plus a redacted `actorReferenceHash` for the offline system action. |
| 3 | The static-asset location added its own `add_header`, suppressing inherited security headers. | Removed the duplicate `Cache-Control` header; `expires` still emits caching and server-level headers are inherited. |
| 4 | Compose published the API on all interfaces. | Changed to `127.0.0.1:3000:3000`; released guard asserts the loopback bind. |
| 5 | Runbook implied a separate migration role while compose uses one `DATABASE_URL`; Render disk limitations were unstated. | Reconciled the wording and added the single-instance/not-a-backup/scale caveat. |
| 6 | Required CI did not validate the Prisma schema. | Added `npx prisma validate` to the backend job and to the release guard. |

No new blocking finding was identified in the post-fix delta. Residual
operator-visible risks: no hosted GitHub Actions run has been observed; no live
TLS, Supabase, device, or backup rehearsal has been performed; the storage
health endpoint is a liveness signal and is not independently asserted by a
test; the Render disk is single-instance and is not a backup.

### Verbatim Judge verdict

```text
READ-ONLY JUDGE VERDICT — W12 PILOT RELEASE CANDIDATE

Candidate: branch pilot/w12-release at 2ddd046e712c5f13519d9b4a4bf9dcc48874217d
plus the staged 19-file diff frozen at
C:\Users\bassam\haretna-frozen\w12-20261210T220559Z\candidate.diff
SHA256 476876FDD25779B184FBB24C2C555FEFD485ED19984F04CE1EC029AFC9A28E39
(66,873 bytes; second render MATCH=True).

Scope: full staged diff — required CI, compose/Render/Docker/nginx/env
hardening, release-config guard, controlled Super Admin bootstrap, demo-seed and
cookie boot guards, tracked operator runbook, and admission checklist.

Models: implementation and read-only review both ran on
opencode/deepseek-v4.1-flash-free. No subagents, no external/paid models, no
MCP delegation, and no pipeline-skill model calls were used.

Verdict: PASS WITH NO BLOCKING FINDINGS for the automated candidate. The six
prior findings are resolved and re-verified. Pilot admission remains CLOSED
until every operator provisioning gate in docs/verification/W12_EXECUTION.md is
signed off.

Blocking external gates: live HTTPS/TLS/cookie proof; live Supabase private
bucket and provider purge proof; human staffing and in-person lost-phone
procedures; physical ARM device flow; hosted GitHub Actions/APK run; live
backup/restore/log-retention rehearsal; independent external review and written
release authorization.
```

## Operator Authorization (Yes/Merge)

- Authorization: `Yes/Merge` — explicit operator authorization to commit W12 and fast-forward merge it.
- Date: 2026-12-11
- W12 commit on `pilot/w12-release`: `76f2d6992276770c8e1ac0e76e7ae2734a66fb14`
- Integrated `pilot/w02-w03-auth` HEAD: `76f2d6992276770c8e1ac0e76e7ae2734a66fb14`
- Merge mode: `git merge --ff-only pilot/w12-release`
- Not pushed, no PR opened, not deployed.
- Pilot admission remains **CLOSED** until all operator provisioning gates are signed off.