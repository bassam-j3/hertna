# Haretna pilot inspection and required fixes

**Status:** Static source inspection completed across backend, web, mobile, storage, and checked-in deployment/CI. A1-A40 are approved without exceptions, including snapshot-only meeting locations; all design frontiers are settled. This document records the gaps as originally inspected; its evidence line numbers refer to the pre-pilot code. **Update 2026-12-22:** the fixes were implemented through W00-W13 and merged to `main` (evidence in [`verification/`](verification/)); W14 (deployment, QA and defense readiness) is in progress. Real resident admission remains CLOSED.

Read [PILOT_DECISIONS.md](PILOT_DECISIONS.md) for approved provenance, [PILOT_SPEC.md](PILOT_SPEC.md) for normative schema/HTTP/behavior contracts, [PILOT_IMPLEMENTATION_PLAN.md](PILOT_IMPLEMENTATION_PLAN.md) for ordered W00-W12 execution packages, and [CONTEXT.md](../CONTEXT.md) for terminology. F01-F07/P01-P11 preserve the audit taxonomy; they are not the execution order. The "Exact changes to prepare" sections are preserved as the original plan; see the W-package execution records for what was actually delivered.

## Corrections to confirmed requirements

### F01 — Eliminate sensitive response data

**Evidence:** `backend/src/ratings/ratings.service.ts:37-40` includes the entire author; `backend/prisma/schema.prisma:48-68` includes passwordHash, phone, and private coordinates. `backend/src/users/users.service.ts:23-49` and `backend/src/admin/admin.service.ts:14-39` return unrestricted updated user records. `backend/src/swaps/swaps.service.ts:40-55` includes counterpart phone even while PENDING.

**Exact changes to prepare:**
- Replace unrestricted User includes/returns with explicit audience-specific safe projections in ratings, users, admin, and swaps services. Never serialize password hashes or session credentials, including successful mutation responses.
- Keep an authenticated user's own profile separate from browse profiles; access to one's own phone is not permission to disclose another user's phone.
- Remove counterpart contact data from general swap list responses. Use a separately authorized disclosure response satisfying A8/A24/A40: separate identity/phone/meeting-point grants, current data versions, snapshot-only location.
- In `frontend/src/views/MySwapsView.tsx` and `frontend/src/components/modals/ItemDetailModal.tsx`, remove fake phone fallbacks and ungated call links. Use unavailable/consent-needed states instead.
- Audit nested objects, errors, upload metadata, and linked endpoints rather than testing only GET /posts.

**Regression:** Recursively inspect response payloads for forbidden fields across lists, details, profile/avatar updates, moderation mutations, and ratings. Pending, unrelated, and accepted-but-unconsented users cannot retrieve counterpart contact details. No GET creates or renews consent.

### F02 — Enforce three roles and neighborhood jurisdiction

**Evidence:** `backend/src/admin/admin.controller.ts:27-30,61-65` accepts committee/legacy admin, rejects super_admin, and permits committee promotion. `backend/src/admin/admin.service.ts` queries and mutates without actor jurisdiction; `backend/prisma/schema.prisma` has free-text neighborhoods and no committee assignments.

**Exact changes to prepare:**
- Recognize only the approved roles in authorization; allow global super_admin access and make role/assignment changes super_admin-only.
- Pass authenticated actor context into admin service methods. Scope user, ticket, and initiative lists plus every ID-based mutation to assigned neighborhoods. A scoped list alone does not secure a mutation.
- Add canonical neighborhood identity and committee assignments in a migration. Treat no assignment as no committee jurisdiction. Prepare an explicit legacy-role and neighborhood backfill for approval; never auto-promote legacy admin accounts.
- Add assigned-neighborhood/capability fields to `frontend/src/services/adminService.ts`; reuse role helpers in dashboard/profile navigation. Remove selectable privileged role registration affordances; backend must continue ignoring/rejecting privilege self-assignment.

**Regression:** Committee cannot list or mutate foreign-neighborhood resources, promote anyone, or gain access through a forged role/assignment. Super Admin retains global access. Test empty assignments and privileged targets.

**Settled detail:** Super Admin controls assignments/role changes; committee cannot sanction privileged peers and conflicts escalate (A4/A21). Specific legacy-account/neighborhood mappings require approved inventory, not automatic promotion or default jurisdiction.

