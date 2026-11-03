# W02 schema handoff — final Sol return-proof candidate

Current repair owner after two provider failures (Sol quota, then
`ConnectionRefused`): **lead continuation**, preserving the dead Sol worker's
partial drafts. Current routing for the fresh independent review/Judge remains
strictly **`agentrouter/gpt-6.1-sol` only**. Earlier workers, routing and counts
below are historical evidence; the final ledger at the end supersedes their
incomplete status. Lead owns inspection/freezing and fresh independent review.
No independent verdict has been claimed and no snapshot has been frozen for the
current source.

The first frozen candidate received Standards **0 findings**, but the independent
Spec reviewer identified **four P1 defects**. The passing test ledger below is
real but incomplete coverage, not merge approval. The final forward correction
and executed SQL regressions are recorded in the latest entry at the end.

## Historical origin: authority and provenance

- Actual harness model: **GPT-6.1 Sol**, provider **agentrouter**, model ID
  **gpt-6.1-sol**. Session `ses_e6437d7eaffeXDBtWb36XsOYEM`.
- Sole implementation worktree:
  `C:/Users/bassam/AppData/Local/Temp/opencode/haretna-w02-schema`.
- Branch `pilot/w02-schema`; baseline
  `0471db4315610ac085eed988af67828d6e64c905`.
- Immediate W02 authorization supplied by the lead/user. The Astra planner
  terminated with a circuit breaker and produced **no accepted plan artifact**.
  No other model, planner, reviewer, or subagent has been called by this worker.
- Authoritative dirty/untracked root documents were read at absolute paths and
  were not edited. Read: root AGENTS/domain/CONTEXT/issue-tracker, PILOT_SPEC
  (all sections, especially 9), A1–A40, implementation plan and W02 ticket.
  No ADR directory was present. Loaded diagnosing-bugs and codebase-design.

## Checkpoint 1 — preflight

- `git status --short`: exit 0, no changes.
- `git branch --show-current`: exit 0, `pilot/w02-schema`.
- `git rev-parse HEAD`: exit 0, expected baseline.
- `git diff --cached --stat`: exit 0, empty index.
- `Get-FileHash backend/prisma/migrations/20261027065603_init/migration.sql -Algorithm SHA256`:
  exit 0, `FA6F6EC633634AAB5F48B66710C058228C1584613D880DA133DDA19594CDC5E8`.
- `Get-FileHash backend/prisma/migrations/migration_lock.toml -Algorithm SHA256`:
  exit 0, `BC487C02C71AD9CAE8694647129E3EA7F32B1FE7007D0A6CED064E51022CD3FB`.
- All above commands used the sole implementation worktree. Historical bytes
  and Git settings are immutable; checkout CRLF versus blob LF is not repaired.
- Read W00 README, runner, guard/lifecycle/Docker modules and explicit Prisma test
  config before any database operation. No database operation yet executed.

## Verification ledger

Commands below use the worktree `backend/` unless otherwise stated.

- `node --test test/owned-db/migration-guard.test.cjs`: exit **1**, 0/12 passed,
  12 failed, 0 skipped. Test-first: the new owned-shadow module did not yet exist.
- `node --test --test-name-pattern="create-only command seam" test/owned-db/runner.test.cjs`:
  exit **1**, 0/2 passed, 2 failed, 0 skipped. Actual existing command seam launched
  children without shadow proof and with an unowned shadow URL; both minimized
  probes failed with `Missing expected rejection`. No Docker/DB was used.
- Ranked diagnosis: target-only guard (confirmed by the minimized command seam),
  missing explicit shadow config, missing migration-specific environment. Added
  independent target/shadow proofs, isolated containers/credentials/ports, and
  validation in the command seam and explicit create-only Prisma config.

Remaining commands, actual exits, counts, generated migration IDs, safe artifact
paths and exact cleanup evidence will be appended as executed.
- `npm.cmd run test:owned-guards`: exit **0**, **67/67**, 0 failures/skips.
  Includes the original 53 and 14 new shadow/command-seam guards. This is the
  first green regression after the two actual command-seam red probes.
## Checkpoint 2 — actual create-only refusal, mandatory stop

At `2026-11-02T10:37:41.246Z` the worker ran, from the sole worktree `backend/`:

`node test/run-owned.cjs w02-generate --name w02_identity_sessions --label w02-identity-create-only`

**Outer exit: 1. Failure: `W02_CREATE_ONLY_BLOCKED`.** The installed Prisma version
was checked as **7.9.1**, without installing or changing dependencies.

Actual children, each in the same `backend/` working directory, in order:

1. `node node_modules/@prisma/engines/scripts/postinstall.js`: exit **0**.
2. `node node_modules/prisma/build/index.js validate --config test/prisma.config.ts`:
   exit **0**. **Schema validation actually passed** for the partial identity/session
   schema at this checkpoint; this is not final Section 9 validation or migration
   acceptance.
3. `node node_modules/prisma/build/index.js migrate deploy --config test/prisma.config.ts`:
   exit **0** on the freshly proven owned target. Only the immutable original
   `20261027065603_init` migration existed/applied. This is **not** an empty-database
   forward-expansion pass.
4. `npx --no-install prisma migrate dev --create-only --name w02_identity_sessions --config test/prisma.migration.config.ts`:
   exit **1**, after both target and shadow ownership proofs. Exact sanitized error:

   > Prisma Migrate has detected that the environment is non-interactive, which is not supported.

The headless command used ignored stdin and captured/suppressed stdout/stderr; no
TTY/CI spoofing, permission override, interactive workaround, alternative model,
handwritten migration substitution or second generation attempt was made.
The user's explicit stop rule applies. **No forward migration ID was generated.**
There is no manually authored migration SQL and no real backfill.

