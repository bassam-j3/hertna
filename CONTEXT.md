# Haretna (حارتنا) — Domain Context

## Domain Glossary

> Authoritative behaviour lives in `docs/PILOT_SPEC.md` and `docs/PILOT_DECISIONS.md`. This file is terminology only.

### Request (طلب)
A neighbor's published need for help. Every request is a demand; nobody publishes offers. The kind of help (loan, donation, service) is agreed later, in the Exchange's terms, not when the request is published.
_Avoid:_ Post, Offer. _Code alias:_ `Post` (the legacy `OFFER` value exists but is never used).

### Requester (صاحب الطلب)
The neighbor who published a Request and receives help.
_Avoid:_ borrower. _Code alias:_ `borrower`.

### Assistance Type (نوع المساعدة)
What the requester asks for: a donation (تبرع, kept), a loan (إعارة, returned) or a service (خدمة, work done). The requester chooses it; the Helper cannot change it.

### Helper (المساعد)
A neighbor who applies to help with someone else's Request.
_Avoid:_ lender. _Code alias:_ `lender`.

### Exchange (مبادلة)
One Helper's application to one Request, and everything that follows it: terms, handover, return of a loan, cancellation or dispute. A Request can have several pending Exchanges; at most one is accepted.
_Avoid:_ Swap. _Code alias:_ `SwapItem`.

### Exchange Status
`PENDING` (applied) → `ACCEPTED` (requester accepted terms) → `ACTIVE` (both confirmed handover) → `COMPLETED`. A donation or service completes at the two-sided handover; a loan stays `ACTIVE` until both confirm the return. `CANCELLED` is reachable by withdrawal, decline, non-selection, cancellation before handover, or a dispute outcome.

### Terms (شروط المبادلة)
The versioned agreement inside an Exchange: the Assistance Type taken from the Request, and for loans a due date. Acceptance always refers to one terms version.

### Obligation (التزام)
A loan's duty to return, tracked separately from the Exchange status; it can outlive a cancelled Exchange.

### Dispute (نزاع)
A supervised case opened on an Exchange, decided by an assigned reviewer, open to one appeal per party.

### Verification (توثيق الحساب)
The neighborhood committee's decision on a resident who registered without an invitation. Until it is made the resident is pending (بانتظار التوثيق) and may only browse; a rejected resident may only browse too.
_Avoid:_ activation (that is for invitations), phone verification.

### Roles
- **super_admin** (مدير النظام): system-wide administration.
- **committee** (عضو لجنة): supervises only the Neighborhoods they are assigned to.
- **user** (مستخدم): publishes Requests and acts as Requester or Helper.

### Admission (الالتحاق)
A person becomes a full pilot user in one of two ways: by invitation plus a supervised phone check, or by registering and being verified by the neighborhood committee.

### Community Initiative (مبادرة مجتمعية)
A curator-created neighborhood activity (e.g., cleanup). Its lifecycle (`UPCOMING` → `ACTIVE` → `COMPLETED`, or `CANCELLED`) is separate from its moderation (`PENDING` / `APPROVED` / `REJECTED`, by a different reviewer). Web only.

### Reserved (exists, unused in the pilot)
Favorites, item alerts, initiative attendance, dispute phase `UNDER_REVIEW`, admission `INVITED`/`REVOKED`, request availability `ARCHIVED`, account `SUSPENDED`/`ARCHIVED`.

## Decisions

Decisions are not recorded here. See:

- `docs/PILOT_SPEC.md` and `docs/PILOT_DECISIONS.md`: authoritative pilot behaviour.
- `docs/adr/0001-role-admission-single-source-of-truth.md`: who a user is (`role`, `accountStatus`, `admission`).
- `docs/adr/0002-single-origin-render-service.md`: one origin for the web app and the API.
- `docs/adr/0003-private-r2-through-api-fail-closed.md`: private R2 storage, read through the API, fail closed.
