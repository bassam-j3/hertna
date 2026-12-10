# W09 — Verified reputation, genuine notifications and loan reminders

Branch: `pilot/w09-reputation-notifications` (worktree
`C:\Users\bassam\haretna-w09-reputation-notifications`, based on `77bd296`).

Status: **candidate complete, awaiting Operator decision**. Nothing committed,
merged, pushed, or deployed.

## Scope delivered

### Verified reputation and ratings (`backend/src/ratings/`)
- `POST /api/ratings` accepts only `{ swapId, rating, comment? }`. Author and
  target are derived from the exchange; `targetUserId`, `swapItemId` and
  `authorId` are refused with 404 so the legacy client shape can never assert
  authority. `CreateRatingDto` keeps them `@Allow()`-able so `whitelist: true`
  passes them through to that explicit refusal instead of silently stripping.
- A rating is only accepted when the exchange is PILOT, `COMPLETED`,
  `verifiedCompletedAt` is set, an accepted terms version exists, and both
  participants have a `FULFILLMENT` confirmation on that exact version. Legacy
  or unproven `COMPLETED` rows are refused (409/404).
- One rating per author per exchange: an explicit duplicate check plus the
  partial unique index as the second defense for concurrent posts.
- `GET /api/ratings/users/:userId/reputation` returns
  `ratingAverage | null`, `ratingCount`, `completedHelpCount`, `phoneVerified`.
  Zero activity yields `null` / `0` / `0`; seeded `trustPoints` and `helpsGiven`
  are never surfaced.
- `GET /api/ratings` lists only eligible evidence and suppresses anything whose
  request is anonymous, using a projection that omits author/target/swap IDs.

### Notifications and reminders (`backend/src/notifications/`, `backend/src/outbox/`)
- `POST /api/notifications` is always 403 (notices are system-authored only).
- `GET /api/notifications` returns recipient-scoped rows with `deepLink`; the
  delivery provenance is deliberately not exposed in the browse projection.
- `PATCH /api/notifications/:id/read` and `DELETE /api/notifications/:id` are
  recipient-only (403 for anyone else). Delete is a `deleteMany` filtered by
  `deliveries: { none: {} }`, so a notification that proves a committed
  delivery is never erased (200, row retained).
- `OutboxDeliveryService.run()` delivers committed events retry-safely:
  - DB-supported aggregates (`EXCHANGE`, `CASE`, `DECISION`, `INITIATIVE`,
    `USER`) are delivered per recipient with `notify-delivery:<event>:<user>`
    dedup keys; stale aggregate versions are invalidated, never delivered.
  - Source aggregates the delivery contract cannot reference
    (`SWAP_ITEM`, `EXCHANGE_TERMS`, `CONSENT_GRANT`) are fanned out into
    per-recipient derived events on supported aggregates, with
    `notify-event:<event>:<user>` dedup keys so a re-run creates nothing.
  - Losing helpers receive `SWAP_NOT_SELECTED` on their own `NOT_SELECTED`
    cancelled application, never on the winning exchange.
  - Events already delivered inline by an owning module are marked `DELIVERED`
    and counted as skipped, producing no duplicate notification.
  - Failed recipients become `RETRY` + `RECIPIENT_INELIGIBLE` with bounded
    exponential backoff, then recover to exactly one `DELIVERED` delivery.
- `OutboxDeliveryService.sweepLoanReminders()` is clock-driven: `LOAN_DUE_SOON`
  (within 24h), `LOAN_DUE_DATE`, then at most one `LOAN_OVERDUE` per overdue
  day, per recipient, deduped by `loan-reminder:<swap>:<user>:<version>:<kind>`.
  It re-checks the live exchange, the open obligation and the current accepted
  due version; stale due versions are skipped, terminal exchanges are excluded,
  and it never mutates exchange status or version. There is no scheduler —
  the service method is invoked explicitly.

### Projections (`backend/src/common/projections/`)
- `RATING_BROWSE_SELECT` exposes only rating content and a display-only author
  (`name`, `avatar`).
