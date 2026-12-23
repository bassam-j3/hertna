# Haretna controlled-neighborhood pilot specification

**Status:** Final approved business scope, A1-A40, consolidated 2026-10-29. This is the target for implementation, not a report of implemented or verified behavior. No application execution is authorized by this documentation step.

**Authority:** [PILOT_DECISIONS.md](PILOT_DECISIONS.md) records approvals; this document consolidates their normative behavior and planned interface/data contracts. [PILOT_IMPLEMENTATION_PLAN.md](PILOT_IMPLEMENTATION_PLAN.md) orders execution. [PILOT_FIX_PLAN.md](PILOT_FIX_PLAN.md) preserves inspected gaps. [CONTEXT.md](../CONTEXT.md) is terminology only. Older contradictory specifications/checklist sign-offs are historical.

MUST/MUST NOT below are acceptance requirements. Names of new tables, fields, routes, and error codes are the concrete engineering baseline, not claims that they already exist. An equivalent implementation must preserve every invariant and both clients' tested contract; any business-scope change requires approval.

## 1. Product scope and exclusions

- Controlled admission in explicitly enabled pilot neighborhoods; no unrestricted launch. Residents may register themselves, but only read until the neighborhood committee verifies them (A49). Prisma/PostgreSQL through NestJS is authoritative. Supabase is a storage adapter, not a parallel domain schema.
- Every user-created post is `REQUEST`, including temporary loans, donations, and services. Use requester/helper; borrower/lender only describe loan participants. The requester states the kind of help at creation (A46) and the terms inherit it; the terms add the return date of a loan. A legacy `OFFER` database enum may remain but cannot enable creation or pilot browsing of offers.
- Mobile is a regular-user client: account, requests, coarse map, exchanges, grants, disputes/appeals, ratings, and real notifications. It also reads, joins, and leaves initiatives (A43). No admin, user management, initiative curation, privileged registration selector, preset login, or mock authentication.
- Web includes the regular-user experience plus role-scoped administration and initiatives. UI availability is not backend authorization. Unsupported mobile staff actions remain absent; declaring a client type is not a security control.
- Chat is explicitly coming soon. No fabricated conversation, presence, delivery, campaign success, locations, or reputation. Coordination uses separately consented phone information.
- Location sharing is a voluntarily chosen meeting-point snapshot only. No continuous GPS sharing, background tracking, automatic home-location disclosure, or arbitrary-point browse-distance probes.
- Use the supplied branding asset `frontend/public/haretna_logo.png`; package that same approved artwork for mobile rather than substituting a new logo.

## 2. Actors and authority (A4, A21, A26, A30, A34, A36)

Roles are `user`, `committee`, `super_admin`. Account status, admission, enabled neighborhood, session validity, jurisdiction, assignment, and conflict checks apply in addition to role checks.

| Action/resource | Regular admitted user | Committee | Super Admin |
| --- | --- | --- | --- |
| Browse enabled pilot requests | Safe authenticated projection | Same projection | Same projection; global role does not unlock private browse fields |
| Own account/request/exchange | Ownership/participation rules | Same when participating | Same when participating |
| User/ticket/initiative moderation list and ID mutation | Denied | Assigned neighborhood only; minimum necessary fields | Global jurisdiction, audited purpose |
| Role and neighborhood-assignment changes | Denied | Denied | Exclusive authority; no self-service registration escalation |
| Sanction privileged peers or handle own case | Denied | Denied; escalate | Only authorized, uninvolved action; no self-review |
| Verify or reject a self-registered account (A49) | Denied | Assigned neighborhood, never oneself | Any neighborhood |
| Issue invitation/authorize recovery/phone change | Denied | May recommend or verify neighborhood eligibility, not reset | Authorized supervised process only |
| Restricted case file read | Not by participation alone | Assigned, conflict-free case/purpose only | Explicit case/appeal/recovery assignment and conflict-free purpose only |
| Appeal review | Denied | Denied | Uninvolved assigned reviewer, not original adjudicator/participant |
| Initiative curation | Denied | Assigned neighborhood | Global jurisdiction |
| Initiative publication approval | Denied | Independent assigned reviewer | Uninvolved reviewer, never self-approval |

No assignment means no committee jurisdiction. Derive role/status/assignments from current server records, not request bodies, stale JWT claims, or UI flags. Existing exchange jurisdiction stays with the request's snapshotted canonical neighborhood even after a user moves. New assignments cannot silently transfer or authorize a conflicted existing case. If neutral moderation or appeal staffing is unavailable, hold/escalate; never broaden access as a workaround.

Blocking immediately rejects login, refresh, and every normal authenticated read/mutation, even with an unexpired access token. Revoke all sessions. A blocked participant's outstanding loan is handled through authorized staff and actual supervised statements, not a special participant-token bypass. Blocking does not delete history, erase obligations, or imply fulfillment. Audit administrative actions with actor, purpose, target, result, and time; do not include credentials/raw private snapshots.

## 3. Admission, credentials, and sessions (A9, A10, A25, A26, A35)

### Admission and recovery

A resident may instead register without an invitation and be verified by the neighborhood committee (A49). The steps below describe the invited path and recovery.

