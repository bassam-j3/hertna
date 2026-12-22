# Haretna (حارتنا) — Domain Context

## Domain Glossary

> Authoritative behaviour lives in `docs/PILOT_SPEC.md` and `docs/PILOT_DECISIONS.md`. This file is terminology only.

### Request (طلب)
A neighbor's published need for help. Every request is a demand; nobody publishes offers. The kind of help (loan, donation, service) is agreed later, in the Exchange's terms, not when the request is published.
_Avoid:_ Post, Offer. _Code alias:_ `Post` (the legacy `OFFER` value exists but is never used).

### Requester (صاحب الطلب)
The neighbor who published a Request and receives help.
_Avoid:_ borrower. _Code alias:_ `borrower`.

### Helper (المساعد)
A neighbor who applies to help with someone else's Request.
_Avoid:_ lender. _Code alias:_ `lender`.

### Exchange (مبادلة)
One Helper's application to one Request, and everything that follows it: terms, handover, fulfillment, cancellation or dispute. A Request can have several pending Exchanges; at most one is accepted.
_Avoid:_ Swap. _Code alias:_ `SwapItem`.

### Exchange Status
`PENDING` (applied) → `ACCEPTED` (requester accepted terms) → `ACTIVE` (both confirmed handover) → `COMPLETED` (both confirmed fulfillment). `CANCELLED` is reachable by withdrawal, decline, non-selection, cancellation before handover, or a dispute outcome.

### Terms (شروط المبادلة)
The versioned agreement inside an Exchange: assistance kind (loan, donation, service), and for loans a due date. Acceptance always refers to one terms version.

### Obligation (التزام)
A loan's duty to return, tracked separately from the Exchange status; it can outlive a cancelled Exchange.

### Dispute (نزاع)
A supervised case opened on an Exchange, decided by an assigned reviewer, open to one appeal per party.

### Roles
- **super_admin** (مدير النظام): system-wide administration.
- **committee** (عضو لجنة): supervises only the Neighborhoods they are assigned to.
- **user** (مستخدم): publishes Requests and acts as Requester or Helper.

### Admission (الالتحاق)
A person becomes a pilot user only by invitation plus a supervised phone check; there is no open sign-up.

### Community Initiative (مبادرة مجتمعية)
A curator-created neighborhood activity (e.g., cleanup). Its lifecycle (`UPCOMING` → `ACTIVE` → `COMPLETED`, or `CANCELLED`) is separate from its moderation (`PENDING` / `APPROVED` / `REJECTED`, by a different reviewer). Web only.

### Reserved (exists, unused in the pilot)
Favorites, item alerts, initiative attendance, dispute phase `UNDER_REVIEW`, admission `INVITED`/`REVOKED`, request availability `ARCHIVED`, account `SUSPENDED`/`ARCHIVED`.

### Post Type
All posts are `REQUEST` (demand-driven). The `OFFER` enum value is kept in the database for future use but is never created by users.

## Key Decisions

### Phone-First Authentication
Users register and login with phone number + password. Email is optional (nullable) for future recovery/notifications. No fake `phone@haretna.com` emails are created.

### Privacy by Default
- `GET /posts` and `GET /posts/:id` require JWT authentication
- Post responses strip `phone` and exact `lat`/`lng` from user/post objects
- Only authenticated users can browse posts

### CORS Policy
- Development: localhost:5173, localhost:5174 allowed
- Production: Only origins listed in `CORS_ORIGINS` env var
- `CORS_ORIGINS` must be set in production (throws error if unset)

### Demand-Driven Model
- All user-generated posts are `REQUEST` type
- Backend `create()` forces `PostType.REQUEST` regardless of input
- Frontend sends `type: 'REQUEST'` for all post creation

### Swap Lifecycle
- FSM enforced: `PENDING → ACCEPTED → ACTIVE → COMPLETED/CANCELLED`
- `ACCEPTED → CANCELLED` is allowed (user can cancel after acceptance)
- Illegal transitions rejected with 400 Bad Request

### Storage Strategy
- Primary: Supabase Storage (if credentials configured)
- Fallback: Local file storage (automatic on Supabase failure)
- CI: Uses local fallback (no Supabase credentials)
