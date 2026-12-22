# Haretna pilot implementation and fix plan

**Planning status:** A1-A40 approved without exceptions; documentation consolidated 2026-10-29. **Execution status (updated 2026-12-22):** W00-W13 are implemented and merged to `main`, with evidence in [`verification/`](verification/) (W12 release baseline: [W12_EXECUTION.md](verification/W12_EXECUTION.md); W13 security: [SECURITY_AUDIT_REPORT.md](verification/SECURITY_AUDIT_REPORT.md)). **W14** (free-tier Render + Neon + R2 deployment, QA and defense readiness; see [ADRs](adr/)) is in progress. Real resident admission remains CLOSED. The package descriptions below are the original plan text; "planned"/"new" markers reflect the plan as written, not the current state.

Read [PILOT_SPEC.md](PILOT_SPEC.md) for normative behavior/schema/HTTP contracts, [PILOT_DECISIONS.md](PILOT_DECISIONS.md) for provenance, and [PILOT_FIX_PLAN.md](PILOT_FIX_PLAN.md) for static findings F01-F07/P01-P11. This plan translates them into mergeable work packages. File names marked **new** are planned, not already implemented.

## 1. Execution discipline and ownership

The subsequent code-execution task must follow the previously requested **planning → delegated implementation → dual review/judge → verified integration** workflow. No model pipeline or worker has executed this plan yet.

For each package:

1. Lead records baseline revision/dirty files, loads applicable repo/skill instructions, and submits its exact scope/acceptance criteria to the configured planning tool. Compare generated tickets against A1-A40; model output cannot override approved requirements.
2. Delegate a bounded implementation ticket through the configured orchestration tool, preferably in an isolated branch/worktree with a named file owner. Supply allowed files, dependencies, schema/HTTP contracts, excluded scope, required tests, and a stop condition for conflicts or unavailable capabilities.
3. Identify **actual participating models/providers from execution metadata**, including fallback use, artifacts, and session IDs when returned. If a tool does not identify its model, record unknown; never claim a model participated from a configured tier name alone. Tool availability/quotas are execution gates, not grounds for unsupported completion claims.
4. Lead inspects the real diff and worker output, runs package tests, then submits that exact diff to the dual-review/judge tool. Record verdict/findings against the revision. Resolve critical/major findings and re-review changed code; approval of a plan is not code approval.
5. Integrate only the reviewed diff after required commands pass. Rerun dependent interface/regression tests after integration. No commits/pushes/deployments beyond the user's execution authorization, and no discarding existing user changes.

Suggested roles below are ownership slots, **not claims of assigned agents**. The integration/schema owner exclusively edits shared schema, migration ordering, `backend/src/app.module.ts`, central types/configuration, and lockfiles. Other workers propose needed edits there instead of racing on them. Backend domain packages can run in parallel only after their dependencies/contracts stabilize; verification uses actual PostgreSQL, not only repository mocks. Web integrates and verifies backend contracts before equivalent mobile flows are signed off.

### Module seams

| Module | Public interface owns | Implementation/adapter placement |
| --- | --- | --- |
| Account/session | Authenticate, renew, revoke, authorize current actor, supervise admission/recovery | Existing `backend/src/auth/`; **new** auth sessions/recovery files; current-account/CSRF policy in **new** `backend/src/common/` |
| Audience policy | Safe view for owner/browse/anonymous/participant/moderator | **new** `backend/src/common/projections/`; reused by existing controllers rather than nested unrestricted users |
| Exchange | Apply actor-specific command atomically with availability, confirmations, grant invalidation, case hold and events | Existing `backend/src/swaps/` and `posts/`; common request lock order; no arbitrary set-status seam |
| Moderation | Assigned case intake/evidence/decision/appeal/finalization, purpose checks, retention holds | **new** `backend/src/disputes/`, `audit/`, `retention/`; generic `tickets/` stays separate |
| Storage | Durable write, provider-aware read, idempotent delete for public/private classes | Existing `backend/src/upload/storage/`; Supabase/local are real interchangeable adapters; authorization stays before private reads |
| Initiative | Revision review, membership/capacity/lifecycle and attendee visibility | Existing `backend/src/initiatives/`; independent status domain |
| Delivery/reputation | Verified metrics and transactional recipient-isolated events | Existing `ratings/`, `notifications/`; **new** `backend/src/outbox/` |

Keep state/authorization complexity behind these interfaces for locality. Clients consume safe snapshots/commands rather than implementing a second authoritative lifecycle. `allowedActions` aids UI but never substitutes for command reauthorization.

## 2. Ordered work packages

### W00 — Baseline, test fixtures, and evidence harness

**Owner:** Integration/test infrastructure. **Dependencies:** Code-execution authorization. **Finding:** F07; affects every acceptance gate.

**Files:** `backend/test/jest-e2e.json`, **new** `backend/test/helpers/pilot-fixtures.ts`, **new** `backend/test/pilot-contract.e2e-spec.ts`; `frontend/package.json`, **new** `frontend/playwright.config.ts`, **new** `frontend/tests/pilot/`; `haretna_mobile/test/fakes/fake_repositories.dart`; **new** `docs/verification/` execution records. Dependency/config changes belong to integration owner.

