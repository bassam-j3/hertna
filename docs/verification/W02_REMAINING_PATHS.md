# W02 remaining legitimate paths

**Current checkpoint:** the strict Sol-only final P2 repair and actual verification
ledger at the end supersede earlier routing, draft status and pass counts below.

The second frozen candidate (`a1444e330072b32c0ef3afc36fb5611f6218265fd52fa1385f762cd38dbadbb9`)
received independent Spec findings **P1=1, P2=2**. Its 388/388 existing SQL
checks do not establish the uncovered paths. The attempted Judge and repair
worker both failed with `Upstream circuit breaker open, retry later`; neither
returned work. Lead Astra resumed; a fresh Astra worker owns the retention draft.

## Reproduction hypotheses

1. An ACCEPTED held loan with only one HANDOVER cannot record independently
   verified actual return: SATISFIED requires FULFILLMENT, which requires both
   starts. Add a typed supervised return proof without synthetic lifecycle claims.
2. Initiative UPDATE rechecks historical organizer/reviewer authority, preventing
   a currently authorized cancellation after that authority is revoked. Separate
   cancellation-only authorization from historical publication provenance.
3. Unconditional append-only guards prevent retention cleanup of finally closed
   decision/notice/appeal history after 180 days. Provide a narrowly guarded path
   checking expiry, ongoing work, applicable holds, authority and serialization.

Applied immutable files: `20261102120000_w02_expansion` and
`20261102131544_w02_spec_contracts`. Further SQL belongs in later forward files.
Only the W00-owned runner executes PostgreSQL. New reproduction results pending.
W02 remains uncommitted; W03 remains gated on independently approved W02 merge.

## Return/cancellation real red

`node test/run-owned.cjs w02-verify --preflight --label w02-remaining-return-cancel-red`
exited **1**, **390/394** checks. The four failures were the independent-return
probe (`W02_FULFILLMENT_AFTER_BILATERAL_START`), revoked and blocked historical
organizer (`W02_ZONED_CURATOR_SCHEDULE`), and revoked historical reviewer
(`W02_INDEPENDENT_ASSIGNED_INITIATIVE_REVIEWER`). The original 388 checks passed,
including both corrected anonymous tests at `w02_post_pilot_contract`.
Artifact: `backend/test/.artifacts/w02-remaining-return-cancel-red-61a988d1d4d2f1e9983f0e7f48fe414b/w02-results.json`.
Exact DDL and contracts rolled back; only original init deployed, target removed.

Draft forward `20261102151308_w02_remaining_paths` introduces a nullable unique
typed return-obligation link on case submissions and a cancellation-only update
branch. A supervised RETURN_HANDLING proof does not create lifecycle confirmation
rows. No new tables. Draft has not been deployed; new boundary tests pending.

## Return/cancellation iteration

- `w02-remaining-return-cancel-trial`: exit **1**; an SQL alias conflicted with a
  PL/pgSQL record variable (`42702`), and the stale-cancellation probe exposed a
  missing next-version check. Fixed in the still-unapplied draft. Artifact
  `w02-remaining-return-cancel-trial-f621b77a48c3ce38d1ccdc239a54acd1`.
- `w02-remaining-return-cancel-green`: exit **0**, **425/425**, including exact
  statement/obligation/source/assignment/time binding, historical reviewer and
  organizer revocation, current canceller authority, ACTIVE cancellation, stale
  version rejection, and preservation of held lifecycle state. Delayed recording
  can reflect return before case intake; blocked counterpart does not erase return
  handling. Artifact `w02-remaining-return-cancel-green-e6908a3468820a2a73c337c2d6d053bb`.
  Exact DDL/contracts rolled back and owned target removed. A further terminal
  unfulfilled-cancellation return scenario was added afterward; execution pending.

The new migration is still **unapplied**, pending retention integration and full
verification. Existing applied files remain immutable.

## Retention worker interruption

Worker `ses_e633197f8ffeUaADtj3gQdTfN9` ended with `rate_limit_exceeded` (request
`20261102154731456-1-6ae8b093-016d03-59bda2334f8f`). It saved a 412-line external
SQL draft and a 395-line SQL-contract helper, but no final design handoff or
executed DB result. Lead inspected and hooked the helper for the real old-contract
retention reproduction. Draft uses a non-login isolated executor and explicit
function EXECUTE ACL, current admitted Super Admin authorization, serialized
eligibility/hold checks, child-first decision/notice/appeal/notification deletion,
and a protected non-content receipt. New tables/schema changes: none.

## Retention red/green and final applied chain