Safe persisted evidence:
`backend/test/.artifacts/w02-identity-create-only-a29e28ac3932f78d22dfe954c509a1b2/w02-results.json`.
It records command exits and only allowlisted static diagnostics, not raw output,
database URLs, credentials or actor PII. The artifact is ignored by Git.

Both nonce-owned `postgres:15-alpine` tmpfs containers used the exact local Docker
pipe `npipe:////./pipe/dockerDesktopLinuxEngine`, separate random loopback ports,
databases/users/passwords and full-ID/nonce/mount/port proof before operations.
Final evidence records **ownership validated, children closed, exact container
removed** for both:

- Target `bf9fc34605fe4022ac6629232d2597165073624efa3f97c7c4f773d803ab8101`.
- Shadow `297dc23a7525191c478df6d5a68d8551bffa5fe299826f9c3fb84136c6d6c2df`.

## Final non-database checks

- `npm.cmd run test:owned-guards` from worktree `backend/`: exit **0**, **69/69**,
  0 failed/cancelled/skipped/todo. Original 53 remain; 12 migration-proof tests,
  2 actual command-seam regressions and 2 diagnostic privacy tests were added.
- `git status --short` from worktree root: exit **0**; only owned files below.
- `git diff --stat` from worktree root: exit **0**; tracked changes are **3 files,
  386 insertions, 13 deletions**. Nine new owned files are additionally untracked;
  this tracked-only statistic must not be mistaken for the complete inventory.
- `git diff --check` from worktree root: exit **0**. Git's LF-to-CRLF notices concern
  modified source only; no historical bytes or Git settings were changed.
- Both `Get-FileHash ... -Algorithm SHA256` historical checks were rerun individually
  from worktree root: exit **0**, exactly the preflight raw hashes above.
- `git diff --cached --stat` from worktree root was rerun: exit **0**, empty index.
- An explicit inline `node -e` trailing-whitespace inspection of all 12 owned
  modified/new files (including untracked files) exited **1**: two spaces-only
  suffixes in schema lines 476/477. Minimized to the two legacy date/time lines;
  comparison against `git show HEAD:backend/prisma/schema.prisma` confirmed the
  exact same original lines 145/146. The follow-up inline comparison exited **0**,
  **0 introduced trailing-whitespace issues**. The full check remains a failure
  from inherited whitespace, not a falsely reported pass; unrelated original
  whitespace was preserved. Exact commands, both from worktree root:

```powershell
node -e "const fs=require('node:fs'); const files=['backend/prisma/schema.prisma','backend/test/run-owned.cjs','backend/test/owned-db/runner.test.cjs','backend/test/owned-db/migration-guard.cjs','backend/test/owned-db/migration-guard.d.cts','backend/test/owned-db/migration-guard.test.cjs','backend/test/owned-db/prisma-diagnostics.cjs','backend/test/owned-db/prisma-diagnostics.test.cjs','backend/test/owned-db/w02-runner.cjs','backend/test/prisma.migration.config.ts','docs/verification/legacy-mapping.md','docs/verification/W02_SCHEMA_HANDOFF.md']; let bad=0; for(const file of files){const lines=fs.readFileSync(file,'utf8').split(/\r?\n/); for(let i=0;i<lines.length;i++) if(/[\t ]+$/.test(lines[i])){console.log(file+':'+(i+1)+': trailing whitespace');bad++;}} console.log('owned files checked='+files.length+' trailing-whitespace='+bad);process.exitCode=bad?1:0;"
node -e "const fs=require('node:fs');const cp=require('node:child_process'); const original=cp.execFileSync('git',['show','HEAD:backend/prisma/schema.prisma'],{encoding:'utf8'}).split(/\r?\n/);const current=fs.readFileSync('backend/prisma/schema.prisma','utf8').split(/\r?\n/); const old=original.map((line,i)=>({line,number:i+1})).filter(x=>/[\t ]+$/.test(x.line)); const now=current.map((line,i)=>({line,number:i+1})).filter(x=>/[\t ]+$/.test(x.line)); const introduced=now.filter(x=>!old.some(y=>y.line===x.line));console.log('baseline schema trailing-whitespace lines='+old.map(x=>x.number).join(','));console.log('current inherited lines='+now.map(x=>x.number).join(','));console.log('introduced trailing-whitespace='+introduced.length);process.exitCode=introduced.length?1:0;"
```

**Not run / not passed:** final client generation, build, test typecheck, unit tests,
non-fixing lint, W00 93 HTTP assertions after this checkpoint, empty DB with forward
migrations, synthetic legacy upgrade, SQL constraints, read-only inventory/backfill
repeatability, restore/forward recovery. Generation blocked before a replayable
forward schema existed. W00's Oct 31 53/53 and 93/93 are supplied baseline evidence
only, not post-W02 passes. No assertion was weakened or W03 behavior added to make
those tests green.

## File inventory and checkpoint limitations

Modified:

- `backend/prisma/schema.prisma`: **partial phase 1 only**, canonical neighborhoods,
  assignments, typed nullable actor/admission/versions, hashed admission/recovery
  records and session/refresh lineage. Removed synthetic/default geography and
  verification/trust/help defaults without rewriting old values. Added quarantine
  metadata only; SQL enforcement and later domains are **not yet implemented**.
- `backend/test/run-owned.cjs`: W02 modes in the existing owned entry, shadow proof
  at the actual child-command seam, bounded/static-only diagnostics. No permission
  or existing W00 ownership guard relaxation.
- `backend/test/owned-db/runner.test.cjs`: the two red-then-green shadow command
  regressions; existing security tests remain.

New, untracked:

- `backend/test/owned-db/migration-guard.cjs`
- `backend/test/owned-db/migration-guard.d.cts`
- `backend/test/owned-db/migration-guard.test.cjs`
- `backend/test/owned-db/prisma-diagnostics.cjs`
- `backend/test/owned-db/prisma-diagnostics.test.cjs`
- `backend/test/owned-db/w02-runner.cjs`
- `backend/test/prisma.migration.config.ts`
- `docs/verification/legacy-mapping.md`
- `docs/verification/W02_SCHEMA_HANDOFF.md`

