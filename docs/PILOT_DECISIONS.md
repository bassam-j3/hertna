# Haretna controlled-pilot decisions

**Decision status:** A1-A40 are approved without exceptions; the design interview is complete. A41 (2026-12-22) is a later product-owner decision that supersedes part of A16. Approval is not evidence of implementation or permission for unrequested deployment/git operations.

Read this record for decision provenance. The consolidated implementation target is [PILOT_SPEC.md](PILOT_SPEC.md); ordered work packages are in [PILOT_IMPLEMENTATION_PLAN.md](PILOT_IMPLEMENTATION_PLAN.md). Domain terminology lives in [CONTEXT.md](../CONTEXT.md); inspected code findings live in [PILOT_FIX_PLAN.md](PILOT_FIX_PLAN.md).

## Confirmed Round 1 decisions

Confirmed by the user on 2026-10-29. These are requirements, not statements that the current implementation satisfies them.

### A1 — Controlled neighborhood pilot

The next milestone is a controlled neighborhood pilot, not unrestricted public launch. Authentication, privacy, exchange flows, and Flutter testing must be verified before any pilot admission. Earlier completion or production-readiness claims do not constitute verification evidence.

### A2 — Requests and assistance

Haretna supports temporary loans and permanent assistance, including donations and services. Use requester/helper for general assistance and borrower/lender only for loans. Every post remains a request. A6/A7, A17-A23, and A33/A34 define matching, fulfillment, cancellation, and adjudication.

### A3 — Browse and contact privacy

Unrelated browsing users see neighborhood-level markers and approximate distances, not exact coordinates or phone numbers. Exact meeting locations and phone numbers may be shared only between accepted participants with explicit consent. Acceptance itself does not grant consent. Existing authenticated-post browsing remains in force; “public feed” does not reopen anonymous post access.

A8/A24 settle independent ownership, separate grants, revocation for future retrieval, the accepted/active disclosure window, and fresh consent for changed shared data. A40 conclusively excludes live location/background tracking. Neither UI hiding nor coordinate offsets establish this privacy boundary.

### A4 — Committee jurisdiction

Committee members may moderate only their assigned neighborhoods; Super Admin has global authority. Enforce jurisdiction in backend/API list queries and individual resource actions, not just navigation or buttons. Only Super Admin may change roles. Neighborhood assignments, legacy-role migration, and protections for privileged targets need explicit implementation planning.

## Confirmed Round 2 decisions

The user approved all Q5-Q16 recommendations without exceptions. These requirements are approved, not implemented or behaviorally verified.

### A5 — Exclusive accepted helper

Multiple pending helper applications are permitted, but only one helper may be accepted/active per request. Winner selection must be atomic; reject self-help and duplicate live applications. A18/A19 settle requester-controlled reopening and non-punitive closure of competing applications.

### A6 — Matching-time loan terms

Decouple assistance terms from request creation. Requester and helper agree and store the return obligation and loan-only due date during matching. Do not reintroduce loan/gift kind selectors in the mobile creation form (superseded by A46: the requester now states the kind of help at creation; the due date is still agreed in the terms). A22 settles helper proposals, exact-version acceptance, and bilateral amendments.

### A7 — Bilateral handover and fulfillment

The requester accepts the helper. Both participants explicitly confirm handover/start and fulfillment. A loan completes after confirmed return; a donation/service completes after confirmed delivery/performance. Neither participant can unilaterally complete an exchange. A45 removes the separate fulfillment confirmation for donations and services. A17/A20 protect partial handover and disputed exchanges; A33/A34 settle truthful outcomes and appeals.

### A8 — Directional, state-bound consent

Separate default-denied phone and meeting-location grants authorize disclosure of each participant's own information. Grants are non-reciprocal, revocable for future reads, and usable only during ACCEPTED/ACTIVE exchanges. Acceptance alone never grants consent. Terminal exchanges must not expose contact information through previously available read endpoints. Revocation cannot erase information already seen.

### A9 — Short access tokens and revocable sessions

Use 15-minute access tokens and rotating refresh tokens. The approved absolute session limits are seven days on web and 30 days on mobile; refresh does not extend those limits. Blocking must immediately prevent login and authenticated access, including access with a previously issued token. A25 settles credential transport, per-device sessions, and reuse handling.