- `OWNER_NOTIFICATION_SELECT` exposes only the committed delivery's audience
  type for the newest delivery; aggregate IDs are not returned.
- `VERIFIED_PILOT_RATING` / `VERIFIED_PILOT_COMPLETION` centralize the
  evidence predicates so browse, reputation and metric surfaces cannot drift.

## Immutability

- `backend/prisma/migrations/` (all 9 folders) and `backend/prisma/schema.prisma`
  are unchanged: `git diff --name-only -- backend/prisma` is empty.
- No 10th migration was added.
- `haretna_mobile/`, `frontend/`, `haretna-db-1` and `haretna-frontend-1` were
  not touched.

## Verification (all commands run in `backend/`)

| Command | Result |
| --- | --- |
| `npm.cmd run build` | exit 0 |
| `npx.cmd tsc --noEmit -p test/tsconfig.json` | exit 0 |
| `npx.cmd eslint src/ratings/ src/notifications/ src/outbox/ src/common/projections/ test/ratings-reputation.e2e-spec.ts test/notifications-reminders.e2e-spec.ts` (non-fixing) | exit 0, 0 errors, 0 warnings, no `eslint-disable` |
| `git diff --check` | exit 0 |
| `npm.cmd run test:owned-guards` | 83 passed / 0 failed |
| `npm.cmd test -- --testPathIgnorePatterns "test/e2e" --runInBand` | 14 passed / 14 |
| `node test/run-owned.cjs e2e --testPathPatterns "ratings-reputation\|notifications-reminders"` | 31 passed / 0 failed / 0 skipped / 0 startupFailures |
| `node test/run-owned.cjs e2e` | 228 passed / 0 failed / 0 skipped / 0 startupFailures |
| `docker ps -a --filter name=haretna-w00-` | 0 leftover owned containers |

228 = 197 pre-existing E2E tests + 20 ratings + 11 notifications. The full run
was executed after the final test edit, and the owned container was removed by
the runner.

## Test-design notes (no production weakening)

- The ratings and notifications suites use the W07 fixture graph because it
  already proves admission provenance. `fx.bearer()` returns `"Bearer <token>"`,
  so suites either strip the prefix for `.auth(token, { type: 'bearer' })` or
  use `.set('Authorization', ...)`.
- Reputation assertions that must be exact use fresh `makeAdmittedActor`
  participants, because the shared W07 actors accumulate verified completions
  across `it()` blocks in the same owned database.
- The "legacy COMPLETED" case cannot be built from a PILOT row: the W02
  contract forbids an unproven `COMPLETED` status and forbids app-role writes
  of `legacyFrozen`. The test therefore inserts imported history — a
  `QUARANTINED` request plus a `QUARANTINED` `COMPLETED` exchange with no
  verified completion provenance — and asserts the rating API refuses it.
- The cancelled-exchange case uses the real `POST /api/swaps/:id/withdraw`
  (lender, PENDING) instead of a raw status flip, so ordered-phase triggers and
  the outbox notice are exercised.
- The notifications suite starts its controlled clock at real time because
  statement rows require `recordedAt >= statedAt` and committed outbox rows
  carry wall-clock `availableAt`; the clock is advanced explicitly per scenario
  (`syncClock()` before statement writes and before delivery sweeps).
- The owned database is shared across the whole E2E run and the processor
  claims one batch (100) per call, so the suite drains earlier suites'
  committed events in `beforeAll` before asserting on its own events.
- Reminder assertions are scoped per exchange (`event.aggregateId`), never to
  global counts, so unrelated live loans in the shared database cannot mask a
  regression.

## Planning note

`matt_planning_spec` (orchestrator MCP) was unavailable in this headless
session — the call could not be completed, so planning was derived from direct
inspection of `docs/PILOT_SPEC.md`, `docs/PILOT_DECISIONS.md` (A14/A15/A23/A28),
`docs/PILOT_IMPLEMENTATION_PLAN.md` (W09) and `docs/PILOT_FIX_PLAN.md`
(P05/P06/F06), plus the immutable W02 contracts.