**Do not integrate/deploy this checkpoint:** schema and deployed migration history
are intentionally not in sync. The phase-1 fields have no forward SQL yet. The
`QUARANTINED` marker is only structural at present, not a claim that complete pilot
eligibility/immutability/uniqueness guards have been enforced. The W02 verification
runner reports `W02_VERIFY_NOT_IMPLEMENTED`; that mode has not been executed.

Requests/exchanges/terms/confirmation/consent, disputes/media/retention, initiatives/
reputation/delivery expansion, safe SQL constraints, inventory scripts, requester/
helper adapter and fixture cleanup remain unfinished. Borrower/lender storage and
both historical artifacts were untouched. No legacy facts were inferred, promoted,
converted, deleted or backfilled.

## Resume blocker

A legitimate supported execution path for the **same owned create-only command**
must be supplied/authorized by the lead/operator before generation resumes. This
worker did not override the requested headless stop rule. Resume must finish all
Section 9 phases, record actual generated IDs, then run every missing acceptance
check. Independent exact-diff review has not occurred. **No stage or commit.**

## Scope and release gates

W02 is storage/schema, migration and SQL-constraint interfaces only. W03 session,
JWT, admission, controller behavior and W04+ domain commands are not implemented.
No mobile/frontend/W03/old worktree inspection or modification; no dependency or
lockfile changes; no stage/commit/merge/push/PR/deployment/live database access.
Admission remains closed. Operator mappings, operational backups/media recovery,
staffing, later domain implementations and independent exact-diff review remain
release gates. No real backfill is authorized.

## Resume authorization — 2026-11-02

The user superseded the headless create-only blocker with actual non-interactive
Prisma diff generation. The previous failure and checkpoint remain historical.
Only Sol implements; no other model/agent, delegation or permission change.
Generate **owned deployed database → expanded schema**, never the reverse, then
execute actual `migrate deploy`; `resolve --applied` is intentionally replaced
because it would not execute SQL. No staging/commit/integration is authorized.

- `git status --short --branch` from worktree root: exit **0**, expected
  `pilot/w02-schema` and the preserved 12-file checkpoint.
- Locked CLI help, from worktree root with `cleanEnvironment()` and no backend
  config discovery: exit **0**. Exact command:

  `node -e "const cp=require('node:child_process');const {cleanEnvironment}=require('./backend/test/owned-db/guard.cjs');cp.execFileSync(process.execPath,[require.resolve('./backend/node_modules/prisma/build/index.js'),'migrate','diff','--help'],{cwd:process.cwd(),env:cleanEnvironment(),stdio:'inherit'});"`

  Installed **7.9.1** supports `--from-config-datasource`, `--to-schema`,
  `--script`, `--output`, `--config`, and `--exit-code`. Diff is read-only and
  compares the source database to the target datamodel; this path needs no shadow.
  Existing independent shadow proof/command-seam regressions remain in place.
- Legacy exemption design: migration-captured IDs, not a caller-controlled
  nullable marker. New quarantined compatibility rows are non-pilot and still
  subject to structural new-row/update/uniqueness defenses. Captured pre-upgrade
  rows remain immutable. No fabricated facts or mapping/promotion is introduced.

Resumed schema, migration generation, SQL execution and final verification are
still **in progress**, not passed merely because the previous blocker is lifted.

- `node --test --test-name-pattern="forward diff command seam" test/owned-db/runner.test.cjs`
  from `backend/`: exit **1**, 1/2 passed, 1 failed, no skips. Reverse direction
  reached the actual child seam (`Missing expected rejection`); unowned target
  was already correctly refused. No DB or Docker was used by the seam tests.
- `node --test test/owned-db/diff-generation.test.cjs`: exit **1**, module-level
  red (`MODULE_NOT_FOUND`), 0/1 test files passed. Generation guards were specified
  before implementation; no claim of behavioral red for a missing module.
- Minimized/ranked diagnosis: ignored forward options and target-only proof do
  not constrain direction; bounded diagnostics cannot serve as complete SQL.
  Added strict argument/config/path checks at the actual child seam and separate
  complete-file/exit/table/secret/hash checks with exclusive publication.

- `npm.cmd run test:owned-guards`: exit **0**, **77/77**, no failures/skips.
  Original 53 and both nested shadow regressions are retained. The forward
  reverse-direction regression is green after the command-seam fix; six new
  generation tests cover exact direction/config, safe path, UTC ID, failed/empty/
  truncated/credential-bearing SQL and exclusive exact-byte publication.
- Completed the remaining Section 9 schema models and nullable provenance fields.
  Existing enums/borrowerId/lenderId columns are retained. Historical migration
  bytes remain untouched. Schema validation/generation and SQL defenses have not
  yet been claimed as passed at this edit checkpoint.

## Complete forward generation (unapplied at this checkpoint)

- `node test/run-owned.cjs w02-generate --name w02_expansion --label w02-complete-forward`
  from `backend/` at `2026-11-02T11:16:02.981Z`: outer exit **0**. Engine setup,
  owned-config format, **complete schema validate**, original-only `migrate deploy`,
  and actual forward `migrate diff` all exited **0**, serially.
- Actual UTC ID computed once and reused: **`20261102111612_w02_expansion`**.
  Raw-generated SQL **63,297 bytes**, **31 new tables**, SHA256
  `04e1a7ab96339912bb782184b4afb64c3c781a0a23a848708f74bfc73f421a4f`.
  Generation schema SHA256
  `21cdc9534b7517cc079b10659c1a06fe2e3e4c298fb7a9d69d5e5f403bd81d9a`.
