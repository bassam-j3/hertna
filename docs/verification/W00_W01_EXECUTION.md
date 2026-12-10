# W00/W01 execution evidence

Scope: backend and web only; no mobile inspection/changes. Original pilot documentation preserved uncommitted. Review branch `pilot/w00-w01-security`, fixed baseline `6d769e5ae6edc5e779b4ffd4038ff45f18552d41`. Local draft PR/tickets under `.scratch/pilot-w00-w01/`; no hosted PR, push or deployment.

**Latest result — 2026-10-30:** approved backend/CI tranche committed as
`0471db4315610ac085eed988af67828d6e64c905`
(`fix(security): contain W01 backend exposure with owned W00 tests`).
Independent Judge: **Yes/Merge** for v5 patch SHA-256
`10616850dd23157e0c7e1030c0c9ae5f768a7071472abe4f6848372acf616aa1`.
All 64 committed Git blobs match that candidate; all seven preserved user-document
hashes are unchanged. Post-integration checks passed: 53 guards, 93 real HTTP tests,
10 unit tests, build, test typecheck and whitespace. Tickets 01/02/04/05/07 are
resolved; web tickets 03/06 remain pending. Historical sections below retain the
earlier failures; the final sections record their resolution.

## Completed before restart

- Setup approved by user: local Markdown issue tracker, default triage labels, AGENTS.md, single-context domain docs.
- Read-only exploration note saved outside repo; session `ses_e78b8444affe6VpN1NHfePLRRk`.
- Independent Tier 1 planning completed with AgentRouter/GPT-6.1 Sol; session `ses_e78a26e84ffee3lvLmM1uSUaCN`; resulting dependency tickets recorded locally.
- Created review/backend/web branches and isolated worker worktrees at `C:\Users\bassam\AppData\Local\Temp\opencode\haretna-w00-w01-{backend,web}`.

## Routing failures (not successful participation)

MCP planner CLI launch failed for `opencode-go/gemini-4-argon-contributor`; alternate planning tool returned no usable plan. Opus 4.6 route failed authentication, Gemini 3.1 Pro reported insufficient funds, listed AgentRouter Opus 5 denied model access. MCP implementation attempt returned intent commentary, no implementation artifacts, and backend worktree was verified clean. User approved available-model fallbacks; no unsupported model-participation claim.

## Restart recovery

User reported server restart. Confirmed review/backend/web branches persisted at baseline and both worker worktrees had no source changes. Resumed existing implementer sessions rather than repeating setup/planning: backend `ses_e7898bfe1ffeTTEnJZbS6M9THi`, web `ses_e7898bfdbffesmRQiVJuqRrMNT`, requested Tier 2 route AgentRouter/GPT-6.1 Sol. Actual completion metadata and test commands/results pending.

## Integration-owned containment

Removed raw login-token output from `.github/workflows/ci.yml`; safe success message only. This is source inspection, not an executed CI result. Existing CI smoke is not full pilot verification.

## Gates

| Gate | Status | Evidence |
| --- | --- | --- |
| W00 isolated DB guard/cleanup | PASS | All three cleanup Majors resolved; 53/53 guards/regressions and exact-resource cleanup verified |
| W00 recursive privacy/real AuthGuard baseline | PASS | Historical red 22/62 preserved; integrated 93/93 HTTP tests, including counterpart IDs and successful privileged paths |
| W00 web unit/browser harness | PREPARED / BROWSER BLOCKED | Worker-reported 85 passing / 18 failing unit tests; 11 browser cases unexecuted |
| W01 auth/projection/role/bypass containment | PASS | Both Spec Highs resolved; exact v5 candidate passes integrated checks |
| Standards and Spec review | v5 APPROVED | Standards: zero Majors, one nonblocking nit; Spec: zero scoped blockers |
| Independent Lead Judge Yes/Merge | YES/MERGE | Separate `agentrouter/gpt-6-astra` Judge session, exact v5 hash |
| Commit | COMPLETE | `0471db4315610ac085eed988af67828d6e64c905`; 64/64 blobs verified |

Backend containment is reviewed, verified and committed. Web/browser acceptance
remains pending. The historical v2 reviews reopened four blockers; v3 added a
POSIX shutdown Major. All five were resolved before final review and commit.
This scoped result does not establish pilot readiness.