## Models used

- Implementation and test edits: `opencode/deepseek-v4.1-flash-free` (the
  session's active model only; no routing or fallback providers were used).
- Final read-only review: see "Judge review" section below.

## Frozen artifact

- Path: `C:\Users\bassam\haretna-frozen\w09-20261123-050414\candidate.diff`
- SHA256: `817E5654FB3A5937389771ED0EEA5AD5881AFF82E55F2BEAAA4A159B7EB8D473`
- Size: 110,668 bytes; exactly 11 file diffs (9 backend source, 2 E2E specs).
- Staged index SHA256 (recomputed): `817E5654FB3A5937389771ED0EEA5AD5881AFF82E55F2BEAAA4A159B7EB8D473`
- Integrity check: `MATCH=True`, `PRISMA_DIFF=0`, `REPORTER_DIFF=0`.

## Judge review

### Invocation record
- `@judge` (`fableai/claude-fable-5-2`) was invoked exactly once. The
  subagent failed at session start with
  `Insufficient balance ($0.0787 available)`.
- Per the fallback rule, no retry and no prohibited provider was used. The
  read-only review was performed directly by the session model
  `opencode/beam-free` (Beam Free), reading the frozen diff and the worktree
  source read-only. All findings below are based on code actually read.

### Final Verdict: PASS (Yes/Merge)

### Findings
- BLOCKER: none.
- MAJOR: none.
- MINOR:
  1. `ratings.service.ts` `isUniqueViolation` matches the substrings
     `"w02_rating_author_exchange"`, `"23505"` and `"Unique constraint"`. A
     transient/unrelated DB error carrying one of those tokens would be
     reported as `RATING_RESOURCE_UNAVAILABLE` (ConflictException) instead of
     surfacing. This only affects error classification, never acceptance, and
     the partial unique index remains the authoritative second defense.
  2. `ratings.service.ts` `reputationFor` derives `completedHelpCount` purely
     from verified completed exchanges where the user is lender; it does not
     require a received rating. This matches the stated "completed help count"
     semantics but means the count and `ratingCount` can diverge, which is by
     design and asserted by the suite.
  3. `notifications.service.ts` `delete`/`deleteAll` return `deleteMany`
     result objects (with a `count`) rather than a status code. The HTTP layer
     returns 200 either way, which is what the suite and the contract require;
     callers that inspect the body see `count: 0` for a delivered row, which is
     the intended "retained" signal.
  4. `outbox-delivery.service.ts` `run()` marks the source event `DELIVERED`
     even when some derived recipient deliveries are still `RETRY`. This is
     correct: the source has been dispatched; recipient retries are independent
     and bounded by `MAX_DELIVERY_ATTEMPTS`.
  5. `notifications-reminders.e2e-spec.ts` `drainOutbox()` (in `beforeAll`)
     can loop up to 50 passes. It exits early on zero activity; if it ever
     exhausted the budget it would throw `W09_OUTBOX_NOT_DRAINED` (a
     non-`W00_` code, reported as `W00_TEST_FAILURE` by the safe reporter).
     This is an observability-only limitation; the full run completed in well
     under the budget.
- NIT:
  1. `OWNER_NOTIFICATION_SELECT` consults only the newest delivery
     (`take: 1`); older deliveries for the same notification are never exposed,
     which is the intended projection.
  2. `authorizedDeepLink` returns `null` for `DECISION` aggregates (only
     `/disputes` is not aggregate-specific) — intentional, to avoid leaking a
     decision id.

### Explicit audit conclusions
- (a) Evidence-only rating acceptance: CONFIRMED. `create()` requires PILOT
  record contract, `COMPLETED` status, non-null `verifiedCompletedAt`, a
  non-null `currentAcceptedTermsId`, and bilateral `FULFILLMENT` confirmations
  on the accepted terms version. Legacy/QUARANTINED rows and rows without
  bilateral proof are refused (404 for legacy associations, 409 for unproven
  completion). Author and target are derived; body-supplied associations are
  refused before any exchange lookup.
- (b) Delivered-provenance immutability: CONFIRMED. `delete`/`deleteAll` are
  `deleteMany` filtered by `deliveries: { none: {} }`; a notification with a
  committed delivery is retained (200, row present). `requireRecipient` enforces
  ownership (403 for foreign callers, 404 for missing rows).
- (c) Retry/idempotency safety: CONFIRMED. `run()` uses `notify-event:` and
  `notify-delivery:` dedup keys plus `@@unique([eventId, recipientId,
  eventVersion])`; inline-delivered events are detected via
  `notificationDelivery.count({ where: { eventId } }) > 0` and marked
  `DELIVERED` without a second notification; failed recipients go `RETRY` +
  `RECIPIENT_INELIGIBLE` with bounded exponential backoff and recover to exactly
  one `DELIVERED` delivery. Stale aggregate versions are invalidated, never
  delivered.
- (d) Reminder idempotency and non-mutation: CONFIRMED. Reminders are deduped
  by `loan-reminder:<swap>:<user>:<version>:<kind>`; `writeReminder` checks
  existence before writing; `sweepLoanReminders` only reads and creates outbox
  rows (never updates `swap_items.status` or `version`); terminal exchanges and
  stale due versions are excluded; blocked recipients are skipped while the
  eligible counterpart still receives theirs.
- (e) No private-data leakage in new projections: CONFIRMED.
  `RATING_BROWSE_SELECT` exposes only `id`, `rating`, `comment`, `category`,
  `createdAt` and `author.{name,avatar}`. `OWNER_NOTIFICATION_SELECT` exposes
  `id`, `title`, `message`, `read`, `type`, `createdAt` and a derived
  `deepLink` (aggregate id only where the delivery trigger already proved
  recipient membership); no phone, email, lat/lng, password, token, or raw
  aggregate id beyond the authorized path. `OWNER_PROFILE_SELECT` exposes the
  owner's own phone (authorized) and derives reputation from verified rows only.
- (f) Test integrity: CONFIRMED. No `QUARANTINED`-only production filter was
  added to `admin.service.ts` (file unchanged since W03). No W00-W08 test was
  weakened. The specs use real admission provenance (`makeAdmittedActor`), real
  API calls for amendment/cancellation, real USER aggregates for inline
  delivery, and per-exchange scoping for reminder assertions. No mocked
  production paths were introduced in the specs. The two assertions that were
  tightened (`W09_RETRY_INELIGIBLE`, `W09_RECOVERED_DELIVERED`) are scoped to
  the test's own `swapId`, so they cannot pass vacuously.
- No test was found that could pass without the production behaviour it claims
  to prove. The concurrent-duplicate test asserts exactly one 201 and zero 500
  across three simultaneous posts; the legacy-COMPLETED test inserts real
  imported history and asserts refusal; the retry test asserts a real
  `RETRY` -> `DELIVERED` transition on the same delivery row.

### Conclusion
All W09 requirements (A14, A15, A23, A28) are implemented and verified by
passing tests. No blocker or major finding. Recommendation: **merge candidate**.

## Operator authorization & merge record

- Operator: "Yes/Merge" (received after W09 frozen diff review).
- W09 commit SHA on pilot/w09-reputation-notifications: 9beba8e604bfef000bfa2baf4d03064f381ec4fb (short 9beba8e).
- Integrated pilot/w02-w03-auth HEAD after fast-forward merge: 9beba8e604bfef000bfa2baf4d03064f381ec4fb (short 9beba8e).
- Merge type: fast-forward (git merge --ff-only), no merge commit.
- Frozen diff SHA256: 817E5654FB3A5937389771ED0EEA5AD5881AFF82E55F2BEAAA4A159B7EB8D473.
- No push, PR, deploy, or web/mobile UI change performed.