1. Super Admin issues an unpredictable, hashed-at-rest, single-use invitation bound to normalized phone and enabled canonical neighborhood. It expires seven days after issuance. Invites do not confer a selectable role; activation creates a regular user.
2. An authorized supervisor mediates a one-time challenge delivered to that invited/registered phone. Record verification outcome, authorizer, and purpose; do not log challenge secrets. Possession of an invitation alone is not phone verification.
3. Activation consumes verified proof, invitation, and short-lived setup credential atomically. The claimant chooses the password; staff never shares, chooses, or learns a reset/master password. No automatic unverified account activation or fabricated email. Email remains optional.
4. Normal recovery requires registered-phone challenge plus Super Admin authorization. Lost-phone recovery requires in-person verification and independent attestation from a pre-existing verified neighborhood relationship, followed by Super Admin approval. Public profile facts alone are insufficient. Record minimal proof references/results, not routine ID scans.
5. Phone change requires new-number ownership proof plus existing-number confirmation or the lost-phone process. Generic profile PATCH MUST NOT change phone directly. Enforce unique normalized phone atomically.
6. Credential recovery/change and blocking revoke all existing sessions; phone/identity/meeting data changes invalidate the affected grant versions before subsequent reads. Existing exchanges/history are not erased.

All public admission/recovery endpoints use generic non-enumerating failures, rate limiting, bounded attempts, expiry, one-time consumption, and purpose/account binding. Engineering baseline: phone challenges expire after 10 minutes with at most five failed attempts; setup/reset credentials expire after 15 minutes. These limits may be tightened, never replaced with indefinite or reusable credentials. A supervised delivery procedure and independent attestation staff are operational release gates; do not claim an SMS integration exists without implementing/verifying one.

### Sessions and credential transport

| Property | Web | Mobile |
| --- | --- | --- |
| Access lifetime | 15 minutes, capped by absolute session end | Same |
| Absolute session end | Seven days after authentication | 30 days after authentication |
| Credentials | Secure HttpOnly cookies; no tokens in localStorage or JS response bodies | Bearer access and refresh credentials in secure storage only |
| Renewal | Atomic rotating refresh tokens; cannot extend absolute end | Same; one in-flight refresh per client |
| CSRF | SameSite cookies plus explicit CSRF token and exact origin validation on cookie-authenticated unsafe requests, including login/refresh/logout | No cookie-auth fallback or CSRF bypass; explicit mobile bearer transport |
| Logout | Current device/session or all sessions | Same; clear all user-scoped providers and private cached material |

Prefer same-site HTTPS web/API deployment with `SameSite=Lax`, host-only cookies and configured paths; if actual domains require cross-site cookies, verify Secure/SameSite/CORS/CSRF behavior in real browsers before release. Do not silently weaken protections to make deployment work. Exact allowed web origins are mandatory; originless bearer requests are allowed for mobile, but originless cookie-authenticated unsafe requests are not a CSRF escape hatch. Reject ambiguous/mixed credential transport. Refresh credentials never authorize domain endpoints.

Access JWT contains identifiers such as `sub`, `sid`, audience/issuer, issue/expiry time; it MUST NOT contain phone, password hashes, or private profile fields. Every authenticated request checks current account/admission and server session revocation/absolute expiry. A role/status cache cannot extend blocked access.

Store refresh hashes and consumed-token lineage. Reuse revokes the affected session family; it does not merely reject that single token. Concurrent clients serialize their own refresh; a duplicated consumed token is still reuse. Logout-all/recovery/block revoke all families. Network loss is not an authentication rejection: cached reading may remain clearly offline and redacted, but grants, phone/identity/meeting data, evidence, and protected mutations require fresh authorization. Never queue protected offline mutations. Expired/revoked/blocked denial clears private account state; account switching cannot retain another user's data.

## 4. Privacy and truthful browse (A3, A8, A12, A16, A24, A31, A32)

### Audience projections

| Audience/endpoint | Allowed | Forbidden |
| --- | --- | --- |
| Own authenticated profile | Own verified phone/account facts, current sessions/capabilities where needed | Password hash, challenge/refresh/reset secrets, unrestricted internal user records |
| Unrelated authenticated browse | REQUEST fields, canonical neighborhood/centroid, distance band, truthful availability | Phone, private user/post coordinates, precise meeting/venue data |
| Anonymous request browse, detail, favorites, alerts, nested objects | Author-written title/description (A42) or generated structured content; no identifying author fields | Author/account IDs, names, avatars, profile/rating links, personal aggregates, photos, tags/location strings |
| Participant exchange list/detail | Exchange aliases, own role, status, accepted terms, confirmations, case hold with its open case ID, ratings received and given (score, comment), allowed actions | Automatically embedded counterpart phone/name/avatar/meeting point or unrestricted `User` objects |
| Authorized counterpart disclosure read | Only independently granted scopes, matching current data versions and state | Reciprocal or assumed consent; private profile link that expands the identity grant |
| Moderation lists | Minimal scoped identifiers/coarse facts and case metadata needed for work | Automatic private files/contact/location via global or committee role |
| Evidence read | Assigned reviewer original, or explicit shared/redacted participant variant | Public URLs, bucket keys, restricted originals in counterpart lists |

Use explicit Prisma `select` and audience-specific response constructors, including successful mutations, nested ratings, errors, uploads, avatars, admin actions, favorites, and notifications. Deny unauthorized ID probing without revealing record existence. Identity grants share the specified name/avatar snapshot only, not blanket access to a private profile or historical rating graph. General profile/rating endpoints cannot bypass anonymous projections or grants.

Anonymous creation/edit accepts the same title, description, category, urgency, and canonical neighborhood as an ordinary request (A42). Photos, tags, location strings, and coordinates are rejected, including on PATCH, and an ordinary request cannot be switched to anonymous. The older structured input (controlled category/need codes and quantity, with no text) remains accepted and renders from approved templates; the two inputs cannot be mixed. Legacy identifying anonymous content stays quarantined, not silently published.

