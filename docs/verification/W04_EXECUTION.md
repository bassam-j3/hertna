# W04 execution record (backend browse, anonymity, coarse geography)

Status: in progress
Worktree: `C:/Users/bassam/haretna-w04-browse`
Branch: `pilot/w04-browse`
Baseline: `223eb954769c2be679d2897fb9d3451bbe0fc07f`

## 1. Scope and non-goals

Implemented backend-only behavior for REQUEST-only publication, structured
anonymous requests, and coarse canonical-neighborhood geography (A2/A3/A12/A16/
A24/A31/A32/A40). No mobile or W10 web UI work. No schema or migration changes.
No dependency, lockfile, audit or historical-migration edits.

## 2. Baseline safety analysis

- All new API rows keep the Prisma default `recordContract = QUARANTINED`. The
  W02 `w02_legacy_guard` trigger refuses deletion of PILOT rows
  (`W02_PILOT_HISTORY_RESTRICTED`); the owned fixture reset deletes posts/users
  for its nine actors. Marking W04 API rows PILOT would therefore break
  `pilot-contract` reset and the exact nine-user admin list assertion.
- The W02 SQL anonymous contract (`w02_post_pilot_contract`) is the structural
  definition of a safe anonymous request: controlled category/need codes,
  positive quantity, empty title/description/location, no image, no tags and no
  personal coordinates.
- Historic anonymous rows are already `QUARANTINED`; W02 forbids changing the
  contract marker and forbids `legacyFrozen = true`. Quarantine is therefore
  enforced in reads and writes: an anonymous row that fails the structural
  predicate is excluded from feed/detail (404) and is not editable.
- No favorites controller exists in this backend baseline; no favorites surface
  is exposed to probe. Alerts are owner-scoped and contain no linked post/user.
  Ratings already exclude anonymous-linked swaps; swaps already refuse anonymous
  post linkage and filter anonymous posts from participant lists.
- Browse requires an enabled, non-archived destination neighborhood; rows with
  no canonical neighborhood are never listed, so a new unknown-destination row
  cannot appear in browse as `UNKNOWN`. For W00 compatibility, a pre-W04 fixture
  row with no canonical neighborhood but legacy coordinate columns remains
  directly detail-readable (never listed) and reports
  `distanceBand: 'UNKNOWN'`. W04-created rows never persist coordinates, so a
  new unknown-destination row is neither listed nor detail-addressable.
  Neighborhoods that are disabled or archived are excluded from browse and
  detail.

## 3. Contract decisions

- Only `REQUEST` is accepted/returned. OFFER input is a safe 400
  (`REQUEST_INVALID` from validation; the filter never echoes input). A
  `?type=OFFER` filter is a safe 400 `POST_FILTER_UNAVAILABLE`.
- Anonymous content is limited to `anonymousCategoryCode`, `anonymousNeedCode`,
  `anonymousQuantity` (1..100), `urgent` and an optional enabled canonical
  neighborhood. Title/description are generated server-side from Arabic
  templates and never persisted. Free text, images, tags and coordinates are
  rejected with `POST_ANONYMOUS_UNAVAILABLE`/`POST_ORIGIN_UNAVAILABLE`.
- Anonymous projections are audience-uniform: owner and non-owner both receive
  no `user`, `userId`, `authorId` or author name/avatar. Owner-only mutations are
  authorized server-side by ownership, not by a response field.
- Toggle rules: ordinary -> anonymous is rejected (`POST_ANONYMOUS_UNAVAILABLE`)
  because existing free text cannot be silently retained; anonymous -> ordinary
  requires non-empty `title` and `category` in the same PATCH, then clears the
  structured anonymous fields.
- Anonymous projections render only the controlled `anonymousCategoryCode` as
  `category`; a historic row whose `category` column still contains free text is
  quarantined even when its structured codes are valid, so private text is never
  echoed.
- Legacy `OFFER` rows are not editable or deletable through W04; update/delete
  reject non-`REQUEST` rows with 404 `POST_RESOURCE_UNAVAILABLE`. W02 constraints
  forbid inserting such a row, so the gate is proven with a service-level fake.
- `DELETE /api/posts/:id` converts Prisma `P2003` (exchange history FK) and
  `P2025` (concurrent delete) into 404 `POST_RESOURCE_UNAVAILABLE` instead of a
  500; `legacyFrozen` rows are read-only. No favorite endpoints exist in this
  backend, so none are invented.
- Geography: `GET /api/neighborhoods` returns enabled, non-archived canonical
  neighborhoods with `centroidLat`/`centroidLng`. Post browse/detail accept an
  explicit `originNeighborhoodId`; co-located -> `SAME_NEIGHBORHOOD` (identity
  based, even without a centroid), different neighborhoods under 10 km ->
  `NEARBY`, 10 km or more -> `FAR`, otherwise `UNKNOWN`. A different destination
  neighborhood with an absent centroid, or a missing origin, is always
  `UNKNOWN`; there is no actor-residence fallback and no arbitrary GPS origin.
  Unknown/disabled/archived origin ids are a safe 400
  `POST_ORIGIN_UNAVAILABLE`.
- Pagination: `limit` default 20 (1..50) and `offset` default 0 (>= 0), stable
  order `createdAt DESC, id DESC`; malformed values are a safe 400
  `POST_FILTER_UNAVAILABLE`. List responses remain arrays for baseline
  compatibility.

## 4. File inventory (candidate)