- Inventory baseline tests, package/runtime versions, current endpoint behavior, and sensitive failures without printing tokens/PII. Preserve dirty documentation/user work. Establish isolated disposable PostgreSQL test database and fake clock/storage failure adapters; never use pilot/production records as test fixtures.
- Fixture actors: requester, two helpers, foreign-neighborhood user, assigned/unassigned committee, curator, independent approver, original adjudicator, separate appeal Super Admin, blocked user, invite claimant and recovery witness. Include enabled/disabled/unknown neighborhoods and missing centroids.
- Add a real frontend behavior runner (planned `test`/`test:e2e` scripts; neither currently exists) and real browser tests against backend. Pin Flutter compatible with pubspec/dependencies and add device integration-test scaffolding; current Flutter/Dart PATH absence is not a passing result.
- Establish safe recursive forbidden-field assertions, request synchronization barriers, controllable UTC clock, restart/retrieval fixtures, and artifact collection. New security tests should first demonstrate the known failures; keep admission shut while they are red.

**Exit:** Reproducible commands/fixtures and captured baseline failures; no assumption that every baseline suite passes. Tests detect at least sensitive user serialization, blocked-token access, self/duplicate help, and mock mobile login.

### W01 — Immediate exposure containment and role guards

**Owner:** Backend security plus mobile auth owner. **Dependencies:** W00. **Findings:** F01-F03; A3/A4/A9/A16/A30.

**Files:** `backend/src/auth/{auth.service.ts,auth.module.ts,jwt.strategy.ts}`, `backend/src/{users/users.service.ts,ratings/ratings.service.ts,swaps/swaps.service.ts,admin/admin.controller.ts,admin/admin.service.ts}`, **new** `backend/src/common/projections/`; `haretna_mobile/lib/features/auth/{data/repositories/auth_repository_impl.dart,presentation/screens/login_screen.dart}`, `haretna_mobile/lib/core/network/{api_client.dart,auth_interceptor.dart}`, `.github/workflows/ci.yml`.

- Remove hashes/credentials/phone/private coordinates from unrestricted response paths immediately, including profile/avatar/admin mutation responses and pending counterpart lists. Own-profile access is explicit, not a shared full-user response.
- Reject blocked login and current authenticated requests, require real signing configuration, remove mobile privileged mock/preset-login paths and sensitive logging/token output. Preserve secure-storage capability, remove only unsafe bypasses.
- Recognize approved roles; deny committee role changes and legacy-role elevation. Fail closed on missing canonical jurisdiction/assignments until W02/W03 are wired; temporary containment may disable unsafe admin actions rather than assume all resources belong to one neighborhood.
- Deny unsafe legacy exchange/private-file paths until their command/projection implementations are ready; no temporary acceptance-based phone disclosure or generic set-COMPLETED fallback.

**Tests/exit:** Recursive leak tests and blocked issued-token denial pass; no mock production auth; committee cannot promote or bypass jurisdiction. This is containment, not pilot readiness.

### W02 — Authoritative schema, canonical neighborhoods, and safe migration sequence

**Owner:** Integration/schema only. **Dependencies:** W00; W01 guard assumptions reviewed. **Findings:** F02/F04/P01-P05/P08-P11.

**Files:** `backend/prisma/schema.prisma`, `backend/prisma/migrations/` (**new forward migration files**), `backend/prisma.config.ts`, existing `backend/seed.js`/`backend/seed.ts` inventory; **new** `backend/scripts/pilot-data-inventory.ts`, `backend/scripts/pilot-backfill.ts`, **new** `docs/verification/legacy-mapping.md`.

- Implement the entity/constraint contract in PILOT_SPEC section 9. Stage reviewed migrations by identity/sessions, requests/exchanges, cases/media/retention, initiatives/reputation, then constraints/legacy cleanup. Use newly generated migration identifiers; never modify already-applied historical migrations.
- Add canonical neighborhoods/assignments, typed current actor/admission, hashed invitation/challenge/setup/session records, versioned exchanges/terms/confirmations/obligations/grants, cases/appeals/audits, provider-aware files/purge/holds, approved initiative revisions/cancellation/membership history, eligible ratings and outbox.
- During expansion, keep old borrower/lender columns behind requester/helper adapters. Require real post linkage for new exchanges, preserve unmapped historical rows read-only, and defer non-null/unique constraints until inventory is resolved. Do not fabricate dates/terms/consent/verified completion to satisfy a migration.
- Explicitly inventory legacy roles, phone collisions, default geography, multiple live winners/duplicates, orphan exchanges/ratings, unrestricted uploaded URLs, completed-but-unverified rows, and initiative approval/completion conflation. Use safe counts/redacted identifiers; obtain operator approval of specific legacy mapping before writes.
- Remove synthetic verification/trust/help defaults; real verification/help credit requires provenance. Do not silently promote `admin` to `super_admin`, infer neighborhood assignments, convert historic offers, convert unilateral completion into bilateral proof, or assume old initiative COMPLETED means successful attendance.
- Replace destructive history cascades with archival/restrict/pseudonymization. Add partial winner/live application indexes and SQL checks as well as Prisma definitions. Validate query/index behavior against PostgreSQL.