Helpers may apply to a structurally safe anonymous request (A41). The exchange links the accounts server-side only: every projection the helper can reach (exchange snapshot, notifications, ratings and reputation, case view, evidence) names the requester only by exchange alias and shows the request's public title. Identity, phone, and meeting point reach the helper only through the A24 consent grants; acceptance discloses nothing. Once any application exists, the requester cannot turn the request back into an ordinary (named) one.

Browse is authenticated and restricted to enabled pilot neighborhoods. The default (Home) feed lists only `OPEN` requests authored by other residents; the caller's own requests, in any non-archived state, are listed only under `scope=mine`, and a request leaves every Home feed as soon as it is no longer `OPEN` (matched, closed, fulfilled, archived). Manual selection of an enabled `originNeighborhoodId` works without GPS. Compute distance from canonical origin/destination centroids; return `<1`, `1-3`, `3-5`, `5-10`, `10+` km (lower bound inclusive, upper bound exclusive), not raw precise distances or personal coordinates. Missing centroid returns `distanceBand: null` with unknown presentation. Unknown legacy neighborhood is not invented or made browse-eligible. Reject arbitrary `lat/lng` origin queries and caller-authoritative distance. Maps show neighborhood centroids/coarse clusters, not random pins or coordinate offsets. Known-to-be-wrong stored default cities/neighborhoods need verified backfill, not blanket assignment to Damascus.

### Directional grants

Scopes are independently `IDENTITY`, `PHONE`, `MEETING_POINT`; owner grants to that exchange's counterpart only. Store owner, recipient, scope, immutable data-version reference, grant/revoke timestamps. Default denied. Reads never create, renew, or restore a grant.

A read checks requester is the intended counterpart, both participants are eligible, the exchange is ACCEPTED/ACTIVE, the grant is unrevoked, and the referenced data version is current. Changing shared data invalidates affected grants and requires explicit fresh consent; identity consent is separate from phone consent. Revocation, terminal transition, block, or archival privacy policy removes future retrieval. Use private no-store responses and avoid persisting disclosures in offline caches. Users must be told that revocation cannot erase already-seen information. Staff moderation role does not override grants. Private evidence incidentally containing contacts remains restricted case material, not a contact lookup route.

## 5. Requests, matching, terms, and lifecycle (A5-A7, A17-A23, A28-A30, A33)

### Availability and acceptance

Request availability is separate from `SwapStatus`: planned `OPEN`, `MATCHED`, `CLOSED_UNFULFILLED`, `FULFILLED`, `ARCHIVED`. Applications are accepted only for an eligible OPEN request. Withdrawal/decline of a pending application does not close the request. Owner archival prevents new matching but preserves existing exchange/return/evidence work.

Require a real post ID; derive requester, neighborhood jurisdiction, and safe post snapshot server-side. Reject self-help, duplicates for the same live post/helper, fabricated counterpart IDs, and ineligible accounts. Multiple PENDING applications are permitted; exactly one ACCEPTED/ACTIVE winner per request. Acceptance locks the request, validates exact proposed terms and versions, selects the winner, sets MATCHED, and closes every losing PENDING application as CANCELLED with `NOT_SELECTED`, all in one transaction. Losers receive real notifications but no penalty, rating eligibility, or successful-help credit.

No automatic promotion of a runner-up. Only requester-controlled reopening after cancellation of the selected exchange before any handover claim is allowed. The reopening record references that eligible cancellation, changes availability to OPEN, and permits new application records/new grants. It never resurrects a swap, restores consent, or reopens a fulfilled/post-handover request.

### Terms and confirmations

Helper proposes a versioned terms snapshot: `assistanceKind: LOAN | DONATION | SERVICE`, `returnRequired`, optional planned start, loan-only due date, and optional free-text conditions (empty when omitted, at most 4000 characters). Loan requires a return obligation and due date; donation/service forbid loan-return fields. `assistanceKind` is inherited from the request's `assistanceType` (A46): it may be omitted, and a different value is refused with 400 `ASSISTANCE_TYPE_MISMATCH`. Only a request that never stated a type (`null`, written before A46 or by an older app) takes the helper's choice, which is then required. Do not infer assistance kind from category, urgency, or old required dates.

Requester accepts an exact current proposal/version. Store accepted version immutably. Helper-proposed amendments require both participants' explicit agreement to that exact changed version before replacing the current accepted version. Existing terms remain in effect until both agree; historical handover/return evidence is never rewritten. Term amendments cannot retroactively invalidate an actual handover claim or create success. Reminders use the current agreed loan due date and cancel stale reminder work when an amendment takes effect.

Confirmations record participant, phase (`HANDOVER`/`FULFILLMENT`), accepted terms version, statement/source, and time. A first handover claim alone blocks ordinary cancellation. Both handover acknowledgments complete a donation or service: the exchange passes through ACTIVE to COMPLETED in one transaction, and each participant's `FULFILLMENT` record repeats their own handover statement (A45). For a loan they move ACCEPTED to ACTIVE; both `FULFILLMENT` acknowledgments, which mean the confirmed return, then move ACTIVE to COMPLETED. Fulfillment before bilateral start is not an implicit skipped stage; record start acknowledgments first. Staff may record actual verified supervised participant statements, never synthesize them or set COMPLETED directly.

### Actor/evidence transition matrix