## Subsequent W01 authorization

User acknowledged W00 preparation and explicitly instructed immediate backend W01 implementation, verification through W00, independent judge, then commit only after Yes/Merge. Sent this steering to the existing backend session without launching another writer or repeating completed planning. Frontend harness no longer blocks backend implementation; backend verification remains required. Exact executed commands and verdict will be appended when received and independently checked.

## Web W00 completion handoff (worker-reported; not integrated)

Session `ses_e7898bfdbffesmRQiVJuqRrMNT` completed using actual `agentrouter/gpt-6.1-sol`. Its 36 return files are frontend-only, uncommitted, and production source is unchanged. Evidence was read from `frontend/tests/pilot/BASELINE.md` in the web worktree, not reproduced by the integration owner.

| Exact command, cwd: web worktree `frontend/` | Reported result |
| --- | --- |
| `npm test` | 85 passed, 18 failed, 103 collected; nonzero exit |
| `npm test -- tests/pilot/unit/config.test.ts` | 36 passed |
| `npm run typecheck:pilot` | 10 application-source diagnostics; zero harness diagnostics; nonzero exit |
| `npm run lint` | 15 application-source diagnostics; nonzero exit |
| `npm run build:pilot` | Passed with bundle/import warnings |
| `npm run test:safety` | Passed artifact/filter canary; no application browser/API execution |
| `npm run test:e2e` | NOT EXECUTED; do not count as an executed command or passing evidence |

Native-syntax, dependency-pin, missing-configuration refusal and scope checks were reported passing, but exact command strings are not present in this handoff and are not invented here. Chromium was not installed. Browser tests require an owned-stack runner and reconciled fixtures/contracts before execution.

The proposed `OWNED_BACKEND_CONTRACT.md` incorrectly expects assigned committee scoped-200 responses for a schema without canonical assignments. It is not accepted: W01 must deny unsafe committee administration for both legacy fixture committee variants. Contact withholding remains required; identity disclosure and unsafe lifecycle expectations must also be reconciled to backend containment. No backend worker files were polled or duplicated while awaiting its completion.

The latest requested review/commit is a backend/CI tranche. Web harness files will not be silently included in that candidate, and browser/web W01 gates remain pending.

## Integration-owner checks after web handoff

Executed in `C:\Users\bassam\AppData\Local\Temp\opencode\haretna-w00-w01-web\frontend` without any backend/browser startup:

```powershell
$output = & npm.cmd test 2>&1; $status = $LASTEXITCODE; $output | ForEach-Object { $line = $_.ToString(); if ($line -match '^\s*(Test Files|Tests|Duration)\s+') { $line } }; exit $status
npm.cmd run test:safety
$output = & npm.cmd test 2>&1; $status = $LASTEXITCODE; $output | ForEach-Object { $line = $_.ToString() -replace '\x1B\[[0-?]*[ -/]*[@-~]', ''; if ($line -match '\b(Test Files|Tests|Duration)\s+' -or $line -match '^PILOT_UNIT:') { $line } }; Write-Output "PILOT_UNIT_EXIT: $status"; exit $status
```

First unit execution exited 1 but its summary filter did not handle ANSI prefixes; no counts were inferred from its empty filtered output. The second independent unit execution explicitly reported **18 failed / 85 passed / 103 total**, five failing and three passing test files, exit 1. Safety verifier reported PASS for its expected-failure artifact canary, with no browser/API started. These checks confirm the red web baseline, not green W01 or a browser verdict.

Before integration, captured SHA-256 of the seven existing user-owned pilot/glossary/checklist documents to external `C:\Users\bassam\AppData\Local\Temp\opencode\pilot-preserved-docs-sha256.json`. This snapshot is a preservation check, not an implementation artifact or security gate. No files in the active backend worker worktree were read or changed by the integration owner while its task was active.

## Backend reporting-error recovery and exact candidate

Backend session `ses_e7898bfe1ffeTTEnJZbS6M9THi` stopped with `Upstream circuit breaker open, retry later`. Only after that terminal error, inspected its saved files and handoff. Production changes and real test/lifecycle artifacts survived. Actual backend implementer recorded as `agentrouter/gpt-6.1-sol`; the reporting error is not a test result or successful additional model participation.