**Tests/exit:** Empty-database migration, sanitized legacy-copy upgrade, repeatable backfill, ambiguous-row quarantine, constraints, and rollback/restore rehearsal pass. Review inventory approval and migration lock/downtime plan before staging; no admission while mappings remain unsafe.

### W03 — Sessions, admission/recovery, and current-actor jurisdiction

**Owner:** Account/security. **Dependencies:** W01/W02. **Findings:** F02/F03/P03/P09; A4/A9/A10/A25/A26/A30/A35.

**Files:** Existing `backend/src/auth/` and DTOs, `backend/src/users/{users.controller.ts,users.service.ts}`, `backend/src/admin/{admin.controller.ts,admin.service.ts}`; **new** `backend/src/auth/{sessions.service.ts,recovery.service.ts,csrf.guard.ts}`, **new** `backend/src/common/{actor-policy.ts,jurisdiction-policy.ts}`; owner-coordinated `main.ts`/`app.module.ts` configuration. **New tests:** `backend/test/{auth-session,admission-recovery,rbac-jurisdiction}.e2e-spec.ts`.

- Implement 15-minute access, seven-day web/30-day mobile absolute device sessions, hashed rotating refresh lineage, strict family revocation on reuse, current/all logout, and current-user/session/admission checks at every protected request. Tokens contain IDs, not phone/PII; all-session block/recovery revocation is effective immediately.
- Separate Secure HttpOnly web cookie transport from mobile secure-storage bearer contract; implement CSRF/pre-auth token and exact origin checks for unsafe cookie requests, including auth routes. Reject mixed transports and originless cookie bypass; CORS is not the CSRF mechanism.
- Implement Super Admin invitation authority, supervisor-mediated challenge/setup consumption, bounded attempts/expiry, non-enumerating intake, claimant-chosen credentials, in-person/pre-existing attestation proof, supervised phone changes, and purpose/assignment audits. Generic profile edit cannot change phone/privilege.
- Enforce scoped queries and ID actions, empty-assignment denial, conflict/privileged-target escalation, and Super Admin-only role/assignment changes. Bootstrap/staff recovery cannot bypass proof or private-file purpose controls.

**Tests/exit:** Rotation/reuse races have no surviving compromised family; current/all logout and blocked tokens deny; exact expiries/CSRF cookie behavior pass; invite/challenge/reset replay/guessing/insufficient proof/phone collision fail safely; committee foreign targets and global private-data bypass are denied. Actual supervised delivery procedure still needs W12 operational proof.

### W04 — REQUEST-only publication, structured anonymity, and coarse geography

**Owner:** Browse/audience. **Dependencies:** W02/W03. **Findings:** F01/F04/P02; A2/A3/A12/A16/A24/A31/A32.

**Files:** `backend/src/posts/{posts.controller.ts,posts.service.ts,dto/create-post.dto.ts,dto/update-post.dto.ts}`, `backend/src/{alerts/alerts.service.ts,users/users.service.ts,ratings/ratings.service.ts}`, **new** `backend/src/neighborhoods/`, shared projections; **new** `backend/test/{privacy-projections,request-browse}.e2e-spec.ts`.

- Force/restrict REQUEST on creation, edit, list, pagination, filters, favorites/alerts, and detail; deny user-created offers despite legacy enum presence. Maintain authenticated reads.
- Implement controlled anonymous vocabulary/templates, reject free text/photos/arbitrary tags or identifying location, including edit/toggle and linked-object views. Quarantine unsafe historic anonymous content instead of sanitizing away only visible author fields.
- Return enabled canonical centroids/bands from neighborhood-to-neighborhood estimates. Remove client-authoritative distance, fixed-radius bypasses, arbitrary-origin coordinates and false default residence. Unknown remains unknown.
- Apply audience projections across all endpoints, not just feed; ensure profile/rating queries cannot reconstruct hidden anonymous authors or grant-free private information.

**Tests/exit:** Nested forbidden-field/anonymous graph probes pass; missing centroid/no GPS/disabled neighborhood boundaries truthful; REQUEST pagination/edit robust; image/text anonymous bypass rejected. Web/mobile maps can consume finalized coarse contract.

### W05 — Durable provider-aware media and private read/delete support

**Owner:** Storage. **Dependencies:** W02/W03. **Findings:** P07/P10/F07; A13/A36/A37.

**Files:** `backend/src/upload/{upload.service.ts,upload.module.ts,pipes/file-validation.pipe.ts,interfaces/upload-result.interface.ts}`, `backend/src/upload/storage/{storage.interface.ts,supabase-storage.service.ts,local-storage.service.ts,fallback-storage.service.ts}`, `backend/src/upload/upload.service.spec.ts`, **new** `backend/test/storage-durability.e2e-spec.ts`. Deployment volume configuration is owned by W12.