### F03 — Make blocked accounts and real authentication effective

**Evidence:** `backend/src/auth/auth.service.ts:53-72` and `backend/src/auth/jwt.strategy.ts:24-43` do not reject blocked users. `backend/src/auth/auth.module.ts:11-14` uses a fallback signing secret. `haretna_mobile/lib/features/auth/data/repositories/auth_repository_impl.dart:26-53` contains a privileged mock-login bypass.

**Exact changes to prepare:**
- Check allowed account status at login and every authenticated request. A blocked user with a previously issued valid token must be denied.
- Require validated signing configuration for pilot/production; remove the embedded fallback secret from signing and validation paths.
- Delete the mobile mock branch and embedded preset credentials; remove quick-login cards and account-specific hints from `haretna_mobile/lib/features/auth/presentation/screens/login_screen.dart`. Test fakes belong only in tests and never authenticate production users.
- Centralize awaited mobile session invalidation in `core/network/api_client.dart`, `auth_interceptor.dart`, and auth state; clear user-scoped providers on logout/401/account switch. Preserve secure storage, which is already implemented.
- In mobile auth restoration and web `frontend/src/contexts/AuthContext.tsx`, distinguish network failure from authentication rejection. Offline cached identity is not proof of server authorization; enforce A9/A25 expiry, secure transport, device sessions and redacted read-only offline capability.
- Remove/redact authentication bodies and bearer headers in mobile network logging and token output in `.github/workflows/ci.yml:101`.

**Regression:** Blocked login and already-issued-token requests fail; removed mock login always follows the real remote path; logout/401 clears identity and private caches; network failures do not masquerade as valid authentication or erase sessions indiscriminately.

### F04 — Request-only mobile cleanup and truthful mapping

**Evidence:** `haretna_mobile/lib/features/posts/presentation/widgets/create_post_bottom_sheet.dart:37,189,417-466` retains loan/gift/request choices despite REQUEST submission. `lib/features/posts/presentation/controllers/posts_controller.dart:26,57,78` omits type in ALL-mode requests. The mobile map at `lib/features/map/presentation/screens/map_screen.dart` is a static illustration with fabricated markers/distances; the model ignores API distance/location fields.

**Exact changes to prepare:**
- Remove `_postKind`, `_buildKindToggle`, `_buildKindButton`, their invocation, and condition/duration controls that are never submitted. Preserve a request-only form; do not introduce a replacement loan/gift selector at creation.
- Request REQUEST consistently on initial load, filtering, pagination, and refresh; enforce REQUEST below the widget boundary too. `post_type_selector.dart` already has ALL/REQUEST and needs verification rather than reintroducing tabs.
- Remove the fabricated campaign contribution success flow from `lib/features/home/presentation/screens/home_screen.dart`; retain normal user profile/account flows. No admin, user-management, or initiative routes were found in `lib/core/router/app_router.dart`.
- Wire browse markers and distance display to the approved coarse-location API in mobile post models/controllers/map. In web `frontend/src/views/SearchView.tsx`, remove random coordinates and tiny offsets of precise coordinates. Neither approach is an anonymity mechanism.
- In `backend/src/posts/dto/create-post.dto.ts`, registration coordinate DTOs, and `posts.service.ts`, validate private coordinate inputs, remove client-authoritative distance, and compute approved approximate browse distance. Existing findAll uses a fixed 50 km filter and returns stored distance; posts lacking coordinates bypass that filter. Missing location must not silently become a false Damascus residence.

**Regression:** No OFFER/loan/gift creation selectors; REQUEST-only payloads/feed pagination; no invented pins, distances, or locations. Test missing GPS/coordinates against A12/A32 enabled neighborhoods, manual selection, centroid bands, and truthful unknowns.

### F05 — Correct unsafe exchange UI and stale tests

**Evidence:** `backend/src/swaps/swaps.service.ts:6-11` rejects ACCEPTED-to-COMPLETED. Mobile `lib/features/swaps/presentation/widgets/swap_card.dart:374-424` sends COMPLETED/CANCELLED from a reminder and offers direct completion; web `frontend/src/views/MySwapsView.tsx:197-207` completes on receipt. Mobile test fakes at `test/fakes/fake_repositories.dart:174-206` still use String statuses despite the enum interface.