The handoff claimed an uncreated `test/.artifacts/w01-handoff/` bundle and a final handoff test run whose artifacts were absent. Corrected those claims before review. Existing red `w00-red-final` and green `w01-green-final` lifecycle records were read and verified: 22/62 and 84/0 respectively, no skips/startup failures, children closed and containers removed. Did not recreate or pretend to rerun the historical red baseline against fixed source.

Frozen exact backend/CI candidate: external `C:\Users\bassam\AppData\Local\Temp\opencode\pilot-w01-review-v2\candidate.patch`, SHA-256 `53cd8255da2e09de989e300f94f9950c06e3b818d08f8c37796c622b9e584c30`, 208884 bytes, 63 files. `inventory.json` and `files/` preserve exact source SHA-256 and Git blob identities. No staging occurred in the real repository indexes; snapshot construction used separate temporary indexes. The first snapshot attempt refused unintended CRLF reindexing of unchanged files, including schema paths; it was abandoned, not integrated. The corrected snapshot explicitly selects only actual modified/new scoped files and honors normal Git normalization.

## Independent lead backend commands and results

Cwd: `C:\Users\bassam\AppData\Local\Temp\opencode\haretna-w00-w01-backend\backend`.

| Exact executed command | Result |
| --- | --- |
| `npm.cmd run test:owned-guards` | 26 passed, 0 failed/skipped; exit 0 |
| `npm.cmd run test:e2e -- --label w01-lead-green --runInBand` | 84 passed, 0 failed/skipped/startup failures; exit 0 |
| `npm.cmd run build` | Exit 0 |
| `node node_modules/typescript/bin/tsc --noEmit -p test/tsconfig.json` | Exit 0 |
| `npm.cmd test -- --runInBand` | 10 passed in 1 suite; exit 0; expected storage failures use fixed safe log code |
| `npm.cmd run test:pilot:smoke -- --label w01-lead-smoke` | Real API/fixtures started; exit 0; exact container removed |
| `npm.cmd run test:pilot:smoke -- --label w01-lead-fail-db --fail-at db-start` | Intentional exit 1, W00_INJECTED_STARTUP_FAILURE; exact container removed |
| `npm.cmd run test:pilot:smoke -- --label w01-lead-fail-api --fail-at api-start` | Intentional exit 1, W00_API_STARTUP_FAILED; exact container removed |
| `node node_modules/eslint/bin/eslint.js '{src,apps,libs,test}/**/*.ts' --format json` | Exit 1: candidate 0 errors/0 warnings; untouched source 73 errors/12 warnings; captured JSON in memory and published counts only |
| `git -c core.autocrlf=false diff --check` | Exit 0; no persistent Git configuration change |

Lead lifecycle evidence directories under worker `backend/test/.artifacts/`: `w01-lead-green-16f2890636e63c3a7e7991a4d3c88ac7`, `w01-lead-smoke-61212bf6a9688c08e31897408e770c08`, `w01-lead-fail-db-b9da2878aafb9cbed63d8e740e4e669d`, `w01-lead-fail-api-8a9febe3c64954da017e956054427ab9`. The exact fixed-candidate review snapshot, not ephemeral test DB identity, is the approval surface.

## Historical v2 review routing (no approval at that stage)

- GLM-5.3 Standards session `ses_e77d1b1efffeTeMr0pnPew0Ovx` failed token model access. It did not successfully review.
- Independent Standards fallback session `ses_e77cf32abffeOaZs0z1WGzEldm` launched with the authorized available current model; actual returned identity pending.
- Independent Spec session `ses_e77d1b1ecffefyhej4r9uHyzbE` requested `agentrouter/gpt-5.6-sol`; actual completion identity/report pending.
- Sent the complete exact patch (all 208884 bytes, not a summary) to `orchestrator-mcp.debate_code_review` via an owned one-request loopback bridge. Both configured reviewers failed with `ALL_MODELS_FAILED` / `spawn ENAMETOOLONG`. No Judge verdict was produced; this route is not successful review participation. Bridge serves only the frozen patch and closes after that single request.
- Independent review/Lead Judge fallback remains required before integration or commit. No failed route is counted as Yes/Merge.