- Preserve existing primary-to-local try/catch, but store actual provider/key/visibility metadata and add provider-specific retrieval/deletion. Public and private stores are separate; private files never use public Supabase URLs or local static serving.
- Add durable configured local roots, reachable public media routes, private streams through caller authorization, boundary-safe keys/paths, byte/type/size validation and metadata stripping. Fail explicitly if fallback cannot guarantee retrieval/durability.
- Provide idempotent purge of originals/derived variants and observable retries, cleanup of failed-upload orphans, health checks, and no content/token logging. Never fall back to reading/deleting a different provider by guess.

**Tests/exit:** Primary success, forced primary failure with durable fallback, both failing, public retrieval, unauthenticated private denial, path traversal/type rejection and persistence across replacement pass. Real provider disk-loss/backup recovery is W12.

### W06 — Atomic exchange commands, terms, obligations, and directional consent

**Owner:** Exchange. **Dependencies:** W02/W03/W04; W05 for stored disclosure assets. **Findings:** F05/P01/P02/P06; A5-A8/A17-A24/A29/A30.

**Files:** `backend/src/swaps/{swaps.controller.ts,swaps.service.ts,dto/create-swap.dto.ts,dto/update-swap.dto.ts}`, `backend/src/posts/posts.service.ts`; **new** `backend/src/swaps/{exchange-command.ts,consents.service.ts}`, **new** `backend/src/outbox/`; **new** `backend/test/{exchange-concurrency,exchange-lifecycle,consent-privacy}.e2e-spec.ts`.

- Replace caller-authoritative status mutations with PILOT_SPEC commands. Derive participants from post/auth, reject self/duplicate help, serialize acceptance and loser closure with parent request availability. Add retry-safe actor/payload-bound idempotency and safe 409 responses.
- Version helper proposals/requester acceptance/bilateral amendments. Record actual per-participant start/fulfillment claims and supervised-source capability without granting arbitrary staff completion. Preserve accepted terms/evidence, no skipped stages, no overdue status mutation.
- Track independent return obligations and first-handover cancellation barrier. Pending withdraw/decline and pre-handover cancel are actor-aware; only requester explicitly reopens eligible pre-handover request with new records/grants. Terminal/fulfilled/post-handover records cannot revive.
- Implement independent identity/phone/meeting grants/data versions, aliases, current consented read endpoint, immediate invalidation/no-store/no GET side effects. Phone share never means identity share.
- Implement shared request→swap→case lock discipline and case-hold checks now, even before W07 UI exists, so subsequent moderation cannot race completion. Transactional outbox emits only committed safe events; delivery is W09.

**Tests/exit:** Simultaneous winner and accept/cancel/dispute/complete barriers, lost confirmations, duplicate replay, first handover blocks cancel, bilateral loan/donation/service completion, amendment version conflicts, reopening/loser closure, terminal immutability and every grant scope/revocation/data-change/blocked-state boundary pass in PostgreSQL.

### W07 — Assigned disputes, independent appeals, evidence, and retention

**Owner:** Moderation/evidence. **Dependencies:** W03/W05/W06. **Findings:** P08-P10; A20/A21/A29/A30/A33-A37.

**Files:** **new** `backend/src/{disputes/,audit/,retention/}`, existing `backend/src/{tickets/tickets.service.ts,tickets/tickets.controller.ts,admin/admin.service.ts,admin/admin.controller.ts}`, exchange module interface; **new** `backend/test/{dispute-appeal,evidence-authorization,retention-purge}.e2e-spec.ts`.

- Keep generic support tickets separate; implement exchange-linked case overlay, jurisdiction snapshot, conflict-free assignments and escalation, participant/redacted material, restricted originals/internal notes, audited purpose/read/action checks and real supervised statement provenance.
- Decisions are provisional; store per-party proven notification/deadline, one appeal per party, one consolidated seven-day round and uninvolved Super Admin review. Do not finalize until all windows close and any review finishes. Missing notice/independent reviewer holds, never self-review or terminal resurrection.
- Final outcome serializes with exchange/obligation state: resume, truthful settlement/escalation, or unfulfilled CANCELLED with obligations preserved; completion remains bilateral ordered evidence only. Blocked participants use supervised notification/return/statement process, not access bypass.
- Enforce private authorized evidence write/read, shared/redacted variants, assignment-change revocation, purpose audits, 30-day attachment/blob-reference purge and 180-day minimal redacted audit retention. Serialize open case/appeal/return/legal holds with purge eligibility; committed holds prevent deletion, not resurrection of already purged data. Retry failures and maintain restore-time purge ledger without sensitive references surviving policy.

**Tests/exit:** Global/foreign/conflicted staff cannot read; no public evidence URLs; counterpart originals denied; blocked genuine statements not forged; appeals on each deadline, both submissions, absent notice/reviewer and duplicate/finalization races pass; accelerated-clock hold/30/180-day/purge-failure/restore tests pass. No successful credit from unfulfilled outcome.

### W08 — Independently approved web initiatives and atomic membership/cancellation