- `backend/src/posts/posts.service.ts`
- `backend/src/posts/posts.controller.ts`
- `backend/src/posts/dto/create-post.dto.ts`
- `backend/src/posts/dto/update-post.dto.ts`
- `backend/src/common/projections/post.projections.ts` (new)
- `backend/src/neighborhoods/neighborhood.projection.ts` (new)
- `backend/src/neighborhoods/distance-band.ts` (new)
- `backend/src/neighborhoods/neighborhoods.service.ts` (new)
- `backend/src/neighborhoods/neighborhoods.controller.ts` (new)
- `backend/src/neighborhoods/neighborhoods.module.ts` (new)
- `backend/src/app.module.ts` (NeighborhoodsModule registration only)
- `backend/test/request-browse.e2e-spec.ts` (new)
- `backend/test/privacy-projections.e2e-spec.ts` (new)

Out of scope and untouched: migrations, schema, lockfile/package files,
`http-exception.filter.ts`, users/ratings/alerts services (their projections
already satisfy the audience tests), mobile, web.

## 5. Verification evidence

All commands were run in `C:/Users/bassam/haretna-w04-browse/backend` unless noted.
Docker Desktop was running; only the pre-existing `haretna-db-1` and
`haretna-frontend-1` containers existed before and after the runs. No
`haretna-w00-*` container remained.

| Command | Result |
| --- | --- |
| `npm.cmd run build` | exit 0 |
| `npx.cmd tsc --noEmit -p test/tsconfig.json` | exit 0 |
| Non-fixing `npx.cmd eslint` on all 12 candidate source/test files | exit 0, 0 errors / 0 warnings |
| `git diff --check` (repo root) | exit 0 (only Git CRLF notices) |
| `npm.cmd run test:owned-guards` | 83 pass, 0 fail, 0 skipped |
| `npm.cmd test -- --testPathIgnorePatterns "test/e2e" --runInBand` | 1 suite passed, 10 tests passed |
| Owned E2E: `node test/run-owned.cjs e2e --label w04-browse4 --runInBand --testPathPatterns "request-browse\|privacy-projections"` | 29 passed, 0 failed, 0 skipped, 0 startup failures; exact owned container removed |
| Owned E2E: `... --label w04-full4 --runInBand --testPathPatterns "pilot-contract\|auth-session-race\|auth-session-flow\|request-browse\|privacy-projections"` | 125 passed, 0 failed, 0 skipped, 0 startup failures; exact owned container removed |

Evidence artifacts (untracked):

- `backend/test/.artifacts/w04-browse4-f33e5a09210e3e1cbfe4c8347091d086`
- `backend/test/.artifacts/w04-full4-cbcd4d95b640b0275d7a8083e0c2151d`

Cross-suite fixture hygiene: `test/helpers/pilot-fixtures.ts` uses fixed
synthetic phones, so only one fixture actor set can exist in the owned database.
`pilot-contract` intentionally leaves its actors after it finishes; before
seeding, both W04 specs clear any finished fixture set by those fixed phones
using `clearPilotFixtures` (never PILOT rows), then seed their own. Each W04
suite clears its own graph in `afterAll`, so the exact-nine-user admin assertion
and every later suite remain valid in either execution order. This was verified
by the 125-test combined run.

Environment note: the initial `npm ci --ignore-scripts` ended with npm exit 1
after installing the tree (output tail was the audit advisory). `npm ls
--depth=0` exits 0 with no unmet/invalid entries, and the owned runner performs
its own locked engine setup, `prisma migrate deploy`, and `prisma generate`
before each E2E run, so all verification above is against the generated client
and the owned disposable database.

## 6. Frozen candidate and independent review

The candidate is the staged diff of exactly the 12 allowed backend files (4
modified, 8 added). Untracked local evidence (`docs/verification/W04_EXECUTION.md`
and `.scratch/pilot-w04/issues/01-w04-browse.md`) is intentionally outside the
freeze.

- Frozen directory: `C:/Users/bassam/haretna-frozen/w04-20261115-014801/`
- Diff: `candidate.diff` (UTF-8/LF, `git diff --cached --binary`)
- SHA256: `a90b2326f31e34464ae65085701cf9bea557fae57afe66b95f21d02ec55ec21f`
- Size: 110614 bytes; stat 2985 insertions(+), 71 deletions(-)
- Baseline/parent: `pilot/w02-w03-auth` @
  `223eb954769c2be679d2897fb9d3451bbe0fc07f`; branch `pilot/w04-browse`
- Manifest, stat, status, HEAD and branch snapshots are stored beside the diff.
  `git apply --check --reverse` against the worktree exits 0 and the recorded
  SHA256 matches.

Review history:
- Round 1 `w04-20261115-004827` (SHA256 `49201bc3...`) rejected for
  toggle-to-ordinary `urgent: null` -> 500.
- Round 2 `w04-20261115-011110` (SHA256 `d7a921b2...`) rejected for:
  1. null-neighborhood rows browse-listed and detail-addressable;
  2. a historic anonymous row could echo free-text category;
  3. legacy OFFER rows editable and returned as OFFER.
- Round 3 (current) fixes all three:
  1. Browse lists only enabled/non-archived destinations. Pre-W04 fixture rows
     with legacy coordinates remain direct-detail-only for the non-negotiable W00
     pilot-contract assertion; W04-created rows never persist coordinates, so a
     new unknown-destination row is neither listed nor detail-addressable.
  2. Anonymous projections render only the controlled `anonymousCategoryCode`;
     the JS predicate also requires `category === code`, and the SQL-equivalent
     WHERE requires `category IN` controlled codes. A category-only impostor is
     quarantined from list/detail.
  3. Update/delete require `type === REQUEST` and reject `legacyFrozen`; a
     service-level fake proves the legacy OFFER gate because W02 constraints
     forbid inserting an OFFER row (`w02_new_request_only` plus the legacy
     marker trigger).
  Additional hardening: `P2025` delete race -> 404, `legacyFrozen` read-only,
  toggle accepts an enabled destination neighborhood.

Independent Judge verdict for round 3, commit and merge hashes are appended when
available.

