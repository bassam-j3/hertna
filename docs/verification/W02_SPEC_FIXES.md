# W02 SPEC P1 forward corrections

Owner: GPT-6 Astra (`agentrouter/gpt-6-astra`), implementation worker
`ses_e63a1fd25ffebaxxxqkC5EatPt`, ALLASTRA user override. Sole worktree:
`C:/Users/bassam/AppData/Local/Temp/opencode/haretna-w02-schema`,
branch `pilot/w02-schema`. No delegated model or subagent.

Read authority from the primary worktree: `AGENTS.md`,
`docs/agents/domain.md`, `CONTEXT.md`, `docs/PILOT_SPEC.md` sections 3/5/6/9,
`docs/PILOT_DECISIONS.md` A1-A40, and W02 implementation plan. Review input:
`C:/Users/bassam/AppData/Local/Temp/opencode/w02-review-20261102125157617-a1f76c246cc1/spec.md`.

## Ownership and applied-state boundary

Implementation owns new forward SQL, `backend/test/owned-db/w02-contracts.cjs`,
focused `backend/test/owned-db/w02-spec-contracts.cjs`, and this evidence file.
Lead owns runner/verification discovery, handoff and final frozen review.
All DB operations use `node test/run-owned.cjs w02-verify` from `backend/`,
serially on nonce-proven W00 disposable PostgreSQL. The helper has no independent
connection/CLI/environment entry. Evidence contains synthetic counts/static errors.

Already applied and immutable:
`20261102120000_w02_expansion`, 155,860 bytes, SHA-256
`14580eb20d3f03dc42126f9f1a4bc5d95a88932171c2695dc402c1e9c15fd2ca`.
Historical init and migration lock are also immutable.

## Reproduction phase

Before any SQL edit, independent isolated probes exercise all four findings on
actual PostgreSQL. A probe failure counts in the suite; isolation merely allows
the other findings to run. Existing prerequisite and rejection assertions retain
their behavior. Every successful isolated probe also flushes deferred constraints.

### Actual baseline red — 2026-11-02T13:12:51.910Z

`node test/run-owned.cjs w02-verify --label w02-spec-red`: exit **1**,
**304/311 passed, 7 failed, 0 skipped**. Schema validation and actual deploy
exited 0; only original init + immutable expansion were applied. All original
299 checks passed. Nonce-owned target validated, children closed, container
removed. Artifact:
`backend/test/.artifacts/w02-spec-red-8b0f16a3f0e8699c2c5aca3c77835d97/w02-results.json`.

- P1.1 single notice INSERT accepted an unrelated account delivery. The full
  two-delivery probe actually reached CLOSED for a decision created at the
  current transaction time. Both expected rejections were missing.
- P1.2 the single obligation UPDATE and complete ordinary loan path each failed
  with SQLSTATE `23514`, `W02_RETURN_EXPLICIT_VERIFIER`.
- P1.3 all authorization, proof/setup/case consumption and session revocation
  writes succeeded; the current-phone UPDATE alone failed with `23514`,
  `W02_ADMISSION_PROVENANCE_REQUIRED`.
- P1.4 the setup INSERT with no challenge, and the full password-reset path,
  each failed with `23514`, `W02_SETUP_VERIFIED_PROOF_BINDING`.

The scenarios are transaction-relative, fixed-offset synthetic fixtures. Single
row minimizations and complete symptom probes agree. No SQL was edited before
this actual PostgreSQL run. An independent raw-file SHA-256 check still matched
the immutable expansion checksum above.

## Ranked falsifiable hypotheses (recorded before SQL edits)

P1.1:
1. Notice validation omits exact decision-event binding: requiring the delivery's
   immutable DECISION_NOTICE/DECISION ID, CASE_REVIEW purpose and exact version
   should reject account alerts while preserving genuine decision notices.
2. Ordering alone is missing: requiring notice time >= decision time would stop
   old alerts but still accept a fresh unrelated event (separate negative probe).
3. Delivery uniqueness is missing: same-delivery replay would succeed. Existing
   unique delivery linkage predicts this is already rejected, independently of 1.

P1.2:
1. The universal staff predicate is the blocker: a bilateral SELF branch tied to
   the obligation's actual accepted-version confirmations should permit return.
2. Bilateral or ordered start evidence is incomplete: the existing second
   confirmation/ACTIVE writes would have failed. They succeeded in the fixture.
3. The independent obligation is incompatible with completion: completion would
   still fail after a truthful ordinary return. The full lifecycle probe tests it.

P1.3:
1. Historical invitation phone is incorrectly treated as current identity:
   retaining immutable origin but validating new consumed phone-change lineage
   should permit the already-authorized update.
2. Proof consumption is incomplete: removing the user update would still fail.
   The observed error is instead exactly the final admission trigger.