**Owner:** Initiative. **Dependencies:** W02/W03/W05; shared outbox from W06. **Findings:** P04/P11; A11/A27/A38/A39.

**Files:** `backend/src/initiatives/{initiatives.controller.ts,initiatives.service.ts,dto/create-initiative.dto.ts,dto/update-initiative.dto.ts,entities/initiative.entity.ts}`, admin review paths; **new** `backend/test/initiative-lifecycle.e2e-spec.ts`.

- Add independent exact-revision approval separate from UPCOMING/ACTIVE/COMPLETED/CANCELLED. Creation/curation is assigned committee or global Super Admin; reject self-approval and organizer spoofing.
- Replace join toggle with idempotent membership commands. One event lock covers last seat, leave, capacity floor, approval revision, start and cancel. ACTIVE freezes membership; preserve joined/left/frozen history.
- Hide rosters/venue from browse; authorized joined-member no-store venue checks publication/phase/current membership. Lock material terms permanently at first RSVP; material changes require cancellation/new event/fresh independent approval/RSVP, never in-place rescheduling.
- Curator manually starts/completes; curator/Super Admin cancels UPCOMING/ACTIVE with reason and outbox attendee notices. Never cancel COMPLETED or classify rejection/cancellation as success.

**Tests/exit:** Independent/foreign-neighborhood guards, final-seat/cancel/start/capacity races, repeated join/leave, ACTIVE freeze, material lock after all leave, completed-cancel denial, venue revocation and uppercase/lowercase contract pass.

### W09 — Verified reputation and genuine notifications/reminders

**Owner:** Reputation/delivery. **Dependencies:** W06/W07/W08. **Findings:** P05/P06/F06; A14/A15/A23/A28.

**Files:** `backend/src/ratings/{ratings.controller.ts,ratings.service.ts,dto/create-rating.dto.ts}`, `backend/src/notifications/{notifications.service.ts,notifications.controller.ts}`, outbox module; **new** `backend/test/{ratings-reputation,notifications-reminders}.e2e-spec.ts`.

- Required verified completed exchange, authenticated author/derived counterpart, one integer rating 1-5 per party; transact uniqueness and metrics or derive aggregates consistently. Zero activity means zero/null, not seeded trust. Keep anonymous personal rating graph suppressed.
- Publish transaction-committed events with recipient/idempotency isolation, clear failures/retries, authorized deep links, and redacted payloads. Due-minus-one-day/due-date/at-most-daily overdue reminders recheck current loan terms/status, recipient eligibility and delivery deduplication; no lifecycle mutation/penalty on overdue/silence/click.
- Notify losing helpers, confirmations, case decisions/appeal outcomes and initiative attendees. Decision notification provenance must support W07 appeal clocks; a created but failed notice is not successful delivery.

**Tests/exit:** Invalid/self/unrelated/cancelled/duplicate/racing ratings denied; real mean/count/help proof accurate; no double deliveries or foreign-recipient reads; stale due amendments/cancellation/restart do not generate invalid reminders; reminder handling never completes/cancels swaps.

### W10 — Web contracts, privacy-aware workflows, and truthful UX

**Owner:** Web. **Dependencies:** W03-W09 interfaces; may build adapters earlier, but cannot sign off against mocks. **Findings:** F01/F02/F05/F06/P01-P06/P08-P11.

**Files:** `frontend/src/{types.ts,App.tsx,utils/roles.ts,contexts/AuthContext.tsx,services/apiClient.ts,services/authService.ts,services/adminService.ts,services/exchangeService.ts,services/itemService.ts}`; views `HomeFeed.tsx`, `SearchView.tsx`, `MySwapsView.tsx`, `ProfileView.tsx`, `AdminDashboardView.tsx`; `components/modals/{LoginModal.tsx,NotificationModal.tsx,ItemDetailModal.tsx,AddPostModal.tsx,AddItemModal.tsx,RateNeighborModal.tsx,ReturnReminderModal.tsx,ChatModal.tsx,CreateInitiativeModal.tsx,InitiativeDetailModal.tsx}`, `components/{CommunityInitiativesSection.tsx,FeedCard.tsx,layout/TopAppBar.tsx,admin/TicketsInbox.tsx,admin/UserManagementTable.tsx,admin/InitiativesModerationTable.tsx,profile/SupportTicketModal.tsx}`; **new** typed consent/case/appeal/initiative client adapters/widgets as needed; `frontend/tests/pilot/`.

- Move web auth off JS-readable/localStorage tokens to cookie/CSRF contract; refresh single-flight, exact error handling, logout/current/all, account-switch cache reset and read-only redacted offline states. Invite/recovery setup never offers role choice/shared credentials.
- Typed command/terms/confirmation/hold/grant screens show authoritative allowed actions, pending state, server 409/errors, aliases and separate consent; reminders do not mutate and no receipt shortcut to COMPLETED. Show outstanding unfulfilled obligations honestly; ratings require eligible exchange ID.
- Request-only creation and structured anonymous form; centroid map/unknown bands, no random pins, fake contact fallback or profile traversal. Fix hooks before conditional returns, including login/notifications.
- Add scoped web staff invitation/recovery, case assignment/evidence/redaction/decision/appeal views; restricted read checks remain server-side. Independent approval and initiative locking/join/leave/cancel behavior are explicit, uppercase wire/lowercase presentation exhaustive.
- Await real mutations and retain form input/errors on failure. Remove simulated chat/presence/notifications/campaign success and synthetic reputation; preserve supplied logo, Arabic/RTL and responsive usability.