- `w02-retention-minimized-red`: exit **1**, a genuine 181-day-old finally closed
  case with verified notices, both appeals and independent review failed deletion
  at `W02_APPEND_ONLY_HISTORY`. Terminal unfulfilled-return scenario passed.
  Artifact `w02-retention-minimized-red-9b4f2c509639868bae3cf1bf8cf41fb7`.
- `w02-retention-forward-trial`: exit **0**, **487/487**, exact DDL/contracts
  rolled back and target removed. Artifact
  `w02-retention-forward-trial-58112cd534e9c0281bc0e97816487d9b`.
- Full `node test/run-owned.cjs w02-verify --label w02-remaining-final-full`,
  started **2026-11-02T15:50:50.725Z**, exit **0**: **487/487** SQL contracts on
  each empty, synthetic-legacy and restored/forward database; zero failures/skips.
  Actual deploy/redeploy, validate, generate and drift **0**. All five migration
  checksums match on all three targets. **18/18** rows across **10/10** original
  tables preserved; **22/22** quarantine each legacy/recovery; repeatable read-only
  inventory **36** queries per target, whole graph unchanged. Real dump **26,631
  bytes**, dump/restore **0/0**, restored fingerprints match, forward recovery **0**.
  All three owned containers removed with children closed. Full artifact:
  `backend/test/.artifacts/w02-remaining-final-full-024ca853340aa44b4b265857db25469a/w02-results.json`.

Newly **actually applied and immutable** forward SQL:
- `20261102151308_w02_remaining_paths`: **14,211 bytes**, SHA256
  `5d9da1b8b8a217333d39f9fd43a94abce448219c02db059ed4a71b7de1c2bf58`.
- `20261102154930_w02_history_retention`: **26,821 bytes**, SHA256
  `e7d98df7380c37dd3c0e10eeab55d87bed4fc08ce2d83f11f53b4aaac4599445`.

All earlier unapplied statements above describe historical checkpoints. Any new
SQL correction requires a later forward migration.

Requested final HTTP `npm.cmd run test:e2e -- --label w02-remaining-final-http
--runInBand`: **0**, **93/93**, zero failures/skips/startup failures, exact cleanup.
Artifact `w02-remaining-final-http-33379fbad6671f8fa465315dd649d8d4`.
Guards **83/83**, unit **10/10**, build/test typecheck/diff check **0**. Source lint
**1**, inherited **71 errors/12 warnings**; candidate **0/0**. Historical routing:
primary `opencode-go/glm-5.3` (available), immediate failure fallback
`agentrouter/gpt-6.1-sol`; fresh independent Judge required before commit/merge.

## Final P2 repair — strict Sol route, current tested ledger

Actual repair model **GPT-6.1 Sol**, provider **agentrouter**, model ID
**gpt-6.1-sol**, session `ses_e619440baffeqFtfaYlJ5whSwm`. Current implementation
and fresh independent Judge routing is **only `agentrouter/gpt-6.1-sol`**; no
delegation, fallback or fixed-model MCP was used in this repair. Prior GLM worker
`ses_e62dbb99effe32PDLHlcxMa7Q1` failed with `Go usage limit exceeded`. At takeover,
all **39/39** source hashes matched the immutable v3 snapshot and no extra source
path existed, so there were no partial worker edits to discard. V3 Spec's one P2
was the valid proof -> later assignment revocation -> SATISFIED dead-end.

New manually authored, functions-only forward migration:
`backend/prisma/migrations/20261102224811_w02_return_proof_history/migration.sql`,
**4,085 bytes**, SHA256
`fe68d2f29f9f6ab74bbf9841a5b62e2b5671f56c5c9ec07f30c241b5a6fdc9b0`.
It was actually deployed in the final full run and is now **immutable**. Both
SUPERVISED_STATEMENT and RETURN_HANDLING assignments require
`grantedAt <= recordedAt` and `(revokedAt IS NULL OR revokedAt > recordedAt)`
when satisfying a return from its admitted immutable proof. Current recorder
jurisdiction/status/role and both live purpose assignments are checked at new
proof INSERT, not retroactively at satisfaction. The existing unique proof,
source/speaker/exact-field, UPDATE/DELETE and ordered lifecycle guards remain.
No schema/table, invented statement, completion, consent or legacy fact is added.

### Executed red/green at the real W00-owned SQL seam

All database commands below ran serially in the W02 worktree's `backend/`;
timestamps UTC. Independent non-DB checks also ran from `backend/`.

