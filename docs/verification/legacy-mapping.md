# W02 legacy mapping — structural expansion, operator mappings pending

No live/pilot database was accessed. No application seed or backfill was run.
There is no accepted operator mapping. Actual legacy row counts are **unknown**.
Disposable PostgreSQL verification uses explicitly synthetic data, including
deliberate legacy anomalies; its counts are not a production inventory.

## Inspected storage risks

- Legacy `users.userType/status` are strings; `admin` is not proof of an approved
  `super_admin`. No role promotion or assignment is inferred.
- Raw nullable unique phone strings do not resolve normalized-phone collisions.
  Explicit normalization review/operator mapping remains required.
- Legacy city/neighborhood defaults and nullable personal coordinates do not
  establish canonical geography. Missing canonical data remains unknown.
- Nullable exchange post links, borrower/lender columns, old required dates,
  unilateral status and absent bilateral evidence do not establish assistance
  kind, verified completion or return. They are not converted.
- Multiple historical live winners/applications and ratings lacking eligible
  exchange proof require an anomaly inventory, not arbitrary uniqueness cleanup.
- Legacy image/avatar/venue strings do not establish provider/key/visibility,
  private access authority or venue-sharing consent.
- Legacy initiative ACTIVE/COMPLETED and memberships do not prove independent
  publication review, material revision, attendance or successful completion.
- The existing `backend/seed.ts` contains demo legacy role/geography/status writes;
  it was inspected statically, not executed or edited. `backend/seed.js` is absent
  in this checkout. A seed is not a reviewed legacy-data mapping.

## Expansion and immutable quarantine

`20261102120000_w02_expansion` expands all Section 9 entities. It was generated
non-interactively in the forward direction from the deployed owned original DB,
then augmented with SQL constraints, triggers and transaction boundaries. Exact
raw generation and applied SQL hashes are in [W02_SCHEMA_HANDOFF.md](W02_SCHEMA_HANDOFF.md).
Historical migrations and borrower/lender storage columns remain intact.

The migration captures all historical IDs across the ten original tables in
`legacy_quarantine`. Rows are immutable, including historical child records.
The six eligibility-bearing tables also receive `legacyFrozen=true`; only those
migration-captured IDs receive constraint exemptions. Callers cannot mint/clear
the marker, replace captured IDs, or truncate protected history. Partial unique
indexes exclude frozen history while enforcing valid new compatibility and pilot
writes. Replacement historical FKs are `NOT VALID`: old orphan values survive,
new references are checked. There is no blanket constraint-disable runtime path.

New canonical/provenance fields stay NULL on unmapped history. Existing role,
phone, geography, unilateral completion, synthetic trust/help and public-URL
values remain unchanged as historical facts, not pilot eligibility. No old offer
is converted to a request. `recordContract=QUARANTINED` is never admission,
consent, verified completion, or reputation authorization.

## Synthetic upgrade coverage

The owned fixture includes two colliding phone formats, an unmapped `admin`,
default geography and invalid coordinate, a legacy offer, duplicate live winners,
an orphan exchange/participant reference, a null-post/self exchange, duplicate
and out-of-range/unverified ratings, an orphan rating, an old public upload URL,
and a completed initiative with zero capacity and no review/attendance proof.
It also includes original notifications, favorites, alerts, and support intake.

The first actual upgrade preserved **18 rows across all 10 original tables**
using exact original-column fingerprints, with **22/22** quarantine checks.
The final full run passed inventory repeatability with whole-graph no-write
checks, real backup/restore and forward recovery, **299/299** SQL contracts on
each of the three targets, and **93/93** W00 HTTP regressions. Commands and
artifacts are in the handoff. This is synthetic evidence, not approval of specific
operator mappings.

After the independent review's four P1 findings, correction
`20261102131544_w02_spec_contracts` was actually deployed and the complete chain
reverified: **388/388** SQL contracts on each empty/legacy/restored target,
**22/22** quarantine per legacy/restored target, **18/18** original rows preserved,
and final W00 HTTP **93/93**. Updated evidence is in `W02_SCHEMA_HANDOFF.md` and
`W02_SPEC_FIXES.md`; both applied W02 SQL files are immutable.

## Mapping and deployment procedure

`backend/scripts/pilot-data-inventory.ts` and `pilot-backfill.ts` are count-only
read-only inventory/dry-run tools for the proven owned runner. The latter emits
mapping requirements, never UPDATE/INSERT/DELETE or inferred migration values.
No live URL, write flag, environment-file discovery or implicit operator approval
is supported. Reviewed real data needs a separately authorized access path and
specific mapping artifacts before a future forward backfill can be written.

Before an operational deployment, the operator must approve the redacted anomaly
inventory and per-row mappings, take and rehearse a protected backup, reserve a
maintenance window, stop writes, and validate lock/disk budgets on a sanitized
representative copy. This migration takes table locks and builds indexes inside
a transaction; disposable timing does not establish a live downtime budget.
Restore a pre-expansion backup into an isolated environment and replay forward;
do not use a fabricated `resolve --applied` marker or reverse-DDL on live history.
Real media recovery and restore-time purge enforcement remain operational release
gates. Keep admission closed while mappings and those gates are unresolved.