**Tests/exit:** Real browser auth cookies/CSRF, two-participant loan/donation/service and consent/dispute/appeal flows, scoped staff and initiative workflows pass; anonymous navigation leaks nothing; hook open/close stable; failed mutations never claim success; account switching clears sensitive state. Backend/web verified contract is the mobile sign-off prerequisite.

### W11 — Flutter regular-user integration, stale tests, and real-device verification

**Owner:** Mobile. **Dependencies:** W03-W09 contracts and W10 backend/web verified flows. **Findings:** F03-F05/F07; A2/A3/A5-A10/A12/A14-A16/A17-A25/A28/A30/A31/A32/A40.

**Files:** `haretna_mobile/lib/core/{network/api_client.dart,network/auth_interceptor.dart,router/app_router.dart}`; `features/auth/{data/,domain/,presentation/controllers/,presentation/screens/login_screen.dart,presentation/screens/register_screen.dart}`; `features/posts/{data/models/post_model.dart,data/datasources/posts_remote_data_source.dart,domain/entities/post.dart,presentation/controllers/posts_controller.dart,presentation/widgets/create_post_bottom_sheet.dart,presentation/widgets/post_type_selector.dart,presentation/widgets/post_card.dart}`; `features/swaps/{data/,domain/,presentation/controllers/,presentation/widgets/swap_card.dart,presentation/screens/my_swaps_screen.dart}`; `features/map/presentation/screens/map_screen.dart`, `features/home/presentation/screens/home_screen.dart`; existing notification/profile modules; `test/{fakes/fake_repositories.dart,create_post_test.dart,swaps_screen_test.dart}`, **new** auth/privacy/consent/case tests and `integration_test/pilot_flow_test.dart`; `pubspec.yaml` for approved logo asset/integration dependencies.

- Real phone/invite login/setup only; remove all mock credentials/quick-login/privileged creation hints. Secure-storage rotating bearer sessions, one in-flight refresh, immediate invalidation and awaited cleanup on rejection/logout/account switch; network failure is not permission to restore private identity.
- Remove `_postKind`/loan/gift condition-duration controls and request creation selectors; enforce REQUEST through repository/filter/pagination, strict anonymous payloads, true centroid map/bands/unknown states. Remove fabricated contribution success and any initiative/admin/user-management surface.
- Exhaustive typed statuses/terms/confirmations/allowed actions; non-actionable unknown input, no direct ACCEPTED→COMPLETED, no reminder-driven completion/cancel. Integrate separate grants, bilateral handover/return, case submissions/redacted evidence/appeal and counterpart rating. Failed responses preserve truthful state.
- Repair enum-versus-String repository fakes/signatures and obsolete UI assertions first; tests assert wire payloads/actor commands/privacy rather than fake success copy. Real service fakes are confined to tests. Package supplied logo; no live GPS/background-sharing implementation.

**Tests/exit:** `flutter analyze`, unit/widget tests and APK build pass on pinned SDK; emulator/device two-account real-backend flows cover session rotation/logout/block, request/match/grants/amendment/return/rating/dispute/appeal/anonymous/map behavior. No staff/initiative routes or creation kind selectors. Missing SDK/device/provider access blocks sign-off explicitly.

### W12 — Required CI, durable deployment, operational rehearsal, and admission gate

**Owner:** Integration/release/operator. **Dependencies:** W00-W11 reviewed and integrated. **Findings:** F07/P07/P10; A1/A13/A29/A34-A37.

**Files:** `.github/workflows/ci.yml`, `docker-compose.yml`, `render.yaml`, existing backend/frontend Dockerfiles and environment templates; `REVIEW_CHECKLIST.md`, **new** `docs/PILOT_RUNBOOK.md`, **new** release evidence under `docs/verification/`.

- Required CI jobs: backend build/non-fixing lint/real PostgreSQL security-concurrency tests; frontend type/behavior/browser tests; pinned Flutter analyze/test/build. Add targeted private-storage/retention failures and no-secret logging assertions. No skipped test can be counted as passed.
- Remove production demo seed and embedded database/JWT credentials; install environment-managed secrets, HTTPS/web-API cookie domain/origin config, least-privilege private storage and a durable backend upload volume/disk. Review potentially exposed credentials, rotate where needed, and preserve existing required application data.
- Verify returned upload retrieval after restart/replacement and disk-loss backup restore, private bucket access and provider purge limits, local private-root exclusion, deletion retries, purge ledger on restore, bounded backup/log retention and PII redaction.
- Rehearse controlled Super Admin bootstrap, invitation/phone challenge, lost-phone attestation, staff conflict reassignment, uninvolved appeal availability, blocked outstanding-return coordination, incident response, rollback and retention holds. Actual staffing/procedure/domain/secret ownership is documented by operators, not guessed from YAML.
- Build/test the exact candidate revision, record commands/environment/artifacts/model review verdicts, and keep all release checklist gates unchecked until evidence exists. Start with isolated staging; admission opens only after explicit release authorization and every critical gate passes. Deployment/commits/pushes require their own scoped authorization.