| From / command | Actor | Preconditions | Result |
| --- | --- | --- | --- |
| PENDING / propose terms | Application helper | Current application; valid terms; OPEN request | New proposal, still PENDING |
| PENDING / accept | Requester | Exact proposal/version; eligible request/participants; no winner/hold | ACCEPTED; MATCHED; losers CANCELLED atomically |
| PENDING / withdraw or decline | Helper or requester respectively | Live application | CANCELLED with reason; no success credit |
| ACCEPTED / report handover | Each participant for self | Current accepted terms; no forged speaker | First claim stays ACCEPTED and blocks ordinary cancellation; when not held, both claims yield COMPLETED and request FULFILLED for a donation/service, or ACTIVE for a loan (A45) |
| ACCEPTED / cancel | Either participant | No handover claim whatsoever; no unresolved case hold | CANCELLED; CLOSED_UNFULFILLED; requester may explicitly reopen |
| ACCEPTED/ACTIVE / amend terms | Helper proposes; both approve | Exact version, valid amendment, no adjudication bypass | New accepted version only after both approvals; no lifecycle shortcut |
| ACTIVE loan / report return (`fulfillment`) | Each participant for self | Actual return; current accepted terms | First stays ACTIVE; both yield COMPLETED if no case/appeal hold; request FULFILLED |
| ACCEPTED with claim or ACTIVE / ordinary cancel | Neither | Handover reported | Denied; use dispute/return process |
| Nonterminal / open dispute | Participant; authorized staff intake for verified claimant | Exchange linkage, jurisdiction, assignment/conflict rules | Case hold; swap lifecycle unchanged |
| Under case hold / evidence or supervised statement | Participant for evidence; assigned supervised recorder for statements | Authorized actual statement, private evidence policy | Record only; no ordinary completion/reassignment. Every ordinary participant step is refused with `CASE_OPEN` (A48) |
| Under case hold / final outcome | Assigned moderation module | Appeal requirements complete; truthful statements; locked current exchange | Resume or justified unfulfilled CANCELLED; successful completion only via verified bilateral lifecycle evidence |
| COMPLETED/CANCELLED / lifecycle command | Nobody | Terminal | Denied; no resurrection or terms/consent renewal |

A case held on ACCEPTED may collect supervised handover evidence; RESUME then applies a handover both sides confirmed (A45, A48). Final reconciliation applies permitted stages in order, never a direct ACCEPTED-to-COMPLETED jump. Terminal case/history reports may be recorded without changing terminal swap status; they do not revive matching or consent.

All request availability, swap status, confirmations, case holds, grants, and transactional notification events use one shared locking/version discipline. Parent request lock precedes swap/case rows; stable child lock ordering prevents competing winners, accept/cancel races, dispute/complete races, and lost acknowledgments. Reads followed by unconditional update-by-ID are insufficient. Persist database uniqueness as a second defense. Stale/conflicting versions return 409 with safe current state; clients refetch, not fabricate success.

Overdue dates and silence never auto-complete/cancel/penalize. Generate action-needed notifications, loan-due-minus-one-day/due-date reminders, then at most one overdue reminder per exchange/recipient/day. Recheck current state, due-version, eligibility, and audience at delivery; use retry-safe recipient-specific events. Reminder clicks never mutate lifecycle.

## 6. Disputes, appeals, and obligations (A20, A21, A29, A30, A33-A37)

Cases are exchange-linked, distinct from generic SupportTicket intake and swap lifecycle. Preserve jurisdiction, submissions, assignments/conflicts, decisions, participant notices, holds, and appeal history. Planned case phases: `OPEN`, `UNDER_REVIEW`, `DECISION_PROVISIONAL`, `APPEAL_REVIEW`, `CLOSED`; disposition (`RESUME`, `SETTLEMENT`, `ESCALATE`, `CLOSE_UNFULFILLED`) is separate from phase. A final settlement without bilateral fulfillment remains unfulfilled, not successful credit. Escalation is not final closure.

1. Opening a case serializes against acceptance/completion and pauses ordinary completion/reassignment. It does not revoke the ability to report evidence or return. Enforce the request's snapshotted neighborhood, conflict-free assignment, and participant access.
2. Restricted originals/internal notes remain restricted; participants receive explicit shared/redacted variants and reasoned decisions. Submission authorizes relevant case review, not automatic public/counterpart release.
3. Moderator records a reasoned provisional decision. Persist when each participant is notified; deadline is seven days after that party's verified decision-notification event. A failed/unknown notice cannot silently start its clock. For blocked users, use documented supervised notification, not a presumed app read. Consolidated window ends at the later participant deadline; neither silence nor unavailable staff constitutes an acknowledgment.
4. Each party may submit once within their deadline. Keep both submissions in one appeal round. An explicitly assigned uninvolved Super Admin reviews after the submission window closes; no second automatic seven-day window on appeal verdict and no self-review. If no independent reviewer is available, keep the case held.
5. Defer disputed terminal transitions until both notice windows close and any appeal review reaches final verdict. Preserve the original decision/evidence and append appeal findings. Never temporarily terminalize and then revive a swap to implement appeal.
6. Apply final outcome atomically with current swap/request/obligation state. Resume lifts the hold without inventing fulfillment; escalation retains the hold. Unfulfilled closure uses CANCELLED, gives no rating/help credit, and preserves outstanding return obligations. Verified bilateral statements can support truthful completion only through the normal ordered lifecycle. Actual return can be recorded separately even when successful completion remains unavailable.

An `ExchangeObligation` tracks required return and actual verified return independently of terminal status. An unresolved obligation surviving cancellation/block remains visible only in authorized history/moderation; it does not automatically become returned, reopen the original request, or expose contacts. Open return handling preserves necessary evidence under a recorded hold. No retention job erases an outstanding supervised case as a side effect of account deletion.

## 7. Initiatives: web curation, resident participation on web and mobile (A43), approval and lifecycle separated (A11, A27, A38, A39)