**Exact changes to prepare:**
- Make reminders non-status-mutating. Terminal states expose no lifecycle mutations; cancelled history must not be labelled successful completion.
- Use exhaustive typed status/actor/assistance-term action mappings in both clients satisfying A6/A7/A17-A23/A33-A34 cancellation, partial-confirmation and case/appeal holds. Match approved legal transitions; do not skip ACCEPTED/ACTIVE.
- Reject or render unknown/non-string status input as non-actionable rather than silently treating it as PENDING. Use explicit enum wire values and round-trip nullable dates/approved confirmation fields.
- Refetch/replace authoritative records after actions; disable duplicate submissions while pending, handle 409 conflicts, and do not locally claim success on failed mutations.
- Update mobile `test/fakes/fake_repositories.dart`, `test/swaps_screen_test.dart`, and `test/create_post_test.dart` to current enum/repository signatures and request-only UI. Remove obsolete success-text assertions in favor of submitted payload and action assertions.

**Regression:** Exhaustive status-by-role action tests, reminder immutability, terminal immutability, failed PATCH state retention, unknown status parsing, and enum-compatible test fakes.

### F06 — Stop simulated success and hook-order errors on web

**Evidence:** `frontend/src/components/modals/ChatModal.tsx:10-44` fabricates history/replies; `frontend/src/App.tsx:96` only alerts when opening chat. Notifications use real APIs, but `frontend/src/components/layout/TopAppBar.tsx` also has simulation. `LoginModal.tsx` and `NotificationModal.tsx` conditionally return before hooks. Initiative creation closes before persistence is awaited.

**Exact changes to prepare:**
- Move hooks before conditional returns in the login/notification modals.
- Remove fake phone numbers, fixed days-remaining values, fabricated chat delivery/presence, and production notification simulation. Keep explicit unavailable states until real functionality is approved and verified.
- Refresh notifications and exchanges on authenticated user identity changes; clear previous-account data. Do not count cancelled exchanges as completed help.
- Await initiative mutations and retain form/errors on failure. Use explicit typed uppercase-API-to-lowercase-presentation mapping; unknown status must not default to completed. This preserves the approved separate status domains.

**Regression:** Modal open/close/login hook stability; failed persistence retains input; account switching leaks no cached activity; no false delivery/success states.

### F07 — Remove deployment hazards and make verification a gate

**Evidence:** `docker-compose.yml:23-29` starts production with demo seeding and lacks CORS_ORIGINS/upload persistence. `.github/workflows/ci.yml:95-130` runs narrow smoke checks and logs a token. `render.yaml` does not declare upload persistence; external settings are unverified. `Get-Command flutter,dart` found neither command in PATH during inspection.

**Exact changes to prepare:**
- Remove seeding from pilot/production startup; keep explicit isolated development/test seeding. Supply environment-managed JWT/database secrets and configured CORS origins; review exposed deployment credentials before admission.
- Add required behavioral backend database tests, frontend behavior tests, pinned Flutter analyze/test/build, and real-backend mobile verification. Compilation alone is not a behavioral test.
- Implement approved A13 before claiming successful durable uploads. Prove returned media is retrievable and survives the relevant restart/replacement and documented restore scenarios.
- Reconcile `docs/SPEC.md`, functional requirements, and `REVIEW_CHECKLIST.md` with approved scope and actual test evidence. Sign-off sections must remain unchecked without execution records.

**Regression:** Pilot starts with explicit configuration and without demo accounts/state resets; no token output in CI; privacy/roles/concurrency tests are required jobs; real Android/device flows use backend-issued tokens.

## Required fix packages — inspected taxonomy

### P01 — Exchange concurrency, terms, and confirmation (A5-A7)

Evidence: `backend/src/swaps/swaps.service.ts:23-37,65-94` permits self-help/duplicates and read-then-update-by-ID races. `backend/prisma/schema.prisma:119-136` has no version/confirmations and requires dates for every assistance arrangement.