### A10 — Invited, supervised pilot admission

Use invite-gated admission with verified phone ownership and audited supervised recovery. No shared test credentials, embedded mock authentication, universal reset password, or unaudited reset. A26/A35 settle Super Admin authority and concrete proof/reset rules.

### A11 — Committee-curated initiatives

Only the relevant assigned committee or globally authorized Super Admin curates web initiatives; regular web users may join. Keep moderation approval separate from initiative lifecycle. A27/A38/A39 settle membership, venue, cancellation, approval, and lifecycle rules. Initiatives remain absent from mobile.

### A12 — Truthful coarse geography

Browse using neighborhood centroids and coarsely rounded distances. Allow manual neighborhood selection without reliable GPS. Remove invented markers, coordinate offsets, fake distances, and false Damascus residence defaults. A32 settles enabled-neighborhood scope and distance bands.

### A13 — Durable, retrievable upload fallback

Preserve automatic storage fallback with persistent local storage and reachable media URLs. Report failure when neither primary nor fallback can guarantee durable retrieval. Do not claim upload success merely because ephemeral bytes were written.

### A14 — Completed-counterpart ratings

Each participant may submit one integer 1-5 rating of the counterpart per completed exchange. Reject self, unrelated, duplicate, and cancelled-exchange ratings. Verification and help counts must reflect actual evidence, not fabricated defaults. A28 settles real average/count metrics and evidence-only historical backfill.

### A15 — Phone coordination, no simulated chat

Defer in-app chat with an explicit coming-soon state; coordinate through consented phone sharing. Remove simulated conversations, presence, and delivery claims. Retain genuine recipient-isolated exchange notifications.

### A16 — Verifiable browse anonymity

Retain real anonymity for anonymous requests across names, identifiers, avatars, and linkable responses. Enforce it in backend serialization and cross-endpoint access, not just the client display. A24/A31 settle separate identity consent and structured anonymous content; A36 settles purpose-scoped staff evidence access. A41 supersedes the earlier reading that nobody may apply to an anonymous request.

## Confirmed Round 3 decisions

The user approved all Q17-Q32 recommendations without exceptions. These requirements remain unimplemented. The earlier live-location wording ambiguity was resolved by A40: snapshot-only, no tracking.

### A17 — Stage-aware cancellation

While PENDING, the helper may withdraw and requester may decline. Either may cancel ACCEPTED only before any handover claim. Once either participant reports handover, require return/dispute handling even if bilateral handover confirmation is incomplete. Record reasons; cancellation is not fulfillment.

### A18 — Explicit reopening

Only the requester reopens a request after a pre-handover cancellation. Do not automatically reopen fulfilled requests, revive terminal exchanges, promote another helper, or reuse old consent. New matching produces new records/grants.

### A19 — Atomic competitor closure

When a winner is accepted, atomically close competing pending applications as CANCELLED with a non-punitive not-selected reason. Notify affected helpers; no penalties, completed-help credit, or rating eligibility. Never auto-promote a runner-up.

### A20 — Structured isolated disputes

Use exchange-linked cases with participant responses, protected evidence, and audited decisions. Dispute state is separate from swap lifecycle. Pause ordinary completion/reassignment while preserving evidence/return reporting. Never force COMPLETED or forge bilateral confirmation. A33/A34 settle resolution powers and appeals.

### A21 — Snapshotted jurisdiction and conflict escalation

The request's canonical neighborhood governs the exchange/case and is snapshotted. Later account moves do not transfer jurisdiction. Moderators cannot handle their own participation or sanction privileged peers. Conflicts and unassigned cases escalate to Super Admin. A34/A36 require independent appeal review and assigned purpose-scoped evidence access.

### A22 — Preserved terms versions

Helper proposes; requester accepts an exact terms version. Preserve accepted snapshots and handover/return evidence. Later amendments require bilateral agreement for the changed terms; never retroactively rewrite prior events.

### A23 — Notifications, not automatic penalties

Notify when confirmation is required, one day before a loan return deadline, at the deadline, and at most once per overdue day. Silence or overdue dates never auto-complete, auto-cancel, or auto-penalize. Allow manual escalation.

### A24 — Separate identity and location consent