- Lifecycle API values `UPCOMING`, `ACTIVE`, `COMPLETED`, `CANCELLED` map explicitly to lowercase presentation. Moderation values `PENDING`, `APPROVED`, `REJECTED` are separate. Rejection never maps to completed; approval publishes UPCOMING, not ACTIVE.
- Create/edit in assigned neighborhood by curator; independent assigned reviewer or uninvolved Super Admin approves the exact material revision. No self-approval, organizer-ID spoofing, foreign-neighborhood mutation, or unrestricted user curation.
- Authenticated browse shows approved initiatives in enabled neighborhoods with coarse neighborhood, counts, and own membership, not attendee identities or venue. Rejected/pending material is available only to authorized curator/reviewer. Cancelled history is honest, not successful attendance.
- Eligible admitted users join/leave approved UPCOMING only. Use explicit idempotent membership commands, unique event/user records, and one event lock for joins, leaves, capacity, approval, start, and cancel. No waitlist. Concurrent last-seat joins cannot exceed capacity. ACTIVE freezes membership.
- Curator explicitly authorizes publication of the organizer-designated exact venue to joined members. Retrieve through an authorized no-store endpoint only for current joined membership in approved UPCOMING/ACTIVE. No general-list venue/roster leak. Curator editing and assigned reviewer work use separately scoped curation access, not public venue retrieval.
- Once anyone joins, persist a material lock; date, venue, material conditions cannot be changed even if all later leave. Material changes require cancellation/new initiative/new independent approval/new RSVP. Before anyone joins, changing an approved material revision requires renewed independent approval. Capacity floor is current registrations; no forced attendee removal.
- Curator manually starts approved UPCOMING and completes ACTIVE. No time-driven success. Assigned curator/Super Admin may reasonedly cancel UPCOMING/ACTIVE, never COMPLETED. Cancellation halts joins and venue retrieval and produces idempotent attendee notifications; preserve membership/attendance history. A cancelled event cannot be rescheduled in place.

## 8. Reputation, storage, and retention (A13-A15, A28, A29, A36, A37)

### Ratings and real metrics

One integer 1-5 counterpart rating per author per verified COMPLETED exchange. Derive target from authenticated participation; reject unrelated/self/cancelled/unfulfilled/duplicate ratings and out-of-range/fractional values. Require exchange ID. Completed-help count counts verified completed exchanges where the user was helper; rating mean/count use actual eligible ratings. Empty mean is null, count/help count is zero. The rated person, and nobody else, is notified (A48). Phone verification is not trustworthiness. Anonymous browse suppresses personal aggregates, author-linked ratings/comments, and profile traversal. Legacy unilateral COMPLETED statuses or synthetic defaults are not verified completion; quarantine ambiguous ratings/history from successful metrics.

### Durable media and private evidence

Keep existing automatic Supabase-to-local fallback, but expand storage capability from upload-only to durable write, authorized read, and idempotent delete. Persist `{provider, bucket, key, visibility, size, mediaType, checksum}` so reads/deletes use the provider that actually stored the file; never assume all uploads live in Supabase. Public avatar/ordinary request images and private evidence are distinct storage classes. Anonymous requests accept no public images.

Validate size, actual media type, image decoding/metadata stripping, filenames/keys, and path containment. Use non-guessable provider keys and configured durable directories with public/private separation. Private evidence/originals MUST NOT use Supabase public buckets/getPublicUrl or anonymous local static routes. Evidence uploads are linked to authorized case/assignment and purpose before write; review upload failures/orphan cleanup without exposing content. Stream evidence through current authorization, audited reads, private no-store headers, and the correct shared/redacted variant. No permanent public or stale signed URL acts as authority.

Report success only after durable write and a supported retrievable reference. If primary fails and durable local fallback is available, store/retrieve locally. If both fail or the fallback is ephemeral/unreachable, return explicit failure without false success. Read/delete failure MUST NOT silently switch to an unrelated provider or claim purge. Verify persistence across restart/replacement and documented disk-loss restore; configured volume alone is not recovery proof.

### Retention clocks and holds

| Material | Rule |
| --- | --- |
| Ongoing exchange/case/appeal/evidence | Archive instead of cascading deletion; preserve only necessary evidence under open-case/appeal/return/legal holds |
| Shared identity/phone/meeting data | Revoke future access immediately when grant/state/account invalidates; promptly remove unnecessary raw snapshots, retaining only necessary restricted evidence under explicit holds |
| Unnecessary private case attachments | Purge blob and DB storage reference 30 days after final closure, absent hold; appealed/provisional decision is not final closure |
| Minimal closed history/outcome/access audit | PII-redacted retention for 180 days from final closure, then purge/anonymize absent an applicable hold |
| Backups/logs | Document bounded retention and access, provider deletion/backup limits, and restore-time purge enforcement; no credential/private payload logging or indefinite accessible copies |

Deletion is retryable and observable: mark pending purge, remove all known original/redacted/derived blobs, then remove sensitive DB references; keep only non-content purge receipt/audit needed for retention. Failures remain pending and alerted, not marked successful. Hold creation and purge eligibility serialize on case/file records; a committed hold prevents irreversible deletion. A later hold cannot restore legitimately purged data. A restore runs the purge ledger before reopening access so files cannot reappear. Legal holds require authorized purpose, owner, review/expiry; never indefinite holds with no reason. Sensitive backup guarantees must be verified operationally before admission.

## 9. Planned authoritative data contract

All identifiers are opaque; server timestamps are UTC. Existing `SwapItem.borrowerId/lenderId` may be mapped to requester/helper through an adapter during expansion, but wire meaning is requester/helper. One schema owner coordinates these changes in `backend/prisma/schema.prisma` and reviewed forward migrations.

