# W10 Execution Tracking

Baseline: `8709b391f713bebc02dcd6759890ccd749c51dcd`
Branch: `pilot/w10-web`
Worktree: `C:\Users\bassam\haretna-w10-web`
Status: frontend candidate frozen; read-only Judge review complete with PASS (Yes/Merge), no blockers. Awaiting explicit Operator merge authorization. No commit, merge, push, or deploy was performed.

## Scope and guardrails

- Allowed diff: `frontend/` only, including `frontend/tests/` and `frontend/playwright.config.ts`.
- Forbidden and verified unchanged: `backend/`, `backend/prisma/`, `haretna_mobile/`.
- Preserved `frontend/public/haretna_logo.png` at its existing path, including the existing zero-byte state and image fallbacks.
- Preserved Arabic RTL (`<html lang="ar" dir="rtl">`) and mobile-responsive layouts.
- No completed files were rewritten wholesale for the final pass; only targeted fixes were applied after the main implementation.
- W03 auth was not weakened: HttpOnly cookies plus CSRF remain the only web auth mechanism. No bearer token, `localStorage`, or `sessionStorage` credential fallback was added.
- No backend fixtures were changed to bypass browser-actor admission state.
- No legacy `/admin/initiatives` route is called; W08 initiative routes are used.

## Implemented contracts

### Authentication and session privacy

- `/auth/csrf` is acquired before auth-sensitive actions; unsafe methods send `X-CSRF-Token` from the readable CSRF cookie.
- Login uses `/auth/login` with cookies; tokens are never written to web storage or an `Authorization` header.
- Refresh uses a module-level single-flight promise, retries at most once, and skips refresh recursion for `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/csrf`, `/auth/recovery/request`, `/auth/credentials/setup`, and `/auth/phone-change/complete`. Logout and logout-all are not in the skip list; a 401 on those paths can refresh once before retrying, and the local reset still follows a failed logout.
- Logout current and logout all are both exposed; no per-session revoke is offered because `GET /auth/sessions` has no per-session revoke contract.
- A `401` or logout resets user-scoped state; the authenticated layout is keyed by `currentUser.id` so account switches do not retain another user's view state.
- No protected mutation queue survives logout; queued protected writes are not replayed after session loss.

### Requests, geography, and reopening

- Geography uses real `GET /api/neighborhoods` data. Distance bands are the four live bands: `SAME_NEIGHBORHOOD`, `NEARBY`, `FAR`, `UNKNOWN`; no random pins, jitter, or invented fallback location is used.
- Request creation uses the live post/create contract, including anonymous structured categories and server-enforced anonymous field limits.
- Category labels are Arabic presentation values; uppercase wire values remain internal.
- Category filtering is labeled truthfully: anonymous requests use structured codes and may not match free-text filtering.
- Reopen never guesses a foreign post. The swap snapshot lacks `postId`, so the UI searches the caller's own requests by snapshot title through authenticated `GET /posts` pages and calls `POST /posts/:id/reopen`. Failure remains visible and no random reopen is attempted.

### Exchange and disclosure privacy

- Disclosures are written with `PUT /swaps/:id/disclosures/:scope` before consents with `PUT /swaps/:id/consents/:scope`.
- Scopes are limited to `IDENTITY`, `PHONE`, and `MEETING_POINT`; a meeting-point consent requires a non-empty meeting point.
- Counterpart disclosure controls are hidden unless `readCounterpartDisclosures` is present.
- Swap actions use the server's version fields: `expectedVersion` for versioned actions, `termsVersion` for accept, and `termsVersion` for handover/fulfillment.
- Acknowledgement uses `swap.proposedTerms?.version ?? swap.terms!.version`.
- `/exchanges/:id` is not treated as a standalone page; the live redirect to `/swaps?swap=...` is followed.

### Notifications, ratings, disputes, and profile

- Notification reads/mark-read use the live notification routes and do not invent missing message content.
- Ratings are available only for completed, documented swaps and preserve the server's unavailable states.
- Dispute decisions use the live `outcome` and evidence projection; `storedObject` is not rendered as a client-only alias.
- Profile edits use the live profile route. Phone changes are directed to the documented recovery/phone-change path rather than a profile mutation.
- Support tickets expose the real status values through Arabic labels.
- Admin ticket projection deliberately omits `message`; the UI does not invent ticket content.

### Initiatives (W08 only)

- Community listing, creation, joining, cancellation, start, and moderation use W08 `/api/initiatives` routes only.
- Create sends the required live fields: `title`, `description`, `date`, `time`, `location`, `timeZone`, `scheduledStartAt`, `scheduledEndAt`, `neighborhoodId`, and `venuePublicationConsent`.
- Uppercase wire statuses are kept separate from Arabic presentation.
- Pending initiatives may be cancelled; start requires `moderationStatus === 'APPROVED'`.
- Moderation is scoped by the server; the UI does not call legacy admin initiative endpoints.

### Admin scoping and truthful setup handling

- Super Admin tabs: initiatives moderation, invitations, phone challenges, recoveries/phone changes, users, and tickets.
- Committee tabs: scoped invitations, phone challenges, and W08 initiative moderation only.
- `/admin/users` and `/admin/tickets` are never called for committee users.
- Invitation creation and admission setup-token issuance are Super-Admin-only in both UI and backend. Committee sees a truthful explanation instead of a button that the server would reject.
- Recovery authorization and phone-change authorization are Super-Admin-only; committee review is read-only and clearly labeled.
- Recovery evidence fields are entered by the operator and validated server-side; the UI does not fabricate attestors, references, or relationship dates.
- Challenge verification does not itself grant recovery approval; the UI states this explicitly.