- Evidence/raw SQL/schema snapshot:
  `backend/test/.artifacts/w02-complete-forward-4e18d5844617aa0936834f993c725018/`.
  Target `19500cc000fa99a512c9381c11e9bb7bd19dcaab6298ffb884fc239e8baaec46`
  is recorded proven, children closed, exact container removed. No shadow was
  needed. Both immutable historical hashes remained exact.
- This **new unapplied** file is being augmented with a transaction envelope,
  `IF EXISTS` historical FK replacements, `NOT VALID` legacy FKs and SQL-only
  defenses. It is no longer represented as raw Prisma SQL. Final manual hash and
  actual deployment evidence follow after preflight; no `resolve` was run.

## Resumed rollback-only preflight diagnosis

- `node test/run-owned.cjs w02-verify --preflight --label w02-envelope-red`:
  exit **1**, `W02_TRANSACTION_NOT_CLOSED`; schema validation/engine setup exited
  **0**, owned target removed. This is the known incomplete-envelope regression,
  not a successful migration. Added the closing transaction after remaining guards.
- `node test/run-owned.cjs w02-verify --preflight --label w02-ddl-trial`:
  exit **1**, original-only actual deployment exited **0**; expansion DDL trial
  returned SQLSTATE **42601**, body position **134380**. Trial rolled back and
  owned target/children closed/removed. Candidate was still unapplied.
- Repeated with `--label w02-case-parser-red`: exit **1**, same DDL position;
  minimized owned `DO` parser probe returned **42601**, position **55**. Ranked
  causes were inner CASE/THEN parsing, prior imbalance, then envelope extraction.
  The minimal probe ruled out the latter two. Parenthesized the two CASE operands
  in PL/pgSQL IF predicates; removed the temporary diagnostic probe. Actual DDL
  replay remains the regression seam; raw PG errors/rows/parameters are suppressed.
- Artifacts: `backend/test/.artifacts/w02-envelope-red-a706fb51a7b578dde67570f152e63075/`,
  `w02-ddl-trial-964618082d1750801648c83b0a6f1bbc/`, and
   `w02-case-parser-red-9d824d41a27ad283a3c95d1820ffb9b6/`.

## Astra takeover — persisted-state recovery, 2026-11-02

- Read authoritative root instructions/domain/glossary, complete PILOT_SPEC,
  A1–A40, implementation plan, ticket and execution record using absolute root
  paths. Read this full handoff, legacy mapping and W00 owned runner/guard/
  lifecycle/Docker/config plus inherited W02 helpers. Root files were not edited.
- Session moved to the sole W02 worktree. `git status --short --branch
  --untracked-files=all`, `git rev-parse HEAD`, `git diff --cached --stat` all
  exited **0**: expected branch/baseline, 3 modified + 17 untracked files, empty
  index. Read-only targeted `Get-CimInstance Win32_Process` for `node.exe` with
  the exact W02 worktree or `run-owned.cjs w02-` command returned **no process**,
  exit **0**. No process was killed.
- An inline Node read of every worktree W02 `w02-results.json`/`lifecycle.json`
  recovered additional inherited progress missing from the 281-line handoff:
  - `w02-ddl-parser-fixed-2fd29b5c038e549f96762202d862f73a`: DDL rollback
    succeeded; stopped at `W02_SQL_CONTRACTS_PENDING`.
  - `w02-contracts-first-red-448d66c8a127a65948d0a4407fb5bac8`: 46/47,
    recovery SQLSTATE **42703**, `w02_credential_guard` line 26.
  - `w02-contracts-credential-fixed-ec707a51ac20d6195678c862d57e6056`:
    207/221, including a `W02_ZONED_CURATOR_SCHEDULE` prerequisite failure.
  - `w02-jurisdiction-minimized-red-fad47194c13c9233718361b15eeeaf60`:
    207/221, minimized canonical-jurisdiction assertion failure.
  - `w02-jurisdiction-fixed-contracts-red-024f1c5e63d5b1c33180fba721445be2`:
    243/260, including enum-in-same-transaction SQLSTATE **55P04**.
  - `w02-contracts-complete-red-6ca0c5c22cb2e29410d740361bcc3157`: exact
    DDL rollback and enum-only fixture setup recorded; **282/299**, 17 failures.
  - Latest `w02-exchange-update-check-9746dff32c974c16af371ad58ab71fa3`,
    **2026-11-02T12:04:29.376Z**: **288/299**, 11 failed, zero skips;
    `W02_SQL_CONTRACTS_FAILED`, actual original-only deploy exit **0**. No
    expansion deployment. SQL SHA256 at takeover:
    `1471dafc8a8be233d92a6f64ccf4f1985fda68a4926075f4ac05b1c76e378db6`.
- All recovered records report children closed and exact containers removed.
  An inline Node command independently ran clean-environment, local-endpoint
  `docker container ls -a --no-trunc --filter id=<exact persisted full ID>
  --format {{.ID}}` for all **14** persisted IDs: **14 absent**, exit **0**.
  It did not inspect container environments, contact a database, remove anything,
  or enumerate other databases. Every persisted deploy before takeover was
  original-only; all expanded DDL was rolled back. Historical raw hashes match
  the original expectations. The current schema hash still equals the actual
  generation snapshot hash `21cdc9534b7517cc079b10659c1a06fe2e3e4c298fb7a9d69d5e5f403bd81d9a`.
- Based on that unapplied-state evidence, patch-moved the new migration to the
  requested **`20261102120000_w02_expansion`**, updating the verification helper
  and adding a provenance comment. Raw generation artifacts retain the original
  ID/bytes/hash. No historical migration or lockfile was touched. Later SQL fixes
  remain pre-application amendments; final SQL hash will be recorded at freeze.