| Entity/change | Required fields/invariants |
| --- | --- |
| `Neighborhood` | ID, city/name/slug, pilotEnabled, nullable centroid pair; canonical unique city/slug; missing is unknown |
| `CommitteeAssignment` | userId/neighborhoodId unique; grant/revoke actor/time; no implicit default jurisdiction |
| `User` | Normalized unique phone, canonical neighborhoodId, typed role/status/admission, phoneVerifiedAt, auth/identity/phone data versions; no synthetic trust/help/verified defaults |
| `Invitation`, `PhoneChallenge`, `CredentialSetup`, `RecoveryCase` | Purpose/subject/phone/neighborhood binding, secret hashes, expires/consumed/revoked timestamps, attempts, authorizer/verification/attestation references; no plaintext credentials or default ID scans |
| `AuthSession`, `RefreshCredential` | userId, transport/client class, family/session ID, authenticatedAt, absoluteExpiresAt, revokedAt/reason; refresh hash, generation/parent, consumedAt; unique hashes and atomic consume |
| `Post` | REQUEST, neighborhoodId, nullable `assistanceType` (LOAN, DONATION or SERVICE; null = not stated, A46), validated content, optionally anonymous (A42), availability, version, archival time, matchedSwap reference; no caller-authoritative distance |
| `SwapItem` | Required valid post link for new rows, participant IDs/aliases, snapshotted neighborhoodId and safe request context, status/version, currentAcceptedTermsId, terminal reason/time, verification provenance; no cascade loss of active history |
| `ExchangeTerms`, `TermsAcknowledgment` | Immutable version per swap, proposer, assistanceKind, returnRequired, optional plannedStart, loan-only dueAt, conditions, agreement actors/times; one accepted current version |
| `ExchangeConfirmation`, `ExchangeObligation`, `RequestReopening` | Actual speaker/phase/source/terms-version/time, supervised recorder/verification reference; independent return obligation/proof; explicit eligible reopening provenance |
| `DisclosureSnapshot`, `ConsentGrant` | Exchange/owner/scope/version, minimal protected value, owner/recipient/version-bound grant, grant/revoke timestamps; grants never inferred and stale data never disclosed |
| `DisputeCase`, `CaseAssignment`, `CaseSubmission` | swapId, jurisdiction snapshot, phase/version/hold, purpose-bound conflict-free assignments, shared/redacted/restricted visibility and submission provenance |
| `DisputeDecision`, `DecisionNotice`, `AppealSubmission`, `AppealReview` | Append-only decision/reason/outcome, per-party notice/deadline, unique party/decision appeal, one consolidated round, uninvolved reviewer/findings/finalized time |
| `StoredObject`, `CaseEvidence`, `RetentionHold`, `PurgeTask` | Provider/key/visibility, case and variant linkage, read purpose/retention dates, explicit holds, deletion progress/retries/receipt; private keys never returned to browse |
| `CommunityInitiative` | Canonical neighborhood, version/materialRevision, moderation state/reviewer/reviewedRevision, lifecycle incl. CANCELLED, zoned schedule serialized UTC, capacity, materialLockedAt, protected venue/publication consent, cancel reason/actor/time |
| `InitiativeParticipant`, `InitiativeEvent` | Unique user/event membership, joined/left timestamps and ACTIVE freeze snapshot; preserved lifecycle/attendance history, no RSVP transfer to new events |
| `Rating` | Required verified exchange link for new eligible ratings, author/derived counterpart, integer value; unique author/exchange; optional comment never leaks anonymous identity |
| `AuditEvent`, `OutboxEvent`, `NotificationDelivery` | Minimal redacted actor/purpose/result and retention, transaction-linked dedup keys, recipient-specific event/deadline/version, processing retries; no private payload/secret log |

Database defenses include partial unique winner index on `swap_items(postId)` where status is ACCEPTED/ACTIVE; partial unique live application on `(postId, lenderId)` where PENDING/ACCEPTED/ACTIVE during legacy-column mapping; requester != helper check; unique `(swapId, termsVersion)`, `(swapId, phase, participantId, termsVersion)` acknowledgments, `(decisionId, partyId)` appeal, `(swapItemId, authorId)` rating, and `(initiativeId, userId)` membership. SQL checks enforce integer rating 1-5, positive capacity, valid terms and centroid/coordinate ranges. Prisma schema alone does not express all partial indexes; migration SQL and integration tests must verify them. Reservation/hold state additionally prevents matching after cancelled post-handover exchanges with obligations.

Retain active-case relational integrity: replace destructive cascades with archival/restrict/pseudonymization policy. Do not drop old columns/enums or require unmapped legacy non-null fields until reviewed inventory/backfill is complete. Existing rows lacking proof are read-only/quarantined, never silently granted verified completion, consent, role, or geography.

## 10. Planned HTTP interface contract

Base `/api`; all routes below are planned additions/replacements unless already present. Controllers are thin adapters over auth, audience, exchange, moderation, storage, and initiative modules; authorization/transactions live behind their shared interface, not duplicated across clients/admin routes.

Common mutation contract: actor from authenticated server context; validated whitelisted body; `expectedVersion` for versioned resources and `Idempotency-Key` for creations/retriable domain commands. Key is scoped by actor/session purpose/resource/action and request hash, never cross-user replay. Same successful domain request returns the original safe result; different payload under same key conflicts. Authorization is still rechecked and cannot replay private content after revocation. Secret-issuing and one-time credential-consumption routes follow their explicit auth rules instead: never cache plaintext token/reset/invitation responses for general replay, and never let idempotency hide consumed-refresh reuse or restore a consumed challenge/setup credential. 400 invalid input, 401 missing/expired/revoked auth, 403 blocked/unadmitted or forbidden capability, 404 inaccessible/not found, 409 stale version/conflict/capacity, 429 attempt/rate limit, 503 unavailable durable storage. Error bodies expose stable safe codes, not DB records or secrets.