Prepare changes in the schema, swap DTOs/controller/service, posts service, web exchange types/service/views, and mobile swap entity/model/repository/widgets:
- Require a real post ID; derive requester, title, and immutable exchange terms server-side rather than trusting the caller. Reject self-participation.
- Add retry-safe creation and database-backed live post/helper uniqueness. Enforce one accepted/active helper per request; serialize acceptance and non-punitive closure of competing applications against the parent request.
- Add version/expected-state compare-and-set or equivalent locked transactions; stale conflicting actions return 409. Availability and status changes belong to the same transaction.
- Record assistance terms separately from REQUEST post type. Approved A6/A22: helper proposes, requester accepts exact terms version, and subsequent amendments require both parties' agreement; no creation kind selector. Preserve prior evidence and do not silently infer donation/service from urgency or a food category.
- Store per-participant confirmation timestamps; authorize commands with the approved actor matrix. Compute permitted actions from current server state, not caller-supplied arbitrary status.
- Expose requester/helper API names through adapters while evaluating migration of borrower/lender storage names; do not break both clients with an uncoordinated rename.

Tests: self/duplicate help, simultaneous winners, accept/cancel races, repeat requests, bilateral confirmations, loan versus permanent-assistance completion, explicit pre-handover reopening, and cancellation after one handover claim. A17-A23/A29/A33-A34 settle ordinary cancellation/reopening/history and final adjudication/appeal boundaries.

### P02 — Explicit contact consent and anonymous browsing (A8, A12, A16)

Add separate default-denied per-participant consent grants for identity, phone and chosen meeting-point snapshot, plus audit timestamps. Mutations/read contracts must check participant ownership, permitted exchange state, data version, grant validity, and account status. Never turn a read into consent. Revocation prevents future retrieval but cannot erase information already seen.

Enforce independent grants only during ACCEPTED/ACTIVE exchanges and revoke future retrieval on grant withdrawal, ineligible account status, or terminal exchange state. A24 requires separate identity consent and fresh affected grants for changed shared data; A31 permits structured anonymous content only, without free text/photos. A40 expressly excludes live GPS/background tracking. Coarse browse coordinates/distances must not enable repeated-query recovery of private coordinates. An anonymous response must also address author IDs, names, avatars, aggregates, and linked profile/rating access.

Tests: accepted without consent, each independent grant, unrelated access, repeated GET immutability, revocation, terminal-state access, and anonymity across linked responses.

### P03 — Session renewal and pilot account recovery (A9-A10)

Current backend tokens expire after seven days; register/login/me are the only auth routes. Renewal/revocation/phone verification/recovery are absent.

Introduce server-side sessions with hashed refresh tokens, atomic rotation/reuse detection, revocation, 15-minute access tokens, and refresh/logout/logout-all routes. Enforce the approved absolute limits of seven days on web and 30 days on mobile; refresh cannot extend them. A25 requires Secure HttpOnly SameSite web cookies plus CSRF/origin protection, mobile secure-storage bearer credentials, per-device sessions, current/all logout, affected-family revocation on reuse, and all-session revocation on recovery/block. Offline display is redacted cached reading only, never queued protected mutations. Coordinate both clients and JWT credential extraction; refresh expiry failures must not be confused with blocked/revoked authorization.

Implement server-enforced pilot admission and A26/A35 Super Admin-authorized invitation/recovery/phone changes with single-use phone/neighborhood-bound seven-day invitations, supervisor-mediated phone challenges, lost-phone in-person/pre-existing independent attestation, and claimant-chosen single-use setup/reset. No shared credentials, universal password or unaudited committee reset. Tests cover proof/replay, blocked/revoked sessions, refresh races/reuse, expiry, offline restoration, account switching, and denied unadmitted mutations.

### P04 — Web-only initiatives (A11)

Evidence: `backend/src/initiatives/initiatives.service.ts:20-64` exposes participant identities and implements a read-then-toggle without capacity/status checks. Approval/rejection in admin service conflates lifecycle with moderation. API creation is authenticated but not role-restricted.

Restrict curation to assigned committee members and globally authorized Super Admin. Separate independent moderation from UPCOMING/ACTIVE/COMPLETED/CANCELLED lifecycle, add neighborhood scope and validated scheduling/capacity, and protect organizer/moderator fields. Replace join toggle with idempotent join/leave commands. Use the same transaction/locking protocol for last-seat joins, capacity changes, and lifecycle/moderation updates.

Browse responses use counts and authorized own-membership state, not participant identities. Enforce A27 join/leave only for approved UPCOMING events, freeze membership when ACTIVE, no waitlist, and organizer-consented exact venue access only for joined members during eligible phases. A38/A39 require honest cancellation, independent approval, locked material terms/new event/fresh RSVP, capacity floor and manual start/complete. Wire web details/persistence errors; keep all initiative UI absent from mobile.