After all independent lead runs, checked every one of the 63 live candidate files against the frozen source SHA-256: unchanged. Checked all seven preserved original user documents: unchanged. Read all four lead lifecycle records: `childrenClosed:true`, `containerRemoved:true`, runtime sandbox absent. Docker ownership-label inventory is empty; unrelated containers `e8066e5a4ac5` and `f6286a804f4f` remain. No global prune or cleanup of unrelated resources occurred.

## Completed v2 reviews and bounded correction

Standards fallback actually completed with `agentrouter/gpt-6.1-sol`; Spec completed with `agentrouter/gpt-5.6-sol`. Both verified the v2 candidate and reviewed all files. Separate reports/aggregation: `.scratch/pilot-w00-w01/review-v2.md`.

Standards found Major cleanup-observer failure and unhandled-termination rejection defects, plus one nonblocking audience-predicate duplication nit. Spec found High helper-title contact bypass and High missing counterpart-ID/privileged-path evidence. These are unresolved blockers, not Judge-approved exceptions. No final Judge was invoked on a patch with known unresolved major findings.

Single backend fix worker `ses_e77bde9e6ffeu27pWj1na8nu6J` was delegated the Standards defects, then received the completed independent Spec findings as steering to the same batch. Allowed writes are bounded test cleanup helpers and their regressions, swap title containment/projection and privacy/HTTP fixture tests. No schema/mobile/web/CI/original-doc writes or commits authorized for this worker. Updated [ticket 07](../../.scratch/pilot-w00-w01/issues/07-review-blockers.md) tracks all four fixes. Actual fix implementation identity and revised test results pending. A changed candidate requires renewed verification/review and an explicit independent Yes/Merge; v2 is not approved.

## Final review-fix execution and actual participants

Saved fixes survived terminal provider errors. The initial fix session hit DNS
failure; replacement `ses_e772b0deeffe29RSTzfz0EFMRu` hit a circuit breaker. These
failures do not count as completed model reviews or an identified final handoff.
The lead inspected saved changes, then ran the resume checks below.

Independent Standards v3 closed both original cleanup Majors, but found POSIX
SIGTERM-only shutdown could wait indefinitely. A separate implementer added
bounded TERM/KILL escalation and actual closure deadlines. Nine further regression
cases brought guards/privacy/cleanup checks to 53. Three files subsequently received
Prettier-only corrections; both final reviewers verified unchanged TypeScript
semantics. The frozen v5 candidate is 255,344 bytes and 64 files (63 backend + CI).

| Successful role | Actual model | Session |
| --- | --- | --- |
| Independent planning | `agentrouter/gpt-6.1-sol` | `ses_e78a26e84ffee3lvLmM1uSUaCN` |
| Initial backend implementation | `agentrouter/gpt-6.1-sol` | `ses_e7898bfe1ffeTTEnJZbS6M9THi` |
| Separate web harness implementation | `agentrouter/gpt-6.1-sol` | `ses_e7898bfdbffesmRQiVJuqRrMNT` |
| Initial v2 Standards | `agentrouter/gpt-6.1-sol` | `ses_e77cf32abffeOaZs0z1WGzEldm` |
| Initial v2 Spec | `agentrouter/gpt-5.6-sol` | `ses_e77d1b1ecffefyhej4r9uHyzbE` |
| Final bounded shutdown implementation | `agentrouter/gpt-6-astra` | `ses_e73ffda94ffeB3o1GSchBi4wts` |
| Mechanical formatting correction | `agentrouter/gpt-6-astra` | `ses_e73ec9734ffe1bduza7ypEH4qj` |
| Independent final Standards | `agentrouter/gpt-6-astra` | `ses_e74090ecaffeYuvc8dcZxyFKdr` |
| Independent final Spec | `agentrouter/gpt-6-astra` | `ses_e73ffda8cffezXc394VuupH01d` |
| Independent Lead Judge | `agentrouter/gpt-6-astra` | `ses_e73c7aec2ffegCha0R8FcNWtEA` |
| Merger/post-integration verifier | `agentrouter/gpt-6-astra` | `ses_e73b1f7a5ffe1Zni3Ho2LGuEN1` |
| Lead verification and final commit | `agentrouter/gpt-6-astra` | Current lead session |