3. Session/version invariants are the blocker: the valid revoked-session/version
   path would remain red after separating origin. Add unrevoked/mismatched-version
   negatives to ensure any green does not merely bypass those requirements.

P1.4:
1. Setup universally requires phone proof: a narrowly case-bound LOST_PHONE branch
   should accept authorized in-person/independent witness proof without challenge.
2. The supplied witness is invalid: even the authorized case would fail. Its
   current actor and original verified admission are real fixture rows; test
   unauthorized/foreign/unverified/self/fabricated witness variants separately.
3. RECOVERY purpose/account binding forces old-phone control: preserve number as
   subject metadata, remove only the challenge requirement for exact lost cases,
   and prove REGISTERED_PHONE and PHONE_CHANGE still require their phone proofs.

Forward migration reserved once at UTC **2026-11-02T13:15:44Z**:
`20261102131544_w02_spec_contracts`. Iteration uses rollback-only `--preflight`;
the new migration remains unapplied until its final full verification deployment.

## Expanded red and rollback-only iteration

- `node test/run-owned.cjs w02-verify --label w02-spec-minimized-red`: exit **1**;
  the original four minimized failures repeated. Fresh unrelated events, wrong
  decision/type/purpose, early supervised notices, unrevoked sessions and forged
  recovery authority also failed their rejection contracts. Artifact:
  `backend/test/.artifacts/w02-spec-minimized-red-593e0587158eb408f529561f3c94f773/w02-results.json`.
  Only init + expansion were actually deployed; exact owned target removed.
- `node test/run-owned.cjs w02-verify --preflight --label w02-spec-forward-trial`:
  exit **1**, original positive APP notice rejected by the draft proof predicate.
  `--label w02-spec-notice-order-probe` repeated this through the same owned entry;
  boolean-only instrumentation isolated a newly added legacy Notification
  `createdAt` comparison. That historical column is timestamp-without-time-zone;
  it is not the verified decision clock. Removed that unsupported comparison;
  kept all ordering on decision/outbox/delivery/notice timestamptz fields and exact
  recipient/notification/event linkage. No timestamps/rows/secrets were logged.
  Temporary `[DEBUG-w02-notice]` instrumentation was removed.
  Artifacts: `w02-spec-forward-trial-8e731115cb36075e6ef82d1700c2bc87` and
  `w02-spec-notice-order-probe-bc2a6c6052db4fbd0a2e666211a5a236` under
  `backend/test/.artifacts/`.
- `node test/run-owned.cjs w02-verify --preflight --label w02-spec-forward-contracts`:
  exit **0**, **374/374**, 0 skips; exact DDL and contract transactions rolled back,
  enum-only disposable fixture setup as recorded by the lead-owned preflight.
  Artifact: `backend/test/.artifacts/w02-spec-forward-contracts-9d846c4e86d1849a1a39d141df2249a1/w02-results.json`.

The four principal hypotheses are confirmed by real red-to-green behavior. No
schema field or table shape change is needed: decision aggregate IDs already
bind immutable cases; return confirmation IDs/reference bind actual speakers;
consumed recovery/setup versions provide the phone/reset lineage.

### Boundary follow-up, still unapplied

Two unresolved boundary concerns warranted additional minimized probes before
deployment. `node test/run-owned.cjs w02-verify --preflight --label w02-spec-lineage-minimized-red`
exited **1**, **374/376**, 2 missing expected rejections, 0 skips:

- A participant promoted to staff took the staff return predicate with only
  their own statement. Ranked causes: staff predicate lacks participant exclusion;
  missing bilateral evidence; wrongly linked confirmation. The exact SQL fixture
  binds the one valid obligor confirmation, isolating the first cause. Staff
  verification now requires a nonparticipant; participating staff use SELF rules.
- A null-subject invitation/proof/setup plus staged origin fields on an unadmitted
  account allowed admission with another phone. Ranked causes: trusting field
  presence as prior admission; missing original proof; stale version. The fixture
  contains real consumed original proof and an explicit phone mismatch, isolating
  the first cause. Origin establishment now requires actual ADMITTED activation
  with the full original phone/neighborhood/proof checks; later revocation retains
  that immutable origin rather than reverting to an unadmitted staging state.

Artifact: `backend/test/.artifacts/w02-spec-lineage-minimized-red-0f0010b60197c383bc109d26fad66adb/w02-results.json`.
All iteration targets were ownership-proven, children closed, exact containers
removed. The new forward SQL has **not** been actually deployed at this checkpoint.

### Final focused coverage before deployment

`node test/run-owned.cjs w02-verify --preflight --label w02-spec-boundaries-fixed`
exited **0**, **376/376**, 0 skips. Both preceding boundary fixes passed. Exact DDL
and contracts rolled back; ownership validated, children closed, container removed.
Artifact: `backend/test/.artifacts/w02-spec-boundaries-fixed-96fede465ffeb5229c52799507bdc7b5/w02-results.json`.