Tests: last-seat contention, repeated join/leave, foreign-neighborhood moderation, rejected/completed joins, moderation races, status casing, and creation failure/retry.

### P05 — Ratings and reputation (A14)

Evidence: ratings do not require completed participation or prevent self/repeat ratings; DTO lacks integer 1-5 bounds; trust update is separate from rating creation. New users default to verified, 120 trust points, and 14 helps in the schema.

Implement bounded rating validation, required completed-exchange identity, counterpart-only eligibility, unique author/exchange constraints, and transactional rating/statistic updates. Pass exchange ID from the web rating modal flow. A28 replaces synthetic trust points with actual completed rating mean/count and completed-help count, suppresses identifying aggregates on anonymous browse, and backfills only demonstrable activity. Phone verification is not trustworthiness. Do not reinterpret seed defaults or unilateral old statuses as verified activity.

Tests: unrelated/self/cancelled/duplicate ratings, out-of-range ratings, simultaneous duplicate submissions, atomic rollback, and accurate completed-help counters.

### P06 — Coordination and notification delivery (A15)

Defer in-app chat, show coming-soon, and remove all simulated conversation/presence/delivery claims. Coordinate through approved consented phone sharing. Generate genuine exchange notifications server-side, with recipient isolation and retry-safe emission. A23 requires action-needed reminders, due-minus-one-day/due-date reminders, and at most daily overdue reminders, with no automatic state changes/penalties. A25 limits offline capability to redacted reading; real chat implementation is outside pilot scope.

### P07 — Durable storage fallback (A13)

`backend/src/upload/storage/fallback-storage.service.ts:12-18` already tries primary and catches failure; `upload.module.ts:16-22` wires Supabase then local. Do not present another try/catch as the missing fix.

Local storage writes under the working directory and returns /uploads paths (`local-storage.service.ts:8,23-37`), but main/app modules configure no serving route and deployment declares no backend upload disk/volume. Use the approved persistent fallback with a configured durable directory, correct serving/reachable URLs, provider/key metadata, health monitoring, and a tested recovery procedure. If durability cannot be guaranteed, return an explicit upload failure rather than false success. Use boundary-safe path containment and validated/metadata-stripped images; keep private media outside anonymous static serving.

Tests: primary success, primary failure with durable fallback, both failing, URL retrieval, persistence across replacement, path traversal/prefix escape, size/type rejection, and metadata privacy.

## Round 2 — settled

All Q5-Q16 recommendations were approved without exceptions. Their authoritative requirements are A5-A16 in PILOT_DECISIONS.md. Approval of requirements is not approval of unasked implementation choices or proof of completed work.

## Round 3 facts and additional fix targets

- `backend/src/tickets/tickets.controller.ts:9-13`, `tickets.service.ts:8-15`, and schema SupportTicket store only creator/type/message/status; no exchange linkage, participant reply/evidence, decision reason, or dispute history exists. Admin resolution simply overwrites status (`admin.service.ts:49-53`). Implement dispute DTOs, participant-scoped case APIs, A20/A21 jurisdiction/conflict checks, and A33-A37 assigned evidence/adjudication/appeal/purge history, separate from generic tickets.
- The current swap map permits ACTIVE-to-CANCELLED without bilateral evidence, while partial handover is unrepresented. Prepare stage-aware cancellation guards in swaps service/DTOs and both clients. Preserve terminal records; request availability, competitor closure, and status changes must be atomic. Q17-Q19/Q22 specify behavior.
- Schema deletes cascade from users to exchanges and ratings; post deletion nulls exchange postId. These are schema semantics, not proof that user deletion is exposed as an endpoint. Implement A29/A37 snapshot/history protection, archival withdrawal, 180-day minimal redacted audit retention, 30-day final-closure attachment purge, PII minimization, and open-case/appeal/return/legal holds.
- `backend/src/notifications/notifications.service.ts` has recipient-scoped CRUD, but inspection found no exchange/overdue event producers or scheduled reminders. Prepare committed-event notifications, A23 idempotent reminder generation, and state-safe deep links. A reminder must never mutate fulfillment status.
- `backend/src/users/users.controller.ts:15-19` and `users.service.ts:23-36` accept direct phone changes without ownership verification. Route phone changes through the supervised verified workflow selected in Q26; invalidate affected grants and sessions rather than silently exposing a new phone under old consent.