Use exchange-specific aliases until explicit identity-sharing consent. Phone sharing does not imply consent to real name/avatar. The approved recommendation shares a voluntarily chosen meeting-point snapshot, not automatic home/live GPS; a changed phone/location invalidates its affected grant and requires new consent.

**Clarification resolved by A40:** Location sharing is snapshot-only. No continuous live GPS sharing or background tracking is authorized for this pilot.

### A25 — Cookies, per-device sessions, and read-only offline cache

Web uses Secure HttpOnly SameSite cookies with CSRF/origin protection; mobile uses secure-storage bearer credentials. Separate per-device sessions; support logout-current/logout-all. Refresh reuse revokes the affected session family; recovery/block revoke all sessions. Offline mode permits redacted cached reading only, never queued protected mutations or offline claims of current server authorization.

### A26 — Super Admin invitation and recovery authority

Super Admin issues single-use phone/neighborhood-bound invitations valid for seven days and authorizes supervised recovery/phone changes. Committee may recommend/verify neighborhood eligibility, not reset credentials. Verify ownership/identity, audit actions, and revoke affected sessions according to A35.

### A27 — Initiative membership and venue boundary

Eligible admitted users join/leave approved UPCOMING events only. Freeze membership when ACTIVE; enforce capacity atomically; no pilot waitlist. Browse exposes neighborhood/counts, not participant identities. Exact organizer-designated venue is restricted to joined members after explicit publication consent, separately from exchange consent. A38/A39 settle cancellation and lifecycle administration.

### A28 — Evidence-based reputation

Replace synthetic trust points with actual completed-exchange rating average/count and completed-help count. Phone verification is labelled phone verification, not trustworthiness. Suppress identifying personal aggregates in anonymous browsing. Backfill only demonstrable completed activity.

### A29 — Archive and minimize retained data

Withdraw/archive rather than erase ongoing exchange evidence. Preserve minimal closed-history/audit records for 180 days after closure, with open-dispute and applicable legal-retention exceptions. Redact expired contact access and promptly purge unnecessary private meeting data; do not retain raw contact/location snapshots by default. A36/A37 settle private access and attachment purge.

### A30 — Blocking preserves outstanding obligations

Immediately deny normal authenticated access to blocked users; no token bypass. Handle outstanding loans through supervised moderation coordination. Blocking does not declare return/fulfillment, delete evidence, or remove outstanding obligations.

### A31 — Structured anonymous content

Anonymous requests use structured generic fields with no free text or public photos. The user's explicit confirmation chooses this stricter scope rather than a reviewed-free-text exception. Hidden author fields and stripped image metadata alone are insufficient anonymity.

Superseded on 2026-12-22 by A42 for titles, descriptions, and categories; the ban on photos, tags, and location strings still applies.

### A32 — Enabled pilot neighborhoods and distance bands

Admitted users browse enabled pilot neighborhoods only. Distances are selected-neighborhood centroid estimates in bands <1, 1-3, 3-5, 5-10, and 10+ km. Unknown neighborhood/centroid remains unknown. Do not enable arbitrary-point queries exposing private coordinates.

## Confirmed final decisions

The user approved Q33-Q40 without exceptions on 2026-10-29. All frontiers are settled. The implementation target below is not a claim that these safeguards exist today.

### A33 — Truthful dispute outcomes and supervised statements

An assigned conflict-free moderator may resume an exchange, record settlement/escalation, or close it unfulfilled as CANCELLED with a reason and preserved outstanding obligations. Never invent fulfillment, return, bilateral consent, ratings, or successful-help credit. Actual verified explicit statements from both participants, including supervised statements from blocked/unavailable participants, may supply acknowledgments. Preserve speaker, statement, verification source, time, and recording staff actor. Staff recording is not staff consent.

### A34 — One consolidated independent appeal round

Each participant may submit once within seven days of decision notification. Preserve the original decision/evidence; an uninvolved Super Admin reviews the consolidated round. Keep adjudication provisional and defer disputed terminal transitions until the submission window closes and any review finishes. Never resurrect terminal exchanges. If an independent reviewer is unavailable, hold adjudication rather than self-review.

### A35 — Concrete phone and lost-phone proof