**Exit:** All checklist gates evidenced on candidate revision, operational/configuration proof complete, no critical/major review findings or unresolved security failures. A green smoke test or successful build alone does not open pilot admission.

## 3. Dependency graph and safe parallel work

```text
W00 -> W01 -> W02 -> W03
                        |-> W04 (safe requests/browse)
                        |-> W05 (storage)
                  W04 + W05 -> W06 (exchange/grants/outbox)
                  W05 + W06 -> W07 (cases/appeals/purge)
                         W06 -> W08 (initiatives)
            W06 + W07 + W08 -> W09 (metrics/delivery)
                  W03-W09 -> W10 (web verified integration)
                  W10     -> W11 (mobile verified integration)
                  W00-W11 -> W12 (release rehearsal/gate)
```

W04/W05 can be delegated independently after W03; W07/W08 can run independently after shared W06 interfaces stabilize. Web/mobile adapter preparation may overlap backend work against reviewed contract fixtures, but real-backend acceptance cannot be replaced by mocks. Central schema/type/config/lockfile changes remain single-owner. Each merge reruns affected tests plus the cross-module privacy/auth suite.

## 4. Migration and cutover safeguards

1. **Inventory first:** Read-only sanitized counts/mapping report, active obligations/cases, old public media and current dirty work. Unknown facts remain unknown. User/operator approves concrete legacy-data transformations; this is an operational gate, not a reopened business-design interview.
2. **Backup/rehearse:** Capture recoverable DB AND media backups with restricted access; test restore on an isolated target. Estimate locks/table sizes, review partial-index validation and write-maintenance needs. Do not test destructive migration on live pilot data.
3. **Expand:** Add nullable canonical/provenance fields, new tables, statuses and indexes where safe. Use adapter mappings for old borrower/lender storage. New rows obey new contracts immediately; ambiguous old rows remain non-actionable.
4. **Backfill:** Idempotent batches with dry-run and bounded transactions, explicit approved mappings and anomaly ledger. No retroactive consent/verification/success; preserve audit and outstanding obligations. Synthetic reputation excluded; unclear completed events remain unverified history.
5. **Enforce:** After validation, add non-null/unique/check constraints only where legacy safety allows. Conflicting winners/phone collisions are manually resolved with truthful history, not arbitrary deletes. Recheck history foreign keys/cascades and query plans.
6. **Cut over clients together:** Deploy versioned command/projection/session contracts in controlled maintenance/staging. Web cookie transport replaces localStorage, mobile replaces mock/long-token restore, old arbitrary-status/join-toggle/profile-phone endpoints close. Revoke legacy seven-day tokens without server sessions; no temporary auth/consent bypass for obsolete clients. Keep admission closed through this transition.
7. **Contract later:** Remove old columns/unused enums only in a separate reviewed cleanup after new clients and legacy retention are safe. Do not rewrite applied migrations or run blanket destructive resets/seed on production.
8. **Rollback:** Prefer fix-forward. An old backend/client cannot be reenabled if it reintroduces privacy/auth bypasses or misreads CANCELLED initiatives. A rollback must keep admission closed, preserve created evidence/obligations and session revocation, and run restore purge enforcement before any access. No rollback that discards real user work.

## 5. Verification commands and evidence

These are **future execution commands**, not commands run in this documentation task. Run separately from the indicated working directory using isolated test configuration. Required dependencies/runners must be installed only in the authorized code-execution step.

| Working directory | Command | Purpose/status |
| --- | --- | --- |
| Repository root | `git status --short`, `git diff --check` | Baseline/scope/whitespace; new-file checks must include untracked documentation/code |
| `backend` | `npm ci` | Install locked dependencies when authorized |
| `backend` | `npx prisma validate`, `npx prisma generate` | Authoritative schema/client validation; requires proper config |
| `backend` | `npx prisma migrate deploy` | Apply reviewed migrations ONLY to isolated test DB first; staging/pilot execution is separately authorized |
| `backend` | `npm run build` | Existing Nest build script |
| `backend` | `npx eslint "{src,apps,libs,test}/**/*.ts"` | Non-mutating lint; existing `npm run lint` includes `--fix`, so do not use it as a read-only check |
| `backend` | `npm test -- --runInBand`, `npm run test:e2e -- --runInBand` | Existing Jest scripts; new DB behavioral files must actually run, not be silently omitted |
| `frontend` | `npm ci`, `npm run lint`, `npm run build` | Existing scripts: lint is TypeScript `--noEmit`, not ESLint hook verification |
| `frontend` | `npm run test`, `npm run test:e2e` | **Planned W00 scripts**, not currently available; add and verify actual behavior/browser runner first |
| `haretna_mobile` | `flutter --version`, `flutter pub get`, `flutter analyze`, `flutter test` | SDK/dependency/analyzer/widget and unit evidence; Flutter/Dart were previously absent from PATH |
| `haretna_mobile` | `flutter build apk --debug` | Build verification; not a signed pilot release artifact |
| `haretna_mobile` | `flutter test integration_test/pilot_flow_test.dart -d <device-id>` | **Planned W11 integration file** against real isolated backend; supplies proper environment/secure credentials without logging them |
| Staging/provider environment | Documented restart/replacement/restore/private-read/purge/browser-HTTPS procedures | Operational evidence not replaceable with static YAML or mocks; release artifact/signing checked separately |