## Round 3 — settled

Q17-Q32 recommendations were approved without exceptions; A17-A32 in PILOT_DECISIONS.md are authoritative. A31 excludes all anonymous free text/photos, not only unreviewed text. A40 resolves the former live-location ambiguity to snapshot-only; no tracking.

## Final inspection facts and fix packages

### P08 — Dispute outcomes, appeals, and supervised acknowledgements

The ticket schema/service lacks adjudicator, outcome, rationale, appeal, or decision history; resolution only sets resolved. Add dispute-specific case/decision/appeal records separate from SwapStatus, append-only decisions, participant access, jurisdiction and conflict checks, and atomic outcome application per A33/A34 after the notice windows and any independent consolidated review finish. Never forge confirmations, equate cancellation with return, or give ratings/completed-help credit for unfulfilled closure. Supervised participant statements are permitted only with verified speaker, actual explicit statement, source, time, and recording staff actor; staff recording is not staff consent.

Tests: forbidden unilateral completion, unresolved/lost-item closure without successful credit, preserved outstanding-obligation history, return reports while under review, unavailable/blocked participant, unauthorized decision, independent appeal review, duplicate appeal/actions, and no self-review.

### P09 — Concrete supervised proof and credential setup

Auth exposes only register/login/me; no invite/ownership proof/recovery flow exists. User verification defaults true and profile PATCH directly changes phone. Add scoped one-time challenge/setup records with hashed secrets, expiry, attempt limits, replay prevention, and generic error responses. A26/A35 require Super Admin authorization, supervisor-mediated phone proof, and in-person/pre-existing independent attestation for lost phones. Claimants set their own passwords through short-lived single-use setup/reset; staff never supplies a shared/master password. Revoke sessions and affected grants after credential/phone changes. Audit purpose/outcome, not raw challenge answers, credentials, or identity documents.

Tests: no account/phone enumeration, unverified invite activation, invitation/challenge/setup replay, expired or guessed challenge, insufficient lost-phone evidence, committee reset denial, phone-change proof, and immediate old-session/grant invalidation.

### P10 — Private evidence access and purge

`backend/src/upload/storage/storage.interface.ts:1-3` supports upload only; Supabase upload returns a public URL (`supabase-storage.service.ts:39-43`), and local storage returns /uploads paths. There is no private evidence read/deletion API or inspected retention job. Evidence cannot reuse public avatar/media exposure.

Add evidence metadata and explicit submit/share purpose, case-scoped upload/read authorization, private provider storage and durable fallback outside public static roots, validated/sanitized attachments, and deletion capability. Use authorized streamed reads with fresh case/account/assignment/conflict checks and private no-store responses; a stored URL alone is not access control. Audit evidence access without logging raw private contents. A36 separates shared/redacted participant material from restricted originals/internal notes. Apply A37 retention/purge across database references and actual-provider blobs, and account for backup/log retention and open-case/appeal/return/legal holds; retry failed deletion and report it rather than declaring success.

Tests: unrelated user/staff access denial, changed staff assignment/revoked account, guessed URLs, no public blob accessibility, scoped evidence submission, participant redaction, approved 30-day/180-day policy, open-case/appeal/return/legal hold, deletion failure/retry, hold/purge race, and restore without resurrecting accessible purged evidence.

### P11 — Honest initiative cancellation and lifecycle

The inspected initiative enum contains UPCOMING/ACTIVE/COMPLETED only; controller has no cancellation/update endpoint. Admin approval/rejection unconditionally sets ACTIVE/COMPLETED. Add A38/A39 independent revision-specific moderation decisions, reasoned CANCELLED lifecycle, versioned manual commands, venue-access revocation, locked material terms/capacity floor, membership history, and idempotent attendee notifications. Preserve uppercase initiative API/lowercase presentation mapping as its own domain. Never masquerade rejection/cancellation as completion, copy RSVPs to a replacement, or erase attendance history through recreation.

Tests: foreign-neighborhood/unauthorized curator, completed-to-cancelled rejection, cancelled join/venue denial, last-seat versus cancellation race, notification replay, cancelled event not successful history, immutable attendance snapshot, independent approval, and changed published venue/date requiring the chosen workflow.

## Final frontier — approved without exceptions