- `node test/run-owned.cjs w02-verify --preflight --label w02-revocation-minimized-red`:
  **1**, **487/488**, one exact `W02_INDEPENDENT_RETURN_PROOF_REQUIRED` failure
  after valid proof insertion and later SUPERVISED_STATEMENT revocation. Artifact:
  `backend/test/.artifacts/w02-revocation-minimized-red-8b73741ead27d16b797bef3465d175ca/w02-results.json`.
- `node test/run-owned.cjs w02-verify --preflight --label w02-revocation-matrix-red`:
  **1**, **506/512**, six exact failures: each case assignment separately, both
  jointly, and later recorder jurisdiction revocation, blocking and demotion.
  Artifact: `backend/test/.artifacts/w02-revocation-matrix-red-20f941ba5b01f022ce8e90d7585dad15/w02-results.json`.
  Both reds exercised the unchanged old five-migration chain; DDL/contracts
  rolled back and their owned targets were removed.
- `node test/run-owned.cjs w02-verify --preflight --label w02-revocation-matrix-green`:
  **0**, **512/512**, zero failures/skips; exact DDL/contracts rolled back and
  target removed. Artifact:
  `backend/test/.artifacts/w02-revocation-matrix-green-0c275fde367738c4b746f44829bdd126/w02-results.json`.
  Tests reject before/at-recording revocations, grants after recording, revoked
  current authority and new proof through already-revoked assignments even when
  revocation was after its claimed recording time. Grants exactly at recording
  remain valid. Later-revocation satisfaction preserves the same proof and the
  held ACCEPTED version-3 exchange, one HANDOVER, no FULFILLMENT/completion and
  MATCHED request.

### Requested final full and HTTP verification

- `node test/run-owned.cjs w02-verify --label w02-final-full`, started
  **2026-11-02T22:51:11.152Z**: **0**, **512/512** SQL contracts on each actual
  empty-deployed, synthetic-legacy-upgraded and restored/forward-deployed target;
  zero failures/skips. Validate/generate/drift and actual deploy/redeploy **0**.
  All **six** migration checksums match on all three targets. **18/18** original
  rows across **10/10** tables preserved; quarantine **22/22** each legacy/recovery;
  repeatable read-only inventory/dry-run **36** queries per target, **0** planned
  writes and whole graph unchanged. Real in-memory dump **26,618 bytes**,
  dump/restore **0/0**, restored fingerprints equal, forward recovery **0**.
  All three owned containers removed, ownership proved and children closed.
  Artifact: `backend/test/.artifacts/w02-final-full-aa4c5397a5baa426739bf97f3467f2c4/w02-results.json`.
- Then exact `npm.cmd run test:e2e -- --label w02-remaining-final-http --runInBand`,
  started **2026-11-02T22:53:04.712Z**: **0**, **93/93**, zero failures/skips/startup
  failures; owned target removed and children closed. Artifact directory:
  `backend/test/.artifacts/w02-remaining-final-http-2d285740a3f07406f472895eed2a13c2/`.
- Read-only Docker queries by the exact persisted full IDs independently found
  **7/7** red/green/full/HTTP containers absent; no DB connection or deletion.
  Artifact: `backend/test/.artifacts/w02-sol-final-cleanup.json`.

### Non-DB checks and handoff limits

`npm.cmd run test:owned-guards`: **0**, **83/83**. `npm.cmd test -- --runInBand`:
**0**, **10/10**, one suite; expected static UPLOAD_FAILED probes only.
`npm.cmd run build` and
`node node_modules/typescript/bin/tsc --noEmit -p test/tsconfig.json`: **0**.
Non-fixing source/scripts/test TypeScript ESLint excluding runtime artifacts:
**1**, inherited **71 errors/12 warnings**, complete W02 candidate **0/0**.
Safe count/rule/location-only artifact:
`backend/test/.artifacts/w02-sol-final-lint-source.json`. `git diff --check`: **0**;
whole-candidate whitespace inspection checked **40** files and found **0 total /
0 introduced** trailing-whitespace issues. The schema still matches frozen v3;
earlier whitespace notes describe historical bytes. Original init, lock and four
applied W02 hashes match **6/6**; untouched root authority documents match **6/6**.

This repair changes only the new forward SQL, existing
`backend/test/owned-db/w02-remaining-contracts.cjs`, and the two existing W02
remaining-path/schema-handoff ledgers. W02 stays uncommitted on `pilot/w02-schema`
at baseline `0471db4315610ac085eed988af67828d6e64c905`. No root/source user work was
discarded; no new verification document, W03/frontend/mobile/dependency/lockfile
work, live DB, commit/merge/push, snapshot edit or freeze occurred. Lead owns
inspection/freezing and a **fresh independent Sol Judge** on these exact bytes;
no new Judge verdict is claimed here. Prior No/Merge remains historical authority
until superseded by that independent review. Admission remains closed.