### Authentication and supervised administration

| Route | Contract |
| --- | --- |
| `POST /auth/login` | Phone/password plus explicit web/mobile transport; web cookies + safe user/session metadata only; mobile access/refresh credentials + expiries + safe user |
| `POST /auth/refresh` | Web protected refresh cookie or explicit mobile refresh credential; atomic rotation; no lifetime extension |
| `GET /auth/me`, `GET /auth/sessions` | Current safe profile/capabilities or own device/session metadata, never refresh hashes |
| `POST /auth/logout`, `POST /auth/logout-all` | Server revocation + cookie clearing/client invalidation; CSRF for cookie transport |
| `POST /auth/register` | Retained only as invite-bound activation using invitation/proof/setup credentials and claimant-chosen password; self-assigned roles are ignored |
| `GET /auth/signup/neighborhoods` | Public; ID, city, name and slug of the enabled neighborhoods for the sign-up form |
| `POST /auth/signup` | Open self-registration (A49): `name`, `phone`, `neighborhoodId`, `password`. Creates a `PENDING_VERIFICATION` resident and a normal session; `verificationStatus` is also on login and `GET /auth/me`. Refusal details: `NAME_INVALID`, `PHONE_INVALID`, `PASSWORD_INVALID`, `NEIGHBORHOOD_INVALID`, `PHONE_ALREADY_REGISTERED`, `INVITATION_PENDING` |
| `GET /admin/registrations` | Staff, own scope; waiting self-registrations oldest first, then the 20 latest decisions |
| `POST /admin/registrations/:id/approve`, `POST /admin/registrations/:id/reject` | Committee of that neighborhood or Super Admin; decides once (`REGISTRATION_ALREADY_DECIDED`), except that a rejection may later be approved; audited, and the resident is notified |
| `POST /auth/recovery/request/mine` | Signed-in resident, own account only (A44): returns the case reference and whether one was already open; staff accounts are refused; a new number already in use is recorded and flagged to Super Admin only, never disclosed to the caller, and cannot be authorized; another new number opens another case, at most three |
| `GET /admin/recoveries/summary` | Staff; number of undecided cases in the caller's own scope, shown on every dashboard tab |
| `POST /auth/recovery/request`, `POST /auth/credentials/setup` | Generic supervised intake, single-use authorized proof/reset completion; no account enumeration |
| `POST /admin/invitations` | Super Admin only; normalized phone, neighborhood; secret delivered once through supervised process, audit redacted |
| `POST /admin/phone-challenges`, `POST /admin/phone-challenges/:id/verify` | Authorized supervised delivery/verification; account/purpose binding, bounded attempts, no reusable verified flag |
| `GET /admin/recoveries/:id/witnesses` | Super Admin; residents of the case's neighborhood the approval would accept as witness: ID, name, phone, earliest accepted relationship date |
| `POST /admin/recoveries/:id/authorize` | Super Admin; minimal verified proof/independent attestation; issues claimant-only single-use setup authority |
| `POST /admin/phone-changes/:id/authorize`, `POST /auth/phone-change/complete` | Existing/new proof or lost-phone process; atomic unique change, revocation/version invalidation |
| `PATCH /admin/users/:id/role`, `PUT /admin/users/:id/neighborhood-assignments` | Super Admin exclusive; validated target and assignments, current authorization checked |
| Scoped admin lists/status commands | Committee jurisdiction and privileged-target checks at query AND action; safe responses, audited action and immediate block revocation |

Cookie CSRF acquisition is `GET /auth/csrf` with non-secret token bound to pre-auth/session context; token must accompany unsafe web commands. Staff challenge delivery requires a real supervised channel/procedure; these endpoints do not themselves prove delivery.

### Requests and exchanges

| Route | Contract |
| --- | --- |
| `GET /neighborhoods`, `GET /posts`, `GET /posts/:id` | Authenticated enabled-neighborhood browse; `originNeighborhoodId`, pagination/category; REQUEST and audience-safe serialization, `distanceBand`/centroid only |
| `POST /posts`, `PATCH /posts/:id`, `POST /posts/:id/archive` | Owner; validated content; anonymous requests refuse photos, tags, and location (A42); `assistanceType` stated by the requester and fixed (409 `ASSISTANCE_TYPE_LOCKED`) while an application is pending (A46); archive retains linked active evidence |
| `POST /posts/:id/reopen` | Owner, expectedVersion and eligible cancelled selected exchange ID; explicit pre-handover reopening only |
| `POST /swaps`, `GET /swaps/my-swaps`, `GET /swaps/:id` | Create application with `postId` and valid proposed terms; server derives parties; participant-safe snapshot with `status`, `version`, `myRole`, `terms`, `confirmationState`, `caseHold`, `allowedActions` |
| `POST /swaps/:id/terms` | Helper immutable proposal/amendment; kind inherited from the request (A46); accepted current version remains until bilateral agreement |
| `POST /swaps/:id/accept` | Requester accepts exact `termsVersion` and current swap/request version; atomic winner/competitor transaction |
| `POST /swaps/:id/terms/:version/acknowledgments` | Self acknowledgment of exact amendment, no participant-ID spoofing |
| `POST /swaps/:id/handover`, `POST /swaps/:id/fulfillment` | Self actual statement on accepted terms version; ordered bilateral progression, refused with `CASE_OPEN` under case hold (A48). `fulfillment` is the return of a loan; for a donation/service it is a deprecated no-op kept for older apps (A45) |
| `POST /swaps/:id/withdraw`, `/decline`, `/cancel` | Actor-specific stage-aware reasoned command; /cancel only before any handover claim |
| `PUT /swaps/:id/disclosures/:scope` | Own identity/phone/current-data or chosen meeting snapshot revision; no auto-grant |
| `PUT /swaps/:id/consents/:scope`, `DELETE /swaps/:id/consents/:scope` | Own directional grant/revocation bound to explicit data version; no reciprocal effect |
| `GET /swaps/:id/counterpart-disclosures` | Fresh consent/account/state/version checks; only granted data, no-store; no consent side effect |
| `GET /swaps/:id/my-disclosures` | The caller's OWN currently effective grants to the counterpart (same validity rules), per scope with `grantedAt` and the caller's own shared value; nothing about the counterpart; no-store; drives the app's 'تمت المشاركة ✓' state |
| `POST /ratings` | `{swapId, rating, comment?}`; derive author/counterpart; completed proof and uniqueness; safe response |