- Remaining inherited red checks concern case intake/assignment/closure/hold,
  submission provenance, RSVP rejoin capacity, cancellation actor, audit actor
  hash, and terminal reminder delivery. Continue at these real SQL seams rather
  than restarting the resolved DDL parser diagnosis.

## Lead Astra continuation

The background Astra implementation context ended on `rate_limit_exceeded` after
saving the remaining 11 contract fixes. Direct lead Astra command
`node test/run-owned.cjs w02-verify --preflight --label w02-astra-lead-contracts`
in this worktree's `backend/` exited **0**: schema validation **0**, original-only
deploy **0**, **299/299** SQL checks with rollback and exact target cleanup.
Evidence: `test/.artifacts/w02-astra-lead-contracts-4871eee82cbfd1aa72a975ae613e95eb/w02-results.json`.
This result supersedes the red contract checkpoint, but is not actual expansion
deployment. The existing generated SQL/provenance is retained. Full verification
is being completed separately from the explicit `--preflight` mode.

### First actual deployment — 2026-11-02T12:31:47.102Z

`node test/run-owned.cjs w02-verify --label w02-full-deploy-trial` exited **1**
at the unfinished inventory-script step, after the following genuine successes:
empty deploy/redeploy **0/0**, validation/client generation **0/0**, Prisma schema
drift **0**, deployed SQL contracts **299/299**; synthetic original/forward deploy
**0/0**, all **18 rows in 10 tables** preserved by original-column fingerprints,
and **22/22** immutable-quarantine checks. Pre-upgrade `pg_dump` exited **0**;
restore was not reached. Both exact owned containers were removed, children closed.
Evidence: `test/.artifacts/w02-full-deploy-trial-6cbf7b98423f236455876bb7c5e7a09f/w02-results.json`.

Expansion is now actually applied in disposable verification history:
`20261102120000_w02_expansion`, **155,860 bytes**, SHA256
`14580eb20d3f03dc42126f9f1a4bc5d95a88932171c2695dc402c1e9c15fd2ca`.
Any subsequent SQL correction requires a new forward migration, not rewriting
this applied file. This partial full-suite run is not final W02 acceptance.

## Full migration, inventory and recovery verification

At **2026-11-02T12:45:58.618Z**, actual command
`node test/run-owned.cjs w02-verify --label w02-final-full` exited **0**.
Artifact: `test/.artifacts/w02-final-full-55e7194b103ceaac33c9e9eda9307702/w02-results.json`.

- Schema validation **0**, client generation **0**, empty deploy/redeploy **0/0**,
  Prisma deployed-schema drift **0**. Applied SQL checksum exactly matches the
  155,860-byte migration recorded above; it has not been rewritten.
- Empty-deployed, synthetic-legacy-upgraded, and backup-restored/forward-deployed
  targets each passed **299/299** SQL contracts, zero failures/skips. Final deferred
  constraints were flushed before each test transaction rolled back.
- Legacy upgrade and recovery each preserved **18/18** original rows in **10/10**
  original tables and passed **22/22** quarantine checks, including update/delete,
  marker clearing/minting, truncate, and no fabricated canonical/provenance data.
- Inventory and dry-run outputs were repeatable and count-only; the entire graph
  was unchanged. PostgreSQL confirmed read-only mode for **36 queries per target**.
  Expected anomaly counts were asserted, and the plan requires operator mapping
  with **0 planned writes**.
- Actual custom-format `pg_dump` **0**, **26,629 bytes** retained only in memory;
  `pg_restore` into a separately proven empty owned container **0**; original
  fingerprints match; forward deploy **0**; contracts and inventory repeated.
- All **three** exact containers were removed, with children closed and ownership
  proved. Historical migration hashes remained exact. These are synthetic DB
  recovery results, not live mapping, media recovery, or admission approval.

## Compatibility and non-DB verification

The bounded Astra worker added read-only scripts and requester/helper storage
adapters. Fixture cleanup is scoped child-first; accepted/active fixtures have
distinct real posts. Token-after-deletion tests use that cleanup while retaining
their original 401 and privacy assertions. The first HTTP run was **92/93**, zero
skips: the corrected counterpart seed collided with the same author's mutation.
The seed was changed to the requester's opposite direction, leaving the helper's
author/exchange pair available. No accepted response/assertion was broadened.
Artifact: `test/.artifacts/w02-final-http-66eacb186c62967b457497bde2c6fe8c/`.

Actual commands in `backend/`:
- `npm.cmd run test:owned-guards`: **0**, **83/83**, zero skips.
- `npm.cmd run build`: **0** after compatibility scripts/adapter were added.
- `node node_modules/typescript/bin/tsc --noEmit -p test/tsconfig.json`: **0**.
  The worker's generic root-config test typecheck used the wrong module-resolution
  scope; the dedicated W00 test config above passes without source workarounds.
- `npm.cmd test -- --runInBand`: **0**, **10/10**, one suite. The two static
  `UPLOAD_FAILED` messages are expected failure-path probes.
- Non-fixing ESLint over source/scripts/tests excluding ignored runtime artifacts:
  **1**, **71 pre-existing source errors / 12 warnings**, candidate **0/0**.
  Baseline W00 recorded 73/12; localized adapter formatting removes two old errors.
  The first broad lint also included generated artifact configs and three mixed
  newline errors in the touched HTTP test; source-only lint and scoped formatting
  resolved the introduced findings. Evidence: `test/.artifacts/w02-lint-source.json`.
- Scoped final fixture/HTTP ESLint: **0**; `git diff --check`: **0**.
- No dependency/lockfile changes; advisory baseline remains 21 backend / 9 web.
  Original root documents plus migration hashes independently matched **9/9**.

Current user authorization permits local W02 commit/merge only after the complete
frozen candidate receives a fresh independent Astra `Yes/Merge`. W03 starts only
after that merge; the new W03 authorization is recorded in the root execution log.