Invitation activation and normal recovery require supervisor-mediated single-use challenges delivered to the invited/registered phone. Lost-phone recovery requires in-person verification plus independent attestation from a pre-existing verified neighborhood relationship and Super Admin approval. Public profile facts alone are insufficient; deny insufficient proof. Phone changes require new-number ownership proof and existing-number confirmation or the lost-phone procedure. Use short-lived single-use setup/reset credentials so claimants choose their own passwords. No shared/master passwords or routine government-ID scan retention.

### A36 — Assigned, purpose-scoped private evidence access

Restricted evidence is accessible only to the assigned conflict-free moderator or explicitly assigned appeal/recovery Super Admin, for the relevant purpose and with read/action audits. Global authority is not blanket private-file/contact access. Participants receive shared/redacted claims and decisions; restricted originals/internal notes require separately authorized access. Submission permits relevant case review, not public or automatic counterpart disclosure. Moderation alone grants no phone or meeting-point access.

### A37 — Private attachment purge and redacted audit retention

Hold private evidence while a case, appeal, or applicable legal hold is open. Otherwise purge unnecessary private attachments and their database storage references 30 days after final case closure; retain only minimal PII-redacted closed-history/outcome/access audits for 180 days. Apply the rule to primary/fallback storage, deletion retries, backups, restores, and logs. Do not falsely report purge success or republish purged files after restore.

### A38 — Honest initiative cancellation

An assigned curator or Super Admin may cancel UPCOMING/ACTIVE initiatives with a reason, never COMPLETED initiatives. Represent lifecycle cancellation as CANCELLED in the API and cancelled in presentation, separately from moderation rejection. Notify attendees, halt joining and venue retrieval, and preserve attendance history. Rescheduling requires a new event and fresh RSVP.

### A39 — Independent approval and locked material event terms

An independent assigned committee reviewer or uninvolved Super Admin approves publication. Curators manually start and complete approved events; no automatic successful completion. Once members join, lock date, venue, and material terms: changes require cancellation and a new event/fresh RSVP. Capacity cannot shrink below current registrations; no waitlist and no silent attendee removal.

### A40 — Snapshot-only meeting points, no tracking

Location disclosure is strictly a voluntarily selected meeting-point snapshot with separate consent. Absolutely no continuous live GPS sharing or background tracking is in pilot scope. This resolves the earlier live-location wording ambiguity; any future tracking proposal needs separate approval.

## Later product decisions

### A41 — Helpers may apply to anonymous requests (2026-12-22)

Decided by the product owner on 2026-12-22. Supersedes the "no anonymous linkage" part of A16 for exchanges only; browse anonymity (A16/A31) is unchanged. Helpers may apply to a structurally safe anonymous request, and the exchange follows the normal lifecycle. The exchange links the two accounts on the server only. Everything the helper can reach (exchange snapshot, request title, notifications, ratings, reputation, case view, evidence) shows the requester only as the exchange alias "requester" and the generated structured content. Identity, phone, and meeting point are shared only through the explicit A24 consent grants; acceptance never discloses them. Ratings on such exchanges are kept but never listed, and a rating received as the anonymous requester does not move that requester's public aggregates. Once a request has any application, it cannot be turned back into an ordinary (named) request. Unsafe historic anonymous rows remain quarantined.

### A42 — Anonymous requests carry their own title and description (2026-12-22)

Decided by the product owner on 2026-12-22. Supersedes A31's ban on free text. Named and anonymous requests use the same form (title, description, category, neighborhood, urgency). Anonymity now means hiding the author: no name, phone, avatar, account ID, or address in any response, and exchanges stay alias-only (A41). Photos, tags, location strings, and coordinates remain refused because they can identify the author. The author's text is shown as written and is not scanned, so the form warns them not to write anything that identifies them. Older structured requests still work, and historic non-pilot anonymous text stays quarantined.

### A43 — Residents take part in initiatives from the mobile app (2026-12-23)

Requested by the product owner on 2026-12-23. Supersedes the "web-only" part of A11/A27: the mobile app lists approved initiatives, shows their details, and lets residents join or leave before the start. The meeting place is still shown to participants only. Creating, reviewing, starting, completing, and cancelling stay on the web.

### A44 — Signed-in recovery requests report their real outcome (2026-12-23)

