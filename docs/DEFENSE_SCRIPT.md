# Defense Script — حارتنا (Haretna)

A timed 10-15 minute walkthrough for the graduation defense, run on the W14
QA/defense deployment with demo-seed data. Terminology comes from
[CONTEXT.md](../CONTEXT.md). Per-file code pointers are in
[THESIS_CODE_GUIDE.md](THESIS_CODE_GUIDE.md).

**Before you start (not timed):**

- Wake the Render service: open `/api/health` 2 minutes before you start (cold start is ~30-60 s).
- Open two browser profiles: **A** = user (Requester), **B** = user (Helper).
  Also open a third profile for staff (committee, then super_admin #1 and #2). Have the Android phone ready with
  the CI APK and user **C** logged in.
- Demo credentials come from the operator's out-of-band sheet. Never show them on screen.
- Fallback: if the network fails, use screenshots and the E2E evidence in
  [`verification/`](verification/).

---

## 0:00-1:30 — Problem and scope (1.5 min)

- In Arabic first: "حارتنا تربط جاراً يحتاج مساعدة بجار يستطيع المساعدة، داخل حيّ محدد، مع حماية الخصوصية وإشراف لجنة الحي."
- The pilot is **request-only**: nobody publishes offers. Loan, donation or service is agreed later, in the
  Exchange terms.
- Admission is controlled: invitation plus a supervised phone check, with no open sign-up. Real resident
  admission is **closed**; this is the QA/defense release.
- Three clients of one API: web (residents + staff), mobile (residents only).

## 1:30-5:00 — Exchange happy path (3.5 min)

1. **A** (web) creates a request, e.g. "أحتاج سلّماً ليومين". A picks "إعارة" under "نوع المساعدة المطلوبة": the requester decides the kind of help, not the helper.
2. **B** opens the feed. Point at the **distance band** ("نفس الحي" / "قريب"): it is computed
   between neighborhood centroids, never from GPS.
3. **B** applies and proposes terms: the type is locked to إعارة, so B only sets the due date. Terms are versioned.
4. **A** accepts that exact terms version. The request becomes `MATCHED` and leaves every Home
   feed (A never saw their own request there; it lives under "طلباتي"); any other pending applicants are closed as `NOT_SELECTED` in the same transaction.
5. Handover: **A** confirms, then **B** confirms, and the loan becomes `ACTIVE`. Mention that one claim alone
   already blocks ordinary cancellation.
6. Return ("تأكيد الإرجاع"): both confirm, so `COMPLETED` and the request becomes `FULFILLED`.
   A donation or service has no such step: the two-sided handover completes it (A45).
7. Both rate. Ratings are only possible after `COMPLETED`.
8. Optional (30 s): show the same exchange list on the **phone** (user C) to show
   the parity of the regular-user flow.

## 5:00-7:00 — Privacy (2 min)

- In the exchange, **B** sees **A** only as an **alias**. Phone, name and meeting point are
  not embedded.
- **A** grants **PHONE** consent only. **B** can now read the phone, but not the identity. The grants are
  **directional and per scope**: A's grant does not reveal B to A.
- **A** revokes it, and B's next read is denied. The UI warns that revocation cannot erase
  what was already seen.
- Show an **anonymous request**: it has a normal title and description, but no name, phone, or photo. A helper can
  apply, but sees only the alias "requester" and the text they wrote; the author's identity
  reaches the helper only through an explicit consent grant (A41).

## 7:00-9:30 — Dispute and appeal with two distinct reviewers (2.5 min)

Use the seeded dispute between the two lifecycle-demo accounts "تجريبي — وليد" and "تجريبي — هالة"
(the ordinary QA accounts start with no exchanges or disputes).

1. Show the case: it is linked to the exchange, and the exchange is **held** (no ordinary completion). Evidence is
   private, served through the API with `no-store`.
2. The **committee** member (assigned to that neighborhood) recorded a reasoned
   provisional decision. Each party gets a 7-day appeal window from its own notice.
3. A party appealed **once**. **Super admin #2**, who was not involved in the decision, reviews the appeal.
   Show that the original decision-maker cannot review the appeal (conflict refused).
4. The final outcome is applied atomically. "Close unfulfilled" gives no rating or help credit,
   and a loan return obligation **survives** cancellation.

## 9:30-10:30 — Initiative approval by a second reviewer (1 min)

- The committee curates an initiative and it sits in `PENDING` moderation (seeded: "معرض تبادل الكتب"). The creator
  **cannot approve their own** initiative (show the refusal).
- **Super admin #1** approves it, so moderation becomes `APPROVED`. Point out that lifecycle
  (`UPCOMING → ACTIVE → COMPLETED`) is separate from moderation. Curation is web-only; residents
  see the two approved initiatives on web and mobile alike.

## 10:30-12:30 — Security (2 min)

- **W13 red-team suite:** 13 OWASP API Top 10 attack tests run in CI against real PostgreSQL:
  BOLA on others' exchanges and evidence, `alg:none` and tampered JWTs, refresh-token replay
  (revokes the whole family), mass assignment, 1 MB body cap, rate limiting, CSRF/origin.
  The full suite (W00-W14) passes on the release revision: 267/267 E2E. See [SECURITY_AUDIT_REPORT.md](verification/SECURITY_AUDIT_REPORT.md).
- Web sessions use `HttpOnly; Secure; SameSite=Strict` cookies plus a CSRF token. Nothing is stored in `localStorage`.
- Mobile uses bearer tokens in secure storage. Logout clears all private cached data.
- **ADRs**, one sentence each:
  [0001](adr/0001-role-admission-single-source-of-truth.md) role/status/admission are the only
  identity authority; [0002](adr/0002-single-origin-render-service.md) one origin for web and API;
  [0003](adr/0003-private-r2-through-api-fail-closed.md) private R2, read through the API, fail closed.

## 12:30-15:00 — Committee questions (buffer)

| Question | Short answer |
| --- | --- |
| **Why a single origin?** | Cookies stay `SameSite=Strict` and the CSRF check stays simple. A Vercel→Render proxy adds a hop: the per-IP login limit would see the proxy's IPs and lock everyone out together, unless we trusted a forgeable `X-Forwarded-For`. And cold starts would hit the proxy timeout (ADR-0002). |
| **Why R2 through the API, not public or presigned URLs?** | Every read must pass the current authorization check (case assignment, consent) and evidence must be `no-store`. A presigned or public URL can't be revoked once it is shared or cached. Production fails closed because the free tier has no disk, and a local fallback would claim success and then lose the file (ADR-0003). |
| **Why are deletions trustworthy?** | A purge counts only after `DeleteObject` succeeds and `HeadObject` returns 404 for every variant. R2's delete returns success even for missing keys. |
| **Why REQUEST-only?** | Demand-driven mutual aid: a need is published, and help is matched to it. Offers would turn it into a marketplace and expose what people own. The kind of help (loan, donation, service) is agreed in the terms, which is where the return obligation actually comes from. |
| **Why no chat?** | Moderating private messages needs staffing and retention policy we don't have in a pilot. Coordination uses the consented phone disclosure instead. Chat is "coming soon". |
| **Why no GPS?** | Continuous location is sensitive and isn't needed: neighborhood-centroid bands are enough to judge whether help is nearby. A meeting point is a voluntary one-time snapshot under explicit consent. |
| **Why two identity fields (`userType`/`status` and `role`/`accountStatus`/`admission`) in the DB?** | Expand/contract migration. For pilot accounts, authority comes only from `role`/`accountStatus`/`admission` (ADR-0001); the legacy columns are kept as deny-only mirrors (`status` mirrors block/activate, `userType` mirrors promote) and are never used to grant access. Dropping columns is a separate reviewed post-pilot migration, so a rollback can't lose data. |
| **How does an anonymous request stay anonymous once a helper applies?** | The exchange links the two accounts only on the server (A41). Every response the helper can reach (exchange, notifications, ratings, reputation, disputes) shows the requester as the alias "requester" and only the text they wrote, and recursive privacy tests check this. Name, phone or meeting point reach the helper only through an explicit consent grant; acceptance alone shares nothing. Ratings on these exchanges are kept but never listed, and do not move the anonymous requester's public score. |
| **What happens if someone never returns a loan?** | Nothing happens automatically. Silence never completes or cancels an exchange. There are reminders, then a dispute; the return obligation survives cancellation and blocking. |
| **Can it scale?** | Not as deployed: one instance, with an in-memory rate limiter and scheduler, by decision. Scaling needs a shared throttle store and a job lock first. |
| **Is it ready for real residents?** | No, and on purpose. Admission stays closed until staffing, incident contacts, external review and written authorization are in place ([PILOT_RUNBOOK.md](PILOT_RUNBOOK.md) §9.2). |
| **How do you know it works?** | Owned PostgreSQL E2E, database guards, a browser harness, Flutter tests and a static release guard, all run in CI. The evidence for each workstream is in [`verification/`](verification/). |