Additional failed routes: requested GPT-5.6 Sol re-review failed Azure resource
mismatch; full-patch `opencode-debate-mcp.debate_code_review` failed its Gemini CLI
launch; requested `agentrouter/claude-opus-4-8` Judge failed access before review.
An initial loopback patch-transfer attempt also failed to connect; retry delivered
the full patch to MCP before its CLI failure. These are not successful reviewers
or Judge participation. The actual independent Astra Judge is the authorized fallback.

## Exact resume/final worker-checkout commands

Cwd: `C:\Users\bassam\AppData\Local\Temp\opencode\haretna-w00-w01-backend\backend`.

| Exact executed command | Result |
| --- | --- |
| `npm.cmd run test:owned-guards` | Resume 44/44; after POSIX correction 53/53; exits 0 |
| `npm.cmd run test:e2e -- --label w01-resume-green --runInBand` | 93/93; exit 0 |
| `npm.cmd run build` | Exit 0, repeated after final formatting |
| `node node_modules/typescript/bin/tsc --noEmit -p test/tsconfig.json` | Exit 0, repeated after final formatting |
| `npm.cmd run test:pilot:smoke -- --label w01-resume-smoke` | Exit 1: `W00_CLIENT_GENERATION_FAILED` during overlapping checkout runs; cleanup succeeded |
| `npm.cmd run test:pilot:smoke -- --label w01-resume-fail-api --fail-at api-start` | Expected exit 1: `W00_API_STARTUP_FAILED`; cleanup succeeded |
| `npm.cmd run test:pilot:smoke -- --label w01-resume-fail-db --fail-at db-start` | Expected exit 1: `W00_INJECTED_STARTUP_FAILURE`; cleanup succeeded |
| `npm.cmd run test:pilot:smoke -- --label w01-resume-smoke-serial` | Exit 0; actual API/fixtures; cleanup succeeded |
| `node --test --test-name-pattern=POSIX test/owned-db/runner.test.cjs` | Implementer reproduced three failing POSIX regressions before correction |
| `npm.cmd run test:pilot:smoke -- --label w01-posix-fix-smoke` | Implementer exit 0; actual API/fixtures and cleanup verified |
| `npm.cmd run test:e2e -- --label w01-final-candidate --runInBand` | Lead 93/93; exit 0; no skips/startup failures; exact container removed |

Database-backed commands must run serially per checkout because client generation
shares local Prisma files. The failed overlapping run is preserved, not relabelled
as passing. Worker evidence includes `w01-final-candidate-83c9f56e802e2d5d4ab73902c376f757`
and `w01-posix-fix-smoke-b0e7fb64c3efacf21458fbea7b99a126` under `backend/test/.artifacts/`.

From the worker root, `git -c core.autocrlf=false diff --check` initially reported
CRLF whitespace in the DTO; it passed after formatting. Non-fixing ESLint command
`node node_modules/eslint/bin/eslint.js '{src,apps,libs,test}/**/*.ts' --format json`
initially found 65 candidate Prettier errors across three files. Its final run had
**candidate 0 errors/0 warnings; untouched source 71 errors/12 warnings**, exit 1.
Repository-wide lint is still red. JSON output was processed in memory to separate
the exact inventory; no lint-fix command ran.

## Final independent reviews and Judge verdict