## Spec-final three findings — lead continuation after provider failures

Fresh Sol Spec `ses_e61764abfffeBEZC5fWjP8GxPp` and Standards
`ses_e6176e9ebffeEOeiV8qfCMNNl6` found **1 P1 / 2 P2** against frozen
`9ce784b844ad...`: family-wide hold/eligibility for derived evidence, ordinary
return after accepted loan amendments, and expired submission body minimization.
Sol repair `ses_e61615e73ffe2LGqPjBe8NIgtW` left partial drafts before a provider
quota error; its continuation `ses_e60f1c01affeF2K1RUP4xR0POm` died on
`ConnectionRefused`. Lead resumed directly, preserving the drafts and reproducing
every finding at the real owned SQL seam.

Old-chain red `node test/run-owned.cjs w02-verify --preflight --label
w02-spec-final-red`: exit **1**; `W02_RETURN_ACTUAL_CONFIRMATION_REQUIRED` for the
amendment case, `W02_RETENTION_RETURN_PROOF_PRESERVED` twice and
`W02_CURRENT_PURPOSE_ASSIGNMENT_REQUIRED` once for the minimization cases, and
**13** family-purge `expectedRejectionMissing` vulnerabilities. Artifact
`backend/test/.artifacts/w02-spec-final-red-97165330f5d355476ace47d747c1587e`;
target removed. The new migrations were moved out for the red and restored with
byte-identical SHA256 hashes afterward.

Three later forward migrations (all earlier applied SQL immutable):
- `20261102234210_w02_evidence_family_retention`: **2,572 bytes**, SHA256
  `a6b2bf972e8a6c89633095fefc19473840950dff0b613cbf266331f64e337e8c`.
  Receipt-backed tombstones of any family member (original/derived/redacted)
  inherit the family's committed holds, final-closure 30-day clock and
  outstanding-work reservations under the existing scope-lock order; DELETE rows
  pass through untouched.
- `20261102235310_w02_amended_return_satisfaction`: **5,643 bytes**, SHA256
  `2596337fb9585b6b3e5f43f41dbc1c7f389a584d2f56584729502a0e5c3a0427`.
  An actual bilateral SELF FULFILLMENT recorded under a later version that was
  bilaterally acknowledged before the statement truthfully satisfies an earlier
  OPEN obligation of the same loan; never-accepted versions are rejected and the
  independent supervised path is unchanged.
- `20261102235620_w02_submission_body_retention`: **12,858 bytes**, SHA256
  `04f9f2a2d55c94383ed32d4edc8888f90d39da53a254a7075e9823a3617bf2ef`.
  Content minimization of eligible expired submissions no longer requires the
  historical recorder's assignment to remain current; a satisfied typed return
  proof may clear its protected body/key after final closure + 30 days with no
  active holds while its proof metadata and immutable satisfaction history stay.

First green preflight exposed a plpgsql undefined-column (42703) in the
assignment skip; the lead restructured it into nested table-guarded checks.
Green `w02-spec-final-green`: exit **0**, **541/541**, rollback **true**, exact
owned target removed. Artifact
`backend/test/.artifacts/w02-spec-final-green-fffbe1cf62498f090124efa8d3866df4`.
Full three-target run and requested HTTP regressions in progress; results are
appended only after actual execution.

Full `w02-final-full`: exit **0**, **541/541 SQL contracts on each empty,
legacy and restored-forward target**; all nine migration checksums match;
**18/18 rows / 10/10 tables** preserved, quarantine **22/22**, read-only
inventory **36 queries each with the whole graph unchanged**, actual dump
**26,636 bytes** with restore/forward **0**, all three owned containers removed.
Artifact `backend/test/.artifacts/w02-final-full-f95b63ef9f9d090c35a840bf4ec6664b/w02-results.json`.
Requested HTTP `w02-remaining-final-http`: exit **0**, **93/93**, zero
failures/skips/startup failures, exact cleanup (artifact
`w02-remaining-final-http-de2ae1225c6a489439a3c1778fd25a78`). Guards **83/83**,
unit **10/10**, build and test typecheck **0**; non-fixing lint inherited
**71/12**, candidate **0/0**; `git diff --check` **0**. All evidence above is
actual execution output; no freeze or independent verdict is claimed yet.