Q33-Q40 were approved on 2026-10-29. Explicit A33-A40 provenance is recorded in PILOT_DECISIONS.md; the table below is the settled requirement summary, not an open interview.

| Question | Decision | Approved requirement |
| --- | --- | --- |
| Q33 | Dispute outcomes and truthful closure | Moderator may lift review to resume, record settlement/escalation, or close unfulfilled as CANCELLED with a reason and preserved outstanding-obligation history. No forced COMPLETED/ratings. Actual verified statements from both participants, including supervised statements from blocked/unavailable users, may satisfy bilateral acknowledgement; staff cannot presume or invent either statement. |
| Q34 | Appeals | One consolidated appeal round: each party may submit once within seven days of decision notification, reviewed by an uninvolved Super Admin. Keep the original decision/evidence and treat adjudication as provisional; defer disputed terminal transitions until the submission window closes and any consolidated appeal is finally decided. Never revive an already terminal swap to implement an appeal. If no independent reviewer exists, leave adjudication on hold rather than self-review. |
| Q35 | Ownership/recovery proof | Invitation activation and normal recovery require a supervisor-mediated one-time challenge delivered to the invited/registered phone. Lost-phone recovery requires in-person verification plus independent attestation from a pre-existing verified neighborhood relationship and Super Admin approval; public profile facts alone are insufficient and insufficient proof is denied. Phone changes require new-number ownership proof and existing-number confirmation or the lost-phone process. Use short-lived single-use claimant-chosen credential setup/reset, not staff/shared passwords; avoid retaining government-ID scans by default. |
| Q36 | Staff/participant evidence visibility | Only assigned conflict-free moderator and explicitly assigned appeal/recovery Super Admin may read relevant restricted evidence, with purpose and read audits. Global role is not blanket private-file browsing. Participant-visible material is shared/redacted claims and decisions; restricted originals/internal notes require separate permission. Submission explicitly authorizes relevant case review, not public or counterpart disclosure; moderation alone grants no phone/location access. |
| Q37 | Private attachment retention | Private evidence remains while case/appeal or applicable legal hold is open; otherwise purge unnecessary attachments 30 days after final closure. Retain minimal PII-redacted outcome/access audit for the approved 180 days. Protect reads and purge blobs/references; backup/log policy must not silently retain or republish private evidence indefinitely. |
| Q38 | Initiative cancellation | Assigned curator or Super Admin may reasonedly cancel UPCOMING/ACTIVE events, never completed ones. Use honest initiative CANCELLED/cancelled lifecycle representation separate from moderation rejection. Notify attendees, stop joins and venue retrieval, preserve attendance history, and require a new event/new RSVP for rescheduling a cancelled initiative. |
| Q39 | Approval and material event changes | Independent assigned committee reviewer or uninvolved Super Admin approves before publication; curator manually starts/completes. Once members join, lock date/venue/material terms; cancellation plus a new initiative is required for material changes. Capacity cannot shrink below existing registrations; no automatic successful completion. |
| Q40 | Live-location wording | Keep pilot snapshot-only: deliberately selected meeting point, separate consent, no continuous/live GPS sharing or background tracking. A reference to consent for live location is not authorization to build tracking; enable it only through a separately approved future scope. |

All design frontiers are settled; these requirements remain unimplemented. PILOT_SPEC.md and PILOT_IMPLEMENTATION_PLAN.md consolidate the target and execution order. Test/deployment credentials, independent staff, SDK availability, durable-storage configuration, legacy mapping, backup restore, and retention controls remain verification/provisioning gates, not claims of readiness or facts to guess.

## Verification and completion criteria

This planning step is complete when A1-A40 provenance, normative specification, ordered file-owned work packages, migration safeguards, regression gates, and execution/release blockers are documented consistently. Application work remains unimplemented.

Pilot admission requires executed backend database concurrency/privacy/RBAC/auth tests, web behavioral verification, Flutter analyze/test/build, and real-backend mobile flows covering request creation, matching, consent, agreed completion, ratings, logout, blocked users and disputes/appeals. Include initiative privacy/cancellation, private evidence and 30/180-day retention/backup controls. Record revision, command, environment, result and artifacts; missing device/SDK/provider/staff access is BLOCKED. Storage retrieval, persistence and restore must be demonstrated. Actual implementation is the subsequent task, not this documentation consolidation.