Added focused coverage for claimant-chosen initial activation, blocked supervised
return under case hold, and lost-phone expiry/attempts/revocation/replay. The
supervised return records the actual obligor as speaker, retains ACTIVE plus hold,
and does not manufacture bilateral fulfillment or successful completion.

`node test/run-owned.cjs w02-verify --preflight --label w02-spec-final-boundary-red`
exited **1**, **385/387**, 2 failures, 0 skips. Artifact:
`backend/test/.artifacts/w02-spec-final-boundary-red-ed90e799935b5758e5df6b7cad94c466/w02-results.json`.
SQL was unchanged from the 376-check green when these probes ran.

Ranked falsifiable hypotheses, before the next SQL edit:

- Initial activation: (1) the newly added recovery-only password gate also catches
  first admission; an exception limited to fully consumed original activation
  proof should restore claimant choice. (2) Version mismatch would still reject
  the same exact old-version proof with the next auth version. (3) Incomplete
  admission proof would fail before the credential-change guard. The real probe
  reaches the final user UPDATE and reports `W02_CREDENTIAL_CHANGE_LINEAGE_REQUIRED`.
- Expired recovery: (1) terminal-state checks omit EXPIRED, so adding that state
  barrier should reject the two-update minimization. (2) Consumption replay would
  require a consumed case/setup, which this probe has neither of. (3) Ordering
  gaps would require changing times, which this probe does not do. An authorized
  case currently accepts EXPIRED then AUTHORIZED with every proof/time unchanged.

The candidate is still unapplied. The existing expiry, exhausted-attempt, revoked
setup, next-version replay and supervised-return checks all passed in this run.

## Direct lead takeover after worker connection failure

Worker `ses_e63a1fd25ffebaxxxqkC5EatPt` terminated with
`ConnectionRefused: Unable to connect. Is the computer able to access the url?`.
Lead GPT-6 Astra (`agentrouter/gpt-6-astra`) resumed the saved implementation.
The last persisted 385/387 preflight confirms DDL/contract rollback, ownership
validation, closed children and exact container removal. Only the original init
was deployed in that run. Correction `20261102131544_w02_spec_contracts` remains
unapplied. Saved SQL includes initial-activation and terminal EXPIRED/REVOKED fixes
after that red run; their success is not yet established.

Takeover SHA256s: original init
`fa6f6ec633634aab5f48b66710c058228c1584613d880da133dda19594cdc5e8`, lock
`bc487c02c71ad9cae8694647129e3ea7f32b1fe7007d0a6ced064e51022cd3fb`, applied expansion
`14580eb20d3f03dc42126f9f1a4bc5d95a88932171c2695dc402c1e9c15fd2ca` (155,860 bytes),
unapplied correction `aa1bd046cb6bbce12e22e98274e1fbaf6dd290fc5e4788abe0298e23f65469de`
(32,977 bytes). Existing migration bytes remain exact.

## Final correction verification and applied boundary

`node test/run-owned.cjs w02-verify --preflight --label w02-spec-lead-resume`
exited **0**, **388/388**, zero failures/skips. Both saved fixes and the added
initial-activation auth-version rejection passed. Exact DDL/contracts rolled back;
owned target removed. Artifact:
`backend/test/.artifacts/w02-spec-lead-resume-ee7868ac11129947d65203272bbd22f5/w02-results.json`.

At **2026-11-02T14:27:51.787Z**, full command
`node test/run-owned.cjs w02-verify --label w02-spec-final-full` exited **0**.
Artifact:
`backend/test/.artifacts/w02-spec-final-full-bd6de6a4cae6ef0416ca6614fa3a03ed/w02-results.json`.

- Actual empty deployment/redeployment, synthetic-legacy upgrade and restored
  forward deployment all **0**; all three paths verified exact checksums for
  `20261027065603_init`, `20261102120000_w02_expansion`, and
  `20261102131544_w02_spec_contracts`.
- **388/388** SQL contracts on **each** empty, legacy and recovery target, zero
  failures/skips; deferred constraints flushed. Validation/generation/drift **0**.
- Original rows preserved **18/18**, original tables **10/10**. Legacy and recovery
  quarantine **22/22** each. Repeatable inventory/dry-run: whole graph unchanged,
  **36** PostgreSQL-confirmed read-only queries per target, zero planned writes.
- Real `pg_dump` **0**, **26,630 bytes** in memory; separate-container `pg_restore`
  **0**, matching fingerprints and forward recovery **0**. All three proven
  containers removed and children closed.

The correction is now **actually applied and immutable**, SHA256
`aa1bd046cb6bbce12e22e98274e1fbaf6dd290fc5e4788abe0298e23f65469de`, **32,977 bytes**.
Future defects require another forward migration. Earlier unapplied statements
above are historical checkpoints, superseded by this deployment.