At least one PostgreSQL test must run genuinely concurrent requests with barriers; Jest `--runInBand` alone does not test race safety. Use accelerated clocks for seven-day sessions/appeals and 30/180-day retention, with boundary assertions; do not wait real days or use production clock changes. Storage adapter tests inject primary/local failure, while W12 demonstrates actual configured persistence/restore.

For each gate record revision, package/ticket, command/workdir, toolchain/config (redacted), date, exit/result, test names, failure artifacts, actual worker/reviewer identity or unknown, verdict and remediation. Mark missing SDK/device/staff/provider/domain/secrets as BLOCKED, not PASS. If an existing external test platform is discovered during execution, run its relevant verification too; no such suite was found in the documentation inventory and none is claimed here.

## 6. Requirement-to-package traceability

| Approved requirements | Owning packages / acceptance |
| --- | --- |
| A1 controlled pilot/readiness | W00/W12; all release gates executed before admission |
| A2 REQUEST plus loans/donations/services | W04/W06/W10/W11; request-only form and actual assistance workflows |
| A3/A8/A16/A24 privacy/anonymity/grants | W01/W04/W06/W10/W11; recursive and cross-endpoint tests |
| A4/A21 jurisdiction/roles/conflicts | W02/W03/W07/W08/W10; scoped lists/ID actions/independent staff |
| A5/A19 one winner/loser closure | W02/W06; DB constraints and contention tests |
| A6/A7/A22 terms/bilateral evidence | W06/W07/W10/W11; exact versions and ordered confirmations |
| A9/A25 session transport/rotation/offline | W03/W10/W11/W12; expiry/reuse/CSRF/device/account-switch tests |
| A10/A26/A35 admission/recovery | W02/W03/W10/W12; challenge/attestation/one-time setup and staffing |
| A11/A27/A38/A39 initiatives | W08/W10/W12; independent approval, capacity/freeze/venue/cancel/material replacement |
| A12/A32 enabled neighborhoods/bands | W02/W04/W10/W11; unknown/disabled/arbitrary-point tests |
| A13 durable fallback | W05/W12; retrieval, provider failures and actual replacement/restore |
| A14/A28 real reputation | W02/W09/W10/W11; verified completion and no anonymous personal graph |
| A15/A23 no chat simulation/real reminders | W06/W09/W10/W11; dedup/recipient isolation and no automatic status changes |
| A17/A18 stage-aware cancel/reopen | W06/W07/W10/W11; first-claim barrier and no terminal resurrection |
| A20/A33 truthful isolated disputes | W06/W07/W09/W10/W11; holds, supervised bilateral statements, preserved obligations/no false credit |
| A29/A37 archive/30-day attachments/180-day redacted audit | W02/W05/W07/W12; purge/hold race, retries, backup/restore policy |
| A30 blocking/outstanding returns | W01/W03/W06/W07/W10/W11/W12; immediate token denial and supervised obligations |
| A31 strict structured anonymous content | W04/W10/W11; no free text/photos/edit/linked-view loopholes |
| A34 consolidated seven-day appeals | W07/W09/W10/W11/W12; notices/deadlines/reviewer/window/terminal deferral |
| A36 restricted purpose/read audits | W03/W05/W07/W10/W12; assigned conflict-free access and no global override |
| A40 snapshot-only/no tracking | W04/W06/W10/W11; chosen meeting snapshot/no background or live-sharing implementation |

## 7. Immediate next execution ticket and current blockers

**First code ticket:** W00, then W01 exposure containment. Do not start with UI polish, migration against live data, or admission. After baseline harness and containment, the schema owner begins W02 with reviewed inventory/mapping and forward migrations.

**Known blockers:** Flutter/Dart previously unavailable; mobile stale enum/repository tests not fixed; security/privacy/concurrency/admission/appeals/storage/retention/initiative contracts not implemented; required browser/Flutter behavioral CI not established. Actual domains/secrets/private-bucket/durable-disk configuration, independent reviewer/recovery staffing, legacy mappings, and backup/log purge guarantees require operator evidence. All are execution/release gates, not open Q1-Q40 business decisions.

**Completion rule:** No pilot-ready/production-ready claim until W12 evidence and independent code review support it. Specification approval is complete; actual code execution is the subsequent task.