Legacy `PATCH /swaps/:id/status` cannot remain a bypass: remove it with coordinated client cutover or make it reject unsupported arbitrary-status mutations. No generic admin set-status route supplies forged acknowledgments. `allowedActions` is a UI aid; each command reauthorizes current state.

### Cases, evidence, and initiatives

| Route | Contract |
| --- | --- |
| `POST /swaps/:id/disputes`, `GET /disputes/:id` | Participant intake and audience-safe case view; opening establishes serialized hold |
| `POST /disputes/:id/submissions`, `POST /disputes/:id/evidence` | Participant/shared-redacted or assigned reviewer restricted submission; explicit case/purpose/visibility and validated file |
| `GET /disputes/:id/evidence/:evidenceId` | Assigned conflict-free purpose or explicit participant-readable variant; audited authorized stream, no public key/URL |
| `POST /disputes/:id/appeal` | Current decision ID and one submission per party within own seven-day deadline; one consolidated round |
| `POST /admin/disputes/:id/assignments`, `/decisions`, `/supervised-statements` | Authorized jurisdiction/conflict/assignment; real verified participant statement, provisional audited decisions, never forced completion |
| `POST /admin/disputes/:id/appeal-review`, `/finalize` | Assigned uninvolved Super Admin review; close window first; versioned atomic final application; unavailable reviewer holds |
| `POST /initiatives`, `PATCH /initiatives/:id` | Web curator; neighborhood/materialRevision/version; reapproval before first join, replacement event after material lock |
| `GET /initiatives`, `GET /initiatives/:id` | Admitted browse, approval/visibility checks; coarse counts/own membership only |
| `PUT /initiatives/:id/membership`, `DELETE /initiatives/:id/membership` | Idempotent join/leave UPCOMING; lock/version/capacity enforced; no toggle endpoint |
| `POST /initiatives/:id/approve`, `/reject` | Independent authorized reviewer, exact revision; moderation only, no fake lifecycle changes |
| `POST /initiatives/:id/start`, `/complete`, `/cancel` | Curator lifecycle commands; Super Admin may cancel; correct status/reason, locked membership and durable notifications |
| `GET /initiatives/:id/venue` | Current joined member plus publication/approved UPCOMING/ACTIVE checks; no-store; cancelled/completed deny attendee retrieval |
| `GET /notifications`, existing own read/mark-read commands | Recipient-scoped safe metadata and authorized deep links; no simulation or reminder-driven status mutation |

## 11. Pilot acceptance and release decision

Every gate in PILOT_IMPLEMENTATION_PLAN.md and REVIEW_CHECKLIST.md must have executed evidence against the release revision. Compilation, static inspection, model verdicts, or approval of this specification alone are not sign-off.

- Real PostgreSQL concurrency/constraint tests: one winner/last seat, self/duplicate denial, accept/cancel/dispute/complete/refresh/retention races, retry isolation, no terminal resurrection.
- Recursive privacy tests across all projections and linked endpoints; no hash/credential leakage, anonymous author linkage (an exchange on an anonymous request stays alias-only, A41), pending/unconsented contact access, global evidence bypass, or public private-media URL.
- Auth/admission/recovery tests: actual invitation/challenge/reset flow, exact expiry, per-device rotation/reuse/revocation, immediate blocking, CSRF/origin/cookie behavior, independent lost-phone proof, no shared/mock credentials.
- Loans AND donation/service flows with both participants, accepted exact terms, amendments, partial handover, bilateral ordered completion, explicit reopening, disputes, blocked supervised return, consolidated seven-day appeals, and evidence-only ratings.
- Initiative independent approval, last-seat locking, UPCOMING join/leave, ACTIVE freeze, venue privacy, cancellation and material replacement/fresh RSVP.
- Web behavior and real-browser HTTPS cookie verification; Flutter analyze/tests/build and real-backend emulator/device flows. No privileged mobile routes or fake maps/success.
- Durable primary/fallback retrieval, replacement/restart/restore proof, private read/purge, hold races, 30/180-day accelerated-clock retention and backup/log controls.
- Pilot deployment uses explicit secrets/domains/CORS, persistent uploads and least-privilege private buckets, no production demo seed. CI is required and does not print tokens. Independent-review staffing and supervised procedures are available.

Until these gates pass, keep pilot admission closed. Remaining obstacles are implementation and operational evidence, not unresolved business-design questions.