The signed-out recovery form must answer the same way for every phone, so a request that cannot be filed looks like one that was. A signed-in resident has already proved the account, so their request returns a reference and the true outcome. Requests for a new number that is already in use are recorded and flagged to Super Admin; the caller is not told that the number is registered. Assigned committee members see their neighborhood's requests; only Super Admin authorizes. Asking for a different new number is a new request with its own reference, up to three open ones per account; the earlier request stays open for the reviewer.

### A45 — The two-sided handover completes donations and services (2026-12-23)

Requested by the product owner on 2026-12-23. Supersedes the separate fulfillment confirmation of A7 for donations and services: when both participants have confirmed the handover, the exchange becomes COMPLETED, the request FULFILLED, and ratings open. The lifecycle people see is Terms -> Handover (both sides) -> Completed. No confirmation is invented: the completion record of each participant repeats that participant's own handover statement, with the same speaker, source and time.

A loan keeps one more step, the return, because the handover starts a loan rather than ending it. It stays ACTIVE until both confirm the return, so due-date reminders and disputes about unreturned items keep working. The apps call this step "تأكيد الإرجاع"; it uses the existing fulfillment records and route.

While a case holds an exchange, the participants' own statements are refused (A48); if the case ends in RESUME, a handover both sides had confirmed then takes effect. Exchanges that were waiting for the removed step are finished by a background job. Older apps that still send it get a success answer without effect.

### A46 — The requester chooses the kind of help (2026-12-23)

Requested by the product owner on 2026-12-23. Supersedes the "no kind selector at creation" rule of A6. The requester knows whether they need something to keep, to borrow, or done for them, so the creation form (named and anonymous) asks for **نوع المساعدة المطلوبة**: `DONATION` (تبرع), `LOAN` (إعارة) or `SERVICE` (خدمة). Neither app preselects one. The post is still a `REQUEST`; there are still no offers.

- The request carries `assistanceType`; feeds, details and the exchange show it.
- The helper's terms inherit it and cannot change it: a different kind is refused with `ASSISTANCE_TYPE_MISMATCH`. The helper still proposes the return date (loans only), start and conditions, and A22 versioning is unchanged.
- The requester may correct the type while the request is `OPEN` and no application is pending; otherwise the change is refused with `ASSISTANCE_TYPE_LOCKED`, because helpers applied to what they read.
- Requests written before this change, or by an older app, have no stated type (`null`). It is not guessed. For those only, the helper still picks the kind in the terms, as before.

### A47 — Reference neighborhoods of four governorates (2026-12-23)

Requested by the product owner on 2026-12-23. The pilot list covers Damascus (with adjoining towns such as جرمانا and صحنايا), Homs, Aleppo and Hama, in `backend/src/neighborhoods/reference-neighborhoods.ts`. Centers are coarse public ones from OpenStreetMap (© OpenStreetMap contributors, ODbL), rounded to about 100 m; the four rows marked `estimated` (مشروع دمر، الحمرا في حمص، الشهباء في حلب، الكرامة في حماة) are not mapped there by name and were placed by hand. `scripts/sync-neighborhoods.ts` adds the list to a database in use without touching any other data. A12 and A32 are unchanged: distances stay centroid bands, with no GPS.

### A48 — An open dispute freezes the exchange; ratings reach the rated person (2026-12-23)

Requested by the product owner on 2026-12-23. While a dispute is open, no participant step is offered or accepted: terms, acceptance, withdrawal, cancellation, handover and return are refused with 409 and the detail `CASE_OPEN`, and `allowedActions` leaves them out. This replaces the "recorded only" rule for the participants' own statements. A statement supervised by an assigned recorder is still recorded inside the case. RESUME lifts the freeze. Both apps show «التبادل مجمّد مؤقتاً لوجود نزاع مفتوح بانتظار قرار اللجنة» and link to the open dispute (`openCaseId`).

- A rating notifies the rated person only («تلقّيت تقييماً جديداً» with the score). The notice names nobody; the comment is read on the exchange, whose snapshot carries `ratings.received` and `ratings.given`. What an anonymous requester receives reaches them privately but counts in no average, including the one on their own profile (A41).
- The creator of an initiative never reviews it. The refusal carries `INITIATIVE_SELF_REVIEW`, and `organizedByMe` lets the web say so before anyone tries. Any other committee member of the neighborhood, or Super Admin, decides.
- The witness for a lost phone is chosen from the residents the approval would accept (`GET /admin/recoveries/:id/witnesses`, Super Admin only). The witness's phone verification time is read from the server's record, not typed.
- A meeting place written under another `JWT_SECRET` cannot be decrypted. The server then answers with the initiative's stored location instead of an error.