Final HTTP command `npm.cmd run test:e2e -- --label w02-final-http-fixed --runInBand`
exited **0**: **93/93**, zero failures/skips/startup failures; exact owned target
removed. Artifact:
`test/.artifacts/w02-final-http-fixed-8bf14ba937530fad235b90cdb1af5ec1/`.
All W02 synthetic verification gates are now executed. Exact-diff independent
review remains the commit gate; repository-wide inherited lint remains red as
recorded above. This does not claim full-pilot readiness.

## Independent review of first frozen candidate

Frozen 30-file diff SHA256
`a1f76c246cc18b90c47b347f9640280a7147965ae325c6331937bacc908683fc`:
Standards reviewer `ses_e63ae44b3ffenZ2qMqb3ax1BkM` found **0 violations/suggestions**.
Spec reviewer `ses_e63adc36dffehpCrliN6EXgoeA` identified four P1 SQL deductions:
unrelated deliveries can prove decision notices; ordinary bilateral loan returns
require staff; immutable admission invitation binding blocks authorized phone
changes; lost-phone credential setup still requires registered-phone control.
Reports remain in the external frozen candidate directory, `standards.md` and
`spec.md`. No independent Judge approval has occurred.

Astra `ses_e63a1fd25ffebaxxxqkC5EatPt` is reproducing/fixing those cases through
SQL regressions and new forward migration(s). The already-applied expansion
`20261102120000_w02_expansion` remains byte-for-byte immutable. Verification now
discovers and hashes the full W02 chain, includes correction SQL in rollback
preflight, and verifies every applied checksum after deploy/recovery. Final
counts/approval will be appended only after execution and a new frozen review.

Fresh independent Judge `ses_e639e7982ffePUiVnb3qYhvhcQ` subsequently returned
verbatim **No/Merge**, independently confirming all four P1 findings on the
first frozen candidate and verifying all snapshot hashes. Actual route:
`agentrouter/gpt-6-astra`. Verdict retained externally as `judge-v1.md` and quoted
in the root execution log. No commit/merge occurred; corrective implementation
continues in its separate Astra context, with new review required afterward.

## Repair worker failure and lead resumption

Repair worker `ses_e63a1fd25ffebaxxxqkC5EatPt` ended with `ConnectionRefused` after
saving additional fixes. Lead Astra resumed directly. Last persisted rollback-only
result was **385/387**, with initial activation and expired recovery reauthorization
failing; saved fixes for both still require execution. Cleanup and rollback are
confirmed. New `20261102131544_w02_spec_contracts` is still unapplied; init, lock,
and applied expansion hashes match. Detailed chronology: `W02_SPEC_FIXES.md`.
The authoritative verdict remains **No/Merge**; no W02 commit or W03 work exists.

## Corrected chain: final deployment and regression ledger

Lead resumed preflight: **388/388**, exit **0**, rollback/cleanup confirmed;
artifact `w02-spec-lead-resume-ee7868ac11129947d65203272bbd22f5`.
Full `node test/run-owned.cjs w02-verify --label w02-spec-final-full`: exit **0**;
artifact `w02-spec-final-full-bd6de6a4cae6ef0416ca6614fa3a03ed/w02-results.json`
under `backend/test/.artifacts/`, started **2026-11-02T14:27:51.787Z**.

- **388/388** SQL contracts on each empty, synthetic-legacy and restored/forward
  target, zero failures/skips. All deploy/redeploy commands, validation, generation
  and drift **0**; every migration checksum verified on all three targets.
- **18/18** rows across **10/10** original tables preserved; quarantine **22/22**
  each legacy/recovery. Repeatable inventory/dry-run preserved the complete graph,
  **36** read-only queries per target, zero writes. Real dump **26,630 bytes**,
  dump/restore **0/0**, fingerprint equality, forward recovery **0**.
- All three exact owned containers removed, children closed.
- Applied correction `20261102131544_w02_spec_contracts`: **32,977 bytes**, SHA256
  `aa1bd046cb6bbce12e22e98274e1fbaf6dd290fc5e4788abe0298e23f65469de`.
  Both W02 migrations are now immutable; original init/lock hashes still match.
- Final guards **83/83**, unit **10/10**, build **0**, dedicated test typecheck
  **0**, `git diff --check` **0**. Non-fixing source lint **1**, inherited
  **71 errors/12 warnings**, candidate **0/0**; evidence `w02-spec-lint-source.json`.

The four original P1 repros and follow-up boundaries are now green on actually
deployed SQL. Correction details and red/green chronology are in `W02_SPEC_FIXES.md`.
New exact-diff independent review remains required before commit/merge.

Final corrected-chain HTTP command `npm.cmd run test:e2e -- --label
w02-spec-final-http --runInBand` exited **0**, **93/93**, zero failures/skips/startup
failures. Exact owned container removed. Artifact:
`backend/test/.artifacts/w02-spec-final-http-b938d5712ac231975ee665356ed3588d/`.

## Remaining-path corrections: final tested ledger

The second candidate's independent Spec found one P1 (independent actual return
before bilateral start) and two P2s (revoked historical curator cancellation,
closed decision/appeal retention). Judge/repair launches failed on circuit breaker;
a later retention worker saved draft/tests before rate-limit failure. Lead finished
real red/green correction; detailed evidence in `W02_REMAINING_PATHS.md` and
retention interface/authorization in `W02_RETENTION_DESIGN.md`.

Final full run `w02-remaining-final-full`, **2026-11-02T15:50:50.725Z**, exit **0**:
- **487/487** SQL contracts on each empty/legacy/restored-forward target, zero skips.
- Validate/generate/drift, actual deploy/redeploy and dump/restore/forward **0**;
  **26,631-byte** real dump; exact checksums for all five migrations on all targets.