### Playwright browser harness

- `frontend/playwright.config.ts` is ESM-safe (`fileURLToPath(import.meta.url)`), starts Vite on the owned `HARETNA_WEB_PORT`, and writes JSON plus HTML results under `HARETNA_ARTIFACT_DIR`.
- Browser traffic uses relative `/api` by overriding `VITE_API_URL` to empty. Vite proxies to the real backend origin and rewrites `Origin` to `http://localhost:5173`, exercising the real CSRF guard without disabling it.
- Five tests cover: RTL shell/logo/responsive rendering, CSRF/no-storage behavior, honest rejection of quarantined fixture login, non-enumerating recovery plus setup-token-only activation/setup surfaces, and protected-route login gating without fixture-data leakage.
- No test injects a legacy bearer token or bypasses W03.

## Freeze integrity

- Authoritative frozen raw diff: `C:\Users\bassam\haretna-frozen\w10-20261206-140452\candidate.diff`
- `RAW_SHA256=F7404FE487F403E617ABC160BF66B225D3266AA06119462A7B68AADC127CF5F7`
- `RAW_BYTES=773702`
- `MATCH=True`
- Staged candidate: exactly 54 files, all under `frontend/`; `BAD_COUNT=0`.
- Review-only companion diff: `C:\Users\bassam\haretna-frozen\w10-20261206-140452\candidate.review.diff` (769,567 bytes; excludes only `frontend/package-lock.json`).

## Verification evidence

Commands were run from the owned worktree.

| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `npm.cmd run lint` in `frontend/` | exit `0` |
| Production build | `npm.cmd run build` in `frontend/` | exit `0`; Vite built 136 modules |
| Real-browser harness | `node test/run-owned.cjs browser --web-worktree C:\Users\bassam\haretna-w10-web` in `backend/` | exit `0` |
| Diff whitespace | `git diff --check` | exit `0`, no whitespace errors (LF/CRLF notices only) |
| Backend immutability | `git status --short backend` | empty |
| Mobile immutability | `git status --short haretna_mobile` | empty |
| Container cleanup | `docker ps -a --filter "name=haretna-w00-"` | no leftover containers |

Latest browser evidence:

- Artifact directory: `backend/test/.artifacts/w00-browser-5d1280890b76f95273a13b7444160233`
- Playwright stats: `expected=5`, `skipped=0`, `unexpected=0`, `flaky=0`
- Duration: `50775.044 ms`
- Lifecycle: `ownershipValidated=true`, `containerRemoved=true`, `childrenClosed=true`, `childExit=0`
- Container: `haretna-w00-5d1280890b76f95273a13b7444160233` (removed)

## Honest limitations

1. Reopen has a real contract gap: the swap snapshot lacks `postId`. The UI only reopens a matching own-request title within the first 150 authenticated posts. Anonymous own requests cannot be owner-matched, so reopen remains an explicit visible failure rather than a guess.
2. The backend pilot browser actors are schema-default `QUARANTINED`. Real web-cookie `/auth/login` correctly rejects them with `AUTH_SESSION_UNAVAILABLE`. Authenticated Playwright coverage is therefore limited to honest pre-auth, cookie, CSRF, and UI tests. No W03 rule or fixture state was weakened to obtain an artificial login.
3. Text category filtering cannot fully cover anonymous structured category codes; the limitation is disclosed in the UI.
4. Recovery/phone-change authorization requires Super Admin and real evidence entered by an operator; the UI does not simulate approvals.

## Judge verdict

**Verbatim verdict:** `PASS (Yes/Merge)` — no blockers.

The read-only Judge review was executed directly on `opencode/deepseek-v4.1-flash-free`, the same model used for implementation. No subagent or alternate model was used for the verdict.

### Findings

- **BLOCKER:** none.
- **MAJOR:** none.
- **MINOR:** `DisputeView` renders `decision.outcome` and evidence `variant`/`mediaType` as raw server values. This is display-only and has no privacy, authorization, or persistence impact, but Arabic presentation of those fields is incomplete.
- **MINOR:** `InitiativesModerationTable`, `TicketsInbox`, `UserManagementTable`, `NotificationModal`, and the logout paths rely on the boot-time CSRF cookie instead of calling `ensureCsrf()` immediately before each mutation. The boot preflight and request interceptor still supply the header, so the real CSRF guard is not bypassed; this is a hardening gap.
- **NIT:** Login client-side validation throws `PHONE_REQUIRED`/`PASSWORD_REQUIRED`/`SETUP_REQUIRED`, but `run()` stores `errorMessage(err)`, so `displayError` never sees those codes and shows the generic Arabic error. Submission is still blocked correctly.
- **NIT:** Some action affordances rely on server rejection rather than pre-disabling: apply on an own anonymous request, appeal outside a notice/deadline, and rating an already-rated completed swap. No unauthorized effect was found.

## Operator Authorization

- Operator verdict: `Yes/Merge`
- W10 commit SHA: `d59dd235fd3d6b9cf0db8c550ebd9eeb0814e5e0`
- Integrated `pilot/w02-w03-auth` HEAD: `d59dd235fd3d6b9cf0db8c550ebd9eeb0814e5e0`
- Recorded: 2026-12-06