### A49 — Residents register themselves; the neighborhood committee verifies (2026-12-23)

Requested by the product owner on 2026-12-23. Anyone may create an account with a name, a phone number, a neighborhood and a password, without an invitation. The account is signed in at once with `verificationStatus` `PENDING_VERIFICATION`: it may read, and every changing route refuses it with 403 and the detail `ACCOUNT_PENDING_VERIFICATION`. The committee of the chosen neighborhood, or Super Admin, approves (`VERIFIED`) or rejects (`REJECTED`, optional reason) it. Approval applies to the open session, and the resident is notified either way. This amends A9 and A26 for self-registered accounts only; invitations work as before, and every account that existed or is invited is `VERIFIED`.

- The refusal is the default for every changing route, present and future. The only exceptions are ending one's own sessions and one's own notification inbox. Editing the profile waits too, so the committee verifies the name it was shown.
- A rejection can be corrected by approving later. A verified account is never "unverified"; it is warned or blocked like any other.
- Approval writes the same admission records as an invitation (invitation, phone challenge, credential setup), authorized by the reviewer and referenced `SELF_REGISTRATION_REVIEW`. The database still refuses any admission without them. It accepts a committee member as authorizer only for a self-registered account of an assigned neighborhood, and never for oneself.
- **Accepted risk: the phone.** No code is sent to the number. After approval it counts as verified because a reviewer vouched for it, so the reviewer should call it first; the panel says so.
- **Accepted risk: enumeration.** Sign-up has to say that a number is already registered or invited. The route has the same rate limit as login.
- If an invitation is later activated on a self-registered number, the password is replaced and earlier sessions end: whoever holds the setup token has proved the number.
- Unverified accounts cannot be given a staff role.

## Previously confirmed scope

- Mobile is a regular end-user client. Administration, user management, and community initiatives are web-only.
- Mobile post creation is REQUEST-only, with no OFFER. (Its former "no loan/gift kind selectors" rule is superseded by A46.)
- Prisma/NestJS is the authoritative backend; retaining the legacy database OFFER enum does not permit user-created offers.
- Initiative lowercase presentation statuses intentionally differ from uppercase exchange statuses. The initiative API currently uses uppercase enum values; clients require explicit mapping, not a shared enum or a silent fallback to completed.

## Technical notes preserved from the previous CONTEXT.md

These notes were moved here to keep CONTEXT.md a glossary. They preserve prior intent; the inspection in PILOT_FIX_PLAN.md identifies gaps in the implementation.

- Phone-first registration/login; email is nullable. Do not fabricate phone-based email addresses.
- Post list/detail reads require JWT. Intended post responses exclude phone and exact coordinates; approved A3 now defines the broader browse/contact boundary.
- Production requires explicit `CORS_ORIGINS`; non-production defaults include localhost ports 5173 and 5174.
- Backend creation forces REQUEST, and clients submit REQUEST.
- Existing exchange transitions: PENDING to ACCEPTED/CANCELLED; ACCEPTED to ACTIVE/CANCELLED; ACTIVE to COMPLETED/CANCELLED; no outgoing transitions from terminal states. A7/A17-A23 require bilateral evidence, stage-aware cancellation, and dispute safeguards; the old transition map alone does not enforce those requirements.
- Supabase is the primary storage provider when configured; local storage is the existing fallback on primary upload failure, and is used in CI without Supabase credentials. A13 now requires durable, retrievable fallback or an explicit failure.

## Authority and next step

This record and PILOT_SPEC.md supersede contradictory loan-only definitions and older mobile admin/initiative claims. PILOT_IMPLEMENTATION_PLAN.md defines the next execution sequence; PILOT_FIX_PLAN.md preserves inspected findings. No business-design questions remain open. SDK access, configuration, staffing, legacy-data mapping, and backup/retention proof are execution/release gates. Application changes, migrations, installations, commits, and deployment remain outside this documentation step.