- **18/18** original rows, **10/10** original tables; quarantine **22/22** each
  legacy/recovery; whole-graph-preserving read-only inventory **36** queries each.
- All three proven containers removed and children closed.
- Applied immutable `20261102151308_w02_remaining_paths`: **14,211 bytes**, SHA256
  `5d9da1b8b8a217333d39f9fd43a94abce448219c02db059ed4a71b7de1c2bf58`.
- Applied immutable `20261102154930_w02_history_retention`: **26,821 bytes**, SHA256
  `e7d98df7380c37dd3c0e10eeab55d87bed4fc08ce2d83f11f53b4aaac4599445`.
- Existing applied init/lock/expansion/first correction unchanged. Four W02
  migration files now immutable; further changes require later forward SQL.

Full artifact `backend/test/.artifacts/w02-remaining-final-full-024ca853340aa44b4b265857db25469a/w02-results.json`.
Requested final HTTP **93/93**, exit **0**, zero failures/skips/startup failures,
exact cleanup: `w02-remaining-final-http-33379fbad6671f8fa465315dd649d8d4`.
Guards **83/83**, unit **10/10**, build/test typecheck/diff check **0**. Non-fixing
source lint **1**, inherited **71/12**, candidate **0/0** (`w02-remaining-lint-source.json`).

Routing supersedes all-Astra: available primary `opencode-go/glm-5.3`, immediate
fallback `agentrouter/gpt-6.1-sol`; `opencode-pro/kimi-3` was not in the catalog.
Fresh independent review/Judge must approve these exact tested bytes. Prior
**No/Merge** is the latest completed Judge verdict. No W02 commit/merge yet;
W03 backend/web starts only after the approved merge. Existing Local Markdown
tracker, canonical labels and single-context skill setup are retained.

## Final P2 return-proof repair — strict Sol, actual final ledger

This section supersedes prior routing and counts. Actual implementation route:
**agentrouter/gpt-6.1-sol**, **GPT-6.1 Sol**,
session `ses_e619440baffeqFtfaYlJ5whSwm`, sole W02 source editor. Prior GLM worker
`ses_e62dbb99effe32PDLHlcxMa7Q1` failed with `Go usage limit exceeded`; all **39/39**
source hashes still matched frozen v3 at takeover, with no added source paths.
No partial edits were overwritten. Root authority was read, not changed.

Frozen v3 Spec's remaining P2 was valid independent return proof followed by
legitimate recorder-assignment revocation making SATISFIED permanently fail.
New functions-only, manually authored forward migration
`backend/prisma/migrations/20261102224811_w02_return_proof_history/migration.sql`
is **4,085 bytes**, SHA256
`fe68d2f29f9f6ab74bbf9841a5b62e2b5671f56c5c9ec07f30c241b5a6fdc9b0`.
It is now **actually applied and immutable**, just like the four earlier W02
files. No schema/table/dependency/lockfile changes were needed.

Historical validation requires both case-purpose grants no later than proof
recording and revocation absent or strictly later than recording. Current
recorder jurisdiction/role/status and both live assignments remain mandatory for
new INSERT, but do not retroactively invalidate an admitted immutable proof at
satisfaction. The unique immutable proof, exact return/verifier/reference,
speaker/source, retention and ordered lifecycle defenses remain unchanged.
Tests assert no new lifecycle claims or successful completion.

### Actual red/green, commands from worktree backend

- `node test/run-owned.cjs w02-verify --preflight --label w02-revocation-minimized-red`:
  **1**, **487/488**, exact `W02_INDEPENDENT_RETURN_PROOF_REQUIRED` after proof then
  later SUPERVISED_STATEMENT revocation. Artifact:
  `backend/test/.artifacts/w02-revocation-minimized-red-8b73741ead27d16b797bef3465d175ca/w02-results.json`.
- `node test/run-owned.cjs w02-verify --preflight --label w02-revocation-matrix-red`:
  **1**, **506/512**, six exact old-chain failures: each assignment separately,
  both jointly, later jurisdiction revocation, recorder blocking and demotion.
  Artifact: `backend/test/.artifacts/w02-revocation-matrix-red-20f941ba5b01f022ce8e90d7585dad15/w02-results.json`.
- `node test/run-owned.cjs w02-verify --preflight --label w02-revocation-matrix-green`:
  **0**, **512/512**, including before/at-recording revocation rejection, later
  revocation satisfaction, grants-after-recording rejection, equality acceptance,
  and current revoked actor/assignment denial of new proof. Artifact:
  `backend/test/.artifacts/w02-revocation-matrix-green-0c275fde367738c4b746f44829bdd126/w02-results.json`.
  All three preflights rolled back exact DDL/contracts and removed their targets;
  neither red applied or modified the old migration chain.

### Requested final full and HTTP runs

`node test/run-owned.cjs w02-verify --label w02-final-full`, started UTC
**2026-11-02T22:51:11.152Z**, exit **0**:

- **512/512** SQL checks on each actual empty, synthetic legacy and restored-forward
  target, zero failures/skips. All **six** migration checksums verified on all
  targets; actual deploy/redeploy, validate/generate/drift **0**.
- **18/18** original rows across **10/10** tables preserved; quarantine **22/22**
  each legacy/recovery; repeatable whole-graph-preserving read-only inventory/dry-run
  **36** queries per target and **0** planned writes.
- Real in-memory dump **26,618 bytes**, dump/restore **0/0**, matching original and
  restored fingerprints, actual forward recovery **0**. All three proven owned
  containers removed and children closed.
- Artifact: `backend/test/.artifacts/w02-final-full-aa4c5397a5baa426739bf97f3467f2c4/w02-results.json`.

