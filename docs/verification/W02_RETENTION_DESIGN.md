# W02 guarded decision-history retention

Normative basis: PILOT_SPEC sections 6, 8 and 9. This is a storage-level path for
future W07 retention commands; executable job/admin authentication belongs there.

`w02_purge_decision_history(case_id, actor_id, expected_version)` removes expired
decision, notice, appeal, review and their decision-notification copies atomically.
It checks immutable final closure plus 180 days, verified notice/appeal finality,
terminal related exchanges, outstanding return reservations, current legal/evidence
holds (including unlinked derived files), expected case version and current admitted
uninvolved Super Admin authority. Historical actor revocation does not revoke an
earlier valid act. Request -> stable exchange -> stable case locks also gate
competing history, hold, obligation and evidence writes. These commands require
READ COMMITTED; callers acquire the parent gate before child UPDATE/DELETE and
retry full transactions after a PostgreSQL deadlock victim outcome.

An isolated NOLOGIN, non-member `w02_retention_executor` owns the fixed-path
SECURITY DEFINER command. PUBLIC cannot execute it; runtime roles require a narrow
explicit EXECUTE grant, never role membership. With a superuser installer the grant
is a W07/W12 provisioning step. With a non-superuser installer on managed Postgres
(W14, e.g. Neon), the migration itself grants EXECUTE on this one function to the
installing role, which is also the runtime role, and then removes the installer's
transient membership. A non-member cannot grant on the executor's function later.

W14 staging risk (accepted, single-role Neon deployment): the runtime role is the
database owner with CREATEROLE, so isolation is a commit-time invariant, not a
boundary against that role. It could re-grant itself membership or alter the
W02 triggers on tables it owns. Before real-resident admission, production must
use a separate non-owner, non-CREATEROLE runtime login role that receives only
DML plus this EXECUTE grant. The actor
argument must come from that command's authenticated context. GUC flags and actor
IDs alone cannot authorize direct DELETE. Tests exercise independent untrusted and
EXECUTE-only SQL principals without retaining W00's superuser session identity.

A protected non-content audit receipt records count/version, hashes and time,
supports idempotent retries and prevents history resurrection. Ordinary history
edits, direct DELETE and TRUNCATE remain forbidden. Provider objects, independently
retained submissions and return provenance are handled by their separate retention
contracts; this command does not claim to have deleted their bytes. The new typed
return proof cannot be deleted or invalidated by setting a bodyless purge marker.
No new table, Prisma entity, provider call or W07 scheduler is introduced here.

Worker saved SQL/tests before rate-limit interruption; lead owns real red/green,
deployment and independent approval. See `W02_REMAINING_PATHS.md` for executed
results. Retention SQL was actually deployed in the final full run at
2026-11-02T15:50:50.725Z and is now immutable. All three deployed targets passed
487/487 SQL contracts, including the independent SQL-principal permission checks.