Full immutable reports in `C:\Users\bassam\AppData\Local\Temp\opencode\`:

- `pilot-w01-standards-v5.md`: zero unresolved Majors; deferred nonblocking repeated
  visible-REQUEST predicate nit.
- `pilot-w01-spec-v5.md`: both Highs closed; zero new scoped findings.
- `pilot-w01-judge-v5.md`: **“Yes/Merge — the exact 64-file backend/CI candidate below.”**
- `pilot-w01-review-v5/inventory.json`, `candidate.patch`, `files/`: exact approved source.

Judge independently verified all patch/file identities and reconstructed every
patch section against baseline; ran 53/53 guard regressions; checked saved 93/93
real HTTP evidence and cleanup. Approval required integration hash checks and
post-integration tests before commit. Those conditions are fulfilled below.
Local review summary: [review-v5.md](../../.scratch/pilot-w00-w01/review-v5.md).

## Exact integration and post-integration commands

Merger report: `C:\Users\bassam\AppData\Local\Temp\opencode\pilot-w01-integration.md`.
From `D:\حارتنا---haretna`, both exited 0; the existing CI change already matched:

```powershell
git apply --check --exclude=.github/workflows/ci.yml C:\Users\bassam\AppData\Local\Temp\opencode\pilot-w01-review-v5\candidate.patch
git apply --exclude=.github/workflows/ci.yml C:\Users\bassam\AppData\Local\Temp\opencode\pilot-w01-review-v5\candidate.patch
```

From `D:\حارتنا---haretna\backend`, all exited 0:

| Exact executed command | Result |
| --- | --- |
| `npm.cmd run test:owned-guards` | 53/53 passed |
| `npm.cmd run test:e2e -- --label w01-integrated --runInBand` | 93/93 passed; zero skips/startup failures |
| `npm.cmd run build` | Nest build passed |
| `node node_modules/typescript/bin/tsc --noEmit -p test/tsconfig.json` | No diagnostics |
| `npm.cmd test -- --runInBand` | 10/10 passed, one suite; two sanitized expected `UPLOAD_FAILED` log entries |

Existing dependencies reused: Node v24.18.0, npm 11.16.0. No install or lockfile
change. One serial owned DB run; build followed its client generation. `git diff
--check` ran from root before/after checks, exit 0.

Evidence: `backend/test/.artifacts/w01-integrated-1ff76f5dc9df93a1744a4f59d105d4e4/`.
`backend-results.json` SHA-256 `aa2b5b34c48b985aa90b61f5786f6b500eaff7f23b326cf278a4b6d3b67c2df0`;
`lifecycle.json` SHA-256 `eea95b1ed7f8bee346818abc15cfef5af2598f95209a0255c092cc78b771c19b`.
All 93 saved test records passed. Children closed, exact owned container removed,
runtime sandbox absent. Owned-container inventory was empty; unrelated containers
`e8066e5a4ac5` and `f6286a804f4f` retained identical IDs/state/start times. Both worker
worktrees and the separate uncommitted web harness are preserved.

## Exact staging/commit and post-commit verification

Cwd: `D:\حارتنا---haretna`.

```powershell
git status --short
node "C:\Users\bassam\AppData\Local\Temp\opencode\pilot-w01-commit-verify.cjs" stage
git commit -m "fix(security): contain W01 backend exposure with owned W00 tests"
node "C:\Users\bassam\AppData\Local\Temp\opencode\pilot-w01-commit-verify.cjs" verify-commit
```

The first `stage` invocation exited 1 while parsing the preserved-document JSON's
UTF-8 BOM, before any Git command or staging. Only the external verification helper
was corrected to accept that BOM; the same `stage` command was then rerun, exit 0.
The helper checked branch, pinned HEAD, empty index, patch and snapshot hashes,
all 64 live normalized blobs and all seven document hashes. It executed `git add
--` with exactly the 64 inventory paths, then checked the full staged name list,
every index blob and `git diff --cached --check`. No application edits occurred.

Commit exited 0: **64 files, 5,090 insertions, 467 deletions**.
Full SHA: **`0471db4315610ac085eed988af67828d6e64c905`**.
Post-commit verification exited 0: parent is the fixed baseline, baseline-to-HEAD
manifest is exactly the approved 64 paths, every committed and live blob matches,
candidate paths and index are clean, seven documents retain their original hashes,
and `git diff --check <baseline> HEAD` passes.

Exact successful Git argv/cwd/exit records (including the expanded 64-path `git add`)
are retained externally in `pilot-w01-stage-verification.json` (137 commands) and
`pilot-w01-verify-commit-verification.json` (136 commands), alongside the verification
helper. Local execution/review/ticket records remain uncommitted, outside the
Judge-approved application manifest. No push, hosted PR or deployment occurred.

Final lightweight checks: `git status --short`, `git worktree list --porcelain`,
and `git diff --check` confirmed only preserved/local documentation remains dirty,
both worker worktrees remain, and whitespace passes. Docker metadata checks
confirmed no owned test containers and both unrelated containers remain. Following
the user's explicit no-repeat instruction, `git branch --show-current`, `git
rev-parse HEAD`, `git diff --cached --name-only`, and `git log -1
--format='%H%n%s'` confirmed the expected branch/commit and empty index. No duplicate
commit, heavy test rerun, or renewed Judge invocation was performed.