Then exact `npm.cmd run test:e2e -- --label w02-remaining-final-http --runInBand`,
started **2026-11-02T22:53:04.712Z**, exit **0**, **93/93**, zero failures/skips/
startup failures and exact cleanup. Artifact directory:
`backend/test/.artifacts/w02-remaining-final-http-2d285740a3f07406f472895eed2a13c2/`.
Read-only exact-full-ID Docker checks independently confirm **7/7** current
red/green/full/HTTP containers absent; no DB connection or deletion. Artifact:
`backend/test/.artifacts/w02-sol-final-cleanup.json`.

Guards `npm.cmd run test:owned-guards`: **0**, **83/83**. Unit
`npm.cmd test -- --runInBand`: **0**, **10/10**, one suite. Build
`npm.cmd run build`: **0**. Test typecheck
`node node_modules/typescript/bin/tsc --noEmit -p test/tsconfig.json`: **0**.
Non-fixing source/scripts/test TypeScript ESLint excluding runtime artifacts:
**1**, inherited **71 errors/12 warnings**, full W02 candidate **0/0**; safe
artifact `backend/test/.artifacts/w02-sol-final-lint-source.json`.
`git diff --check`: **0**; whole-candidate whitespace inspection checked **40**
files with **0 total / 0 introduced** trailing-whitespace issues. Schema bytes
still match frozen v3; older whitespace notes are historical. Old init/lock/four
W02 raw hashes match **6/6**, untouched root authority hashes **6/6**.

Only four repair paths differ from frozen v3: the new migration above,
`backend/test/owned-db/w02-remaining-contracts.cjs`,
`docs/verification/W02_REMAINING_PATHS.md`, and this handoff. No new verification
document was created. Existing source/root user work, branch `pilot/w02-schema`
and baseline `0471db4315610ac085eed988af67828d6e64c905` are preserved. No delegation,
fixed-model MCP, snapshot edit/freeze, W03/frontend/mobile/dependency/lockfile work,
live DB, stage/commit/merge/push occurred. Lead must inspect/freeze and obtain the
**fresh independent `agentrouter/gpt-6.1-sol` Judge** on these exact bytes. This
worker claims no independent verdict or merge approval; admission remains closed.

## Spec-final three-finding ledger — lead continuation

After the Sol repair worker died on provider quota
(`pre-consume quota failed`) and its continuation on `ConnectionRefused`, the
lead completed the repair directly; fresh independent review/Judge on the exact
candidate bytes remains mandatory and unclaimed.

Old-chain red `node test/run-owned.cjs w02-verify --preflight --label
w02-spec-final-red`: exit **1**; exact signals `W02_RETURN_ACTUAL_CONFIRMATION_REQUIRED`
(amended return), `W02_RETENTION_RETURN_PROOF_PRESERVED` (×2) and
`W02_CURRENT_PURPOSE_ASSIGNMENT_REQUIRED` (×1) plus **13** family-purge
`expectedRejectionMissing` vulnerabilities. Artifact
`w02-spec-final-red-97165330f5d355476ace47d747c1587e`; new migrations were
moved aside for the red and restored with identical SHA256 bytes.

Green `w02-spec-final-green`: exit **0**, **541/541**, rollback **true**, exact
owned target removed. Artifact
`w02-spec-final-green-fffbe1cf62498f090124efa8d3866df4`. The first green attempt
failed with a plpgsql 42703 in the submission-body assignment skip; the lead
restructured it into nested table-guarded checks and reran to green.

Three later forward migrations, all actually deployed in the full run (earlier
nine files remain byte-immutable):
- `20261102234210_w02_evidence_family_retention` (**2,572 bytes**, SHA256
  `a6b2bf972e8a6c89633095fefc19473840950dff0b613cbf266331f64e337e8c`).
- `20261102235310_w02_amended_return_satisfaction` (**5,643 bytes**, SHA256
  `2596337fb9585b6b3e5f43f41dbc1c7f389a584d2f56584729502a0e5c3a0427`).
- `20261102235620_w02_submission_body_retention` (**12,858 bytes**, SHA256
  `04f9f2a2d55c94383ed32d4edc8888f90d39da53a254a7075e9823a3617bf2ef`).

Full `node test/run-owned.cjs w02-verify --label w02-final-full`: exit **0**,
**541/541** SQL contracts on each actual empty, synthetic-legacy and
restored-forward target, zero failures/skips. Validate/generate/drift,
deploy/redeploy and restore/forward **0**; all **nine** migration checksums
match on all three targets. **18/18 rows / 10/10 original tables** preserved,
quarantine **22/22** each legacy/recovery, repeatable read-only inventory
**36** queries per target with the whole graph unchanged. Real in-memory dump
**26,636 bytes**, dump/restore **0/0**. All three proven owned containers
removed with children closed. Artifact
`backend/test/.artifacts/w02-final-full-f95b63ef9f9d090c35a840bf4ec6664b/w02-results.json`.

Requested `npm.cmd run test:e2e -- --label w02-remaining-final-http --runInBand`:
exit **0**, **93/93**, zero failures/skips/startup failures, exact cleanup.
Artifact `w02-remaining-final-http-de2ae1225c6a489439a3c1778fd25a78`.

Guards `npm.cmd run test:owned-guards`: **0**, **83/83**. Unit
`npm.cmd test -- --runInBand`: **0**, **10/10**, one suite. Build
`npm.cmd run build`: **0**. Test typecheck
`node node_modules/typescript/bin/tsc --noEmit -p test/tsconfig.json`: **0**.
Non-fixing TypeScript ESLint excluding runtime artifacts: exit **1**, inherited
**71 errors/12 warnings**, W02 candidate **0/0**; safe counts-only artifact
`backend/test/.artifacts/w02-spec-final-lint-source.json`. `git diff --check`:
**0**. No new freeze yet; lead will capture the final candidate and launch fresh
independent Sol review/Judge on those exact bytes. No commit/merge/push,
W03/frontend/mobile/dependency work, live DB or admission occurred.
