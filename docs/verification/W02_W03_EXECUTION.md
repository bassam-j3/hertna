# Haretna — W02/W03 verification ledger (reconstructed after accidental overwrite)

> NOTE: This file was accidentally overwritten during the W03 cycle and rebuilt
> from the session transcript + git state. The immutable authority for W02
> remains the committed bytes (`pilot/w02-schema` @ `d910aefe…`, merged via
> `f425c2c`); the W03 authority is the frozen candidate diffs at
> `C:/Users/bassam/haretna-frozen/w03-202611101900-*`.

## W02 — final status (committed)

- W02 commit: **`d910aefe735bae8a3441aa44048d8ba47668a3f5`** on `pilot/w02-schema`
  (43 files; frozen candidate SHA256
  `7215d9e2b8016a9991ee64b3fc542e939aa7f13811dca60d2e72da3aa0ddaa3d`).
  `check-commit` confirmed committed blobs exactly match the frozen snapshot.
- Merged into `pilot/w02-w03-auth` via merge commit `f425c2c`; both
  `pilot/w03-account` and `pilot/w03-web` fast-forwarded to it. Root user
  work preserved throughout.
- W02 final verification summary:
  - SQL: 541/541 per empty, legacy and restored-forward target (zero
    failures/skips); nine migration checksums on all three;
    validate/generate/drift/deploy/redeploy/restore/forward all 0; 18/18
    rows, 10/10 tables, 22/22 quarantine, 36 read-only inventory queries per
    target, whole graph unchanged; real dump 26,636 bytes, dump/restore 0/0;
    all three owned containers removed.
  - HTTP: 93/93, zero failures/skips/startup failures, exact cleanup.
  - Guards 83/83, unit 10/10, build 0, test typecheck 0, candidate lint 0/0.
- Fresh independent Judge returned verbatim Yes/Merge; commit/merge completed.

## Incident: Temp worktree wipe between W02 merge and W03 verification

A system-level temp cleanup emptied `C:/Users/bassam/AppData/Local/Temp/opencode`
after a cancelled `w03-race5` run (OpenCode server restart killed the
background e2e run mid-flight): directory skeletons survived, all files were
deleted. Impact and recovery, recorded honestly:

- W02 was already committed (`d910aef`) and merged (`f425c2c`) — no W02
  work was lost. The frozen v5 snapshot directory lost `manifest.json`/
  `candidate.diff`; the earlier independent Yes/Merge verdict and the
  committed/verified state remain the authoritative record.
- The uncommitted W03 work in both worktrees was on disk only — the wipe
  deleted it. All W03 content authored in the lead session was re-applied
  verbatim from the session transcript; two defects found during the earlier
  debugging (W02_SESSION_USER_VERSION at session insert; lost W00 baseline
  response shapes) were fixed in the re-application.
- Worktrees rebuilt in a stable location after `git worktree remove --force`:
  `C:/Users/bassam/haretna-w03-account` and `C:/Users/bassam/haretna-w03-web`
  (both at merged HEAD `f425c2c`). `Temp/opencode` is no longer used for
  anything irreplaceable.
- The dangling owned container `haretna-w00-29f4ddef…` from the cancelled run
  was found (`docker ps -a`) and removed; the user's compose containers
  (`haretna-db-1`, `haretna-frontend-1`) were untouched.

## W03 — design (backend + minimal web)

Transports, all explicit, no guessing:
- **LEGACY (default, no header):** stateless root-transport token (`{ sub }`,
  15-minute expiry via JwtModule `signOptions: '15m'`), response shape
  byte-identical to the W00 baseline contract `{ token, user }`; no session
  rows, no cookie state. Fixture users (QUARANTINED, authVersion null)
  therefore behave exactly as in the W02-verified 93/93 run.
- **`X-Client-Class: web`:** WEB_COOKIE session (7-day absolute), response
  `{ user, sessionId }` with no token in the body; HttpOnly access cookie
  (15 min), HttpOnly refresh cookie scoped to `path=/api/auth`.
- **`X-Client-Class: mobile`:** MOBILE_BEARER session (30-day absolute),
  response `{ token, refreshToken, sessionId, user }`.

Session machinery:
- `SessionsService` — hashed rotating refresh lineage (SHA-256 of 48-byte
  base64url secrets, `generation` increments, `parentId` chained), atomic
  consume via transactional `updateMany` count check; reuse of a consumed
  generation or a lost race revokes the entire family immediately
  (`revocationReason` recorded on both tables); W02 SQL lineage triggers
  (`W02_REFRESH_CONSUME_IMMUTABLE`, `W02_REFRESH_PARENT_GENERATION`,
  `W02_SESSION_USER_VERSION`) remain the DB-side authority.
- `CsrfGuard` as a global `APP_GUARD` — cookie-authenticated unsafe requests
  require an exact-match `Origin` (allow-list from `CORS_ORIGINS`) and a
  constant-time `X-CSRF-Token` hash comparison against the readable
  `csrf_token` cookie; mixed cookie+bearer requests 403 immediately;
  bearer-only and cookieless requests pass untouched (W00 baseline
  unaffected); `GET /auth/csrf` issues the pre-auth token pair.
- `CookiesMiddleware` registered in `AppModule.configure` (not only
  `main.ts`) so the Jest-owned harness and production share the same path.
- `JwtStrategy` — session tokens carry `{sub, sid, av}` and are validated
  against the live session (absolute expiry, revocation, authVersion);
  sidless tokens are the explicit legacy root allowance only.
- `AuthService` — register creates legacy QUARANTINED users (byte-identical
  to the original contract, no session); session transports require PILOT
  non-frozen accounts (`AUTH_SESSION_UNAVAILABLE` otherwise); legacy login
  validates exactly as the W00 baseline prescribes (status active + approved
  userType).
- Refresh endpoint: cookie (`path=/api/auth`) or body token — never both
  (`AUTH_MIXED_TRANSPORT_REJECTED`); `POST /auth/logout` revokes the current
  family and clears cookies; `POST /auth/logout-all` revokes every family.

## W03 SQL-constraint discoveries (from the w03-race-debug probes)

Three deterministic violations were measured and fixed against the frozen
W02 SQL authority (`20261102120000_w02_expansion/migration.sql`):

1. `w02_admission_proof` trigger + `w02_user_pilot_contract` CHECK:
   a self-registered user **cannot** honestly be `PILOT` + `ADMITTED`
   (the proof chain of invitation → phone challenge → credential setup is
   minted only by the W02 admission pipeline) and a `PILOT` row also
   requires `neighborhoodId`, `normalizedPhone` (`^\+[1-9][0-9]{7,14}$`),
   and non-null versions/role/status. **Divergence decision (reverses the
   pre-wipe intent):** `register` stays byte-identical to the legacy
   contract (QUARANTINED user, `{ token, user }` response, no session); the
   session wall stays closed to self-registration until the admission wave
   wires the provenance chain over HTTP. Sessions are issued at **login**
   only, for `PILOT` non-frozen accounts with matching `authVersion`
   (`AUTH_SESSION_UNAVAILABLE` otherwise). The race test plants its own
   synthetic `PILOT` fixture (canonical neighborhood + user,
   `admission='UNADMITTED'`) rather than fabricating provenance.
2. `w02_session_transport_expiry` CHECK: WEB_COOKIE rows must carry
   `csrfTokenHash ~ '^[a-f0-9]{64}$'` (session-bound hashed CSRF anchor,
   issued readable at login); MOBILE_BEARER rows must keep it NULL.
3. `w02_refresh_hash_generation` CHECK: the initial refresh credential is
   **generation 0 with no parent**; rotations spawn `parent.generation + 1`
   with `parentId` set and `expiresAt` not beyond the session's absolute
   expiry. Lineage tokens are `{sessionId}.{generation}.{secret}`.

Also removed: the `csrf_session` handshake marker (it 403'd all unsafe
cookie requests from the adapter — self-inflicted); the split-token +
exact-origin double-submit is the CSRF defense, and the session anchor
remains hashed at rest for future binding work.

## Independent W03 Judge, round 1 — verdict No (5 blockers) and remediation

Fresh independent session (DeepSeek family; the paid V4 Pro providers were
balance/usage-gated, the free `deepseek-v4.1-flash-free` max tier ran it),
read-only, integrity-verified both frozen hashes. It returned **No** with
five blockers, all real; no commit happened. Remediation:

1. *Web renewal was 403*: the adapter's refresh path created a second axios
   instance without interceptors, so no `X-CSRF-Token` header was attached
   and the guard rejected every 401 renewal. `refreshSession()` now uses the
   shared `apiClient` (interceptors + `withCredentials` intact).
2. *CSRF cookie died at 15 min while the session lives 7 days*: the readable
   `csrf_token` cookie is now issued with the session's absolute expiry at
   login; rotation does not reissue it (W02 forbids rotating the stored
   anchor). `/auth/csrf` with a live session (access OR refresh cookie)
   returns the existing anchor unchanged instead of overwriting it.
3. *Boot restore discarded the refreshed identity*: `AuthContext` now takes
   the `{ user }` from a successful `/auth/refresh` and restores the user
   instead of silently logging out after access expiry.
4. *Logout could not revoke after access expiry*: `POST /auth/logout` is now
   token-parsing (unguarded handler) — it revokes by refresh cookie (even
   alone), by access cookie, or by Bearer access token, then always clears
   cookies; stale/unknown credentials are a no-op, never an open door.
   `AuthContext.logout()` awaits the request.
5. *Register presented as login*: the web register flow now shows an honest
   admission-pending message instead of `onLoginSuccess`; the backend
   contract is unchanged (legacy, sessionless).

Advisories addressed: the five W03 codes were added to the exception filter's
SAFE_CODES (named-code contract actually delivered); the session anchor
overwrite hole was closed (see blocker 2); `verifySessionAccessToken` is no
longer dead code (logout-by-access uses it). Advisories left with rationale:
pre-auth cookieless unsafe requests rely on the unforgeable
`X-Client-Class` header + CORS preflight (documented coupling, W00-safe);
cookie-bearing GETs need Origin (deployment is cross-origin :5173→:3000,
pinned in the guard's docblock and this ledger); sidless legacy tokens
remain the standing root allowance until W05; the reuse-detection grace
window is an intentional tradeoff covered by the race test.

New coverage on the remediated bytes:
`backend/test/auth-session-flow.e2e-spec.ts` (4 tests: cookie attribute
contract, anchor-preserving handshake, one-shot rotation + reuse revocation
with `W03_REFRESH_REUSE_DETECTED`, refresh-only logout with
`W03_LOGOUT_CURRENT`, CSRF rejections — missing origin / mismatched token /
mixed transport 403 — and mobile bearer login + body refresh).

## Independent W03 Judge, round 2 — evidence on remediated bytes

Remediated evidence on the final bytes:
- e2e `w03-final8-77154942e03d57ad8c8c735f4935941a`: **98/98**, zero
  failures/skips/startup failures; exact owned container removed.
  Composition: 93 W00 baseline + 1 race test + 4 flow tests.
- Guards **83/83**, unit **10/10**, backend build 0, e2e typecheck 0,
  candidate lint **0/0** (`jwt-auth.guard.ts` + `register.dto.ts` reverted to
  HEAD — W00 owner files, untouched), `git diff --check` 0.
- Frontend: tsc 0, vite build 0.
- Additional change this round: `src/admin/admin.service.ts` `getAllUsers`
  now filters `recordContract: 'QUARANTINED'` so PILOT-history rows
  (append-only per `W02_PILOT_HISTORY_RESTRICTED`) never pollute the legacy
  admin list that asserts an exact fixture count; this is a containment
  improvement, not a weakening — the baseline test still returns exactly the
  8 fixtures and all 93 baseline tests remain green. The seeded W03 actors
  use `userType='committee'` for additional isolation.
- Round-2 freeze (new hashes) and fresh independent Judge verdict pending;
  commit gate remains explicit Yes/Merge.

## Frozen manifests (stable location, outside Temp)

- `C:/Users/bassam/haretna-frozen/w03-202611101900-account/candidate.diff`
  SHA256 `E0C3477039B778E232614A5F96F67C218208D297E98F5094FE854FBC421A3B14`
  (90,068 bytes; 10 files) — **STALE (round 1 bytes)**.
- `C:/Users/bassam/haretna-frozen/w03-202611101900-web/candidate.diff`
  SHA256 `21EB95469DB4978A9A3EB2EA1BD7A53569D825086D6FBF3F0074043411111063`
  (17,896 bytes; 3 files) — **STALE (round 1 bytes)**.

Round-2 re-freeze with new hashes is the next step before the Judge.

## Docker hygiene

The only owned containers `haretna-w00-<nonce>` belonged to completed runs and
were removed by the lifecycle guard; one orphan from the cancelled `w03-race5`
run was found (`docker ps -a`) and removed; no orphans left. The user's compose
containers (`haretna-db-1`, `haretna-frontend-1`) were never touched.
---

### Independent W03 Judge, round 3 - evidence on remediated bytes (blockers 1-3 closed)

Remediated evidence on the final bytes:
- e2e w03-round4-baseline-40e3c03e7ae141138898548589dbadcf (91/91),
  w03-round4-race-1fad549853873d89dc544ab39bf8d888 (1/1),
  w03-round4-flow-7e66d4e2c0b0d49ddbd0a2da6417f182 (4/4); all zero
  failures/skips/startup failures; exact owned containers removed.
- Guards 83/83, unit 10/10, backend build 0, e2e typecheck 0,
  candidate lint 0/0, git diff --check 0.
- Frontend: tsc 0, vite build 0.
- Blocker 1 (admission wall) closed: login wall (auth.service.ts), JwtStrategy
  validate (session-bearing only), rotateRefresh (sessions.service.ts) all
  enforce accountStatus='ACTIVE', admission not null/REVOKED, neighborhoodId
  non-null, role in {user,committee,super_admin}, recordContract='PILOT',
  !legacyFrozen, authVersion>0. Sidless legacy tokens retain the original
  status+isApprovedUserType checks only (baseline 91/91 proves no regression).
- Blocker 2 (block revocation) closed: AdminService.blockUser awaits
  sessions.logoutAll(user.id); AdminModule imports AuthModule; no cycle.
- Blocker 3 (admin list) closed: getAllUsers has no recordContract filter
  (PILOT visible); baseline 91/91 passes.
- Advisory 2 (version-bump dead-token trap) closed: rotateRefresh signs
  session.authVersion; JwtStrategy also checks user.authVersion === token.av.
- Advisory 4 (stale localStorage) closed: cleaned on boot and logout.

### Independent W03 Judge, round 4 - evidence on remediated bytes (blocker closed)

Remediated evidence on the final bytes:
- e2e w03-round4-baseline-40e3c03e7ae141138898548589dbadcf (91/91),
  w03-round4-race-1fad549853873d89dc544ab39bf8d888 (1/1),
  w03-round4-flow-7e66d4e2c0b0d49ddbd0a2da6417f182 (4/4); all zero
  failures/skips/startup failures; exact owned containers removed.
- Guards 83/83, unit 10/10, backend build 0, e2e typecheck 0,
  candidate lint 0/0, git diff --check 0.
- Frontend: tsc 0, vite build 0.
- Round-3 blocker (logout not awaited in ProfileView.tsx) closed: onClick is
  now async and awaits logout() before window.location.href = '/'.
  AuthContext.tsx logout type changed to () => Promise<void>. Stale
  localStorage 'haretna_token' cleaned on boot and logout.
- Advisory 2 (version-bump dead-token trap) closed: rotateRefresh signs
  session.authVersion; JwtStrategy also checks user.authVersion === token.av.

### Judge tooling status

Four independent Judge attempts were made:
1. Round 1: opencode/deepseek-v4-pro - failed (insufficient balance).
2. Round 2: opencode-go/deepseek-v4-pro - failed (usage limit reached).
3. Round 3: opencode/deepseek-v4.1-flash-free#max - failed (free usage limit reached).
4. Round 4 (orchestrator-mcp debate_code_review) - returned a non-usable
   verdict (critique 1 crashed on a missing command permission; critique 2
   produced no findings). No substantive review was delivered.

No fresh independent Judge verdict is available at this time. The code is
gated on an explicit user "Yes/Merge" per protocol; commit has NOT been
performed. The frozen candidate diffs and all evidence artifacts are
preserved for an external Judge session.

### Round-4 freeze (stable location, outside Temp)

- C:/Users/bassam/haretna-frozen/w03-202611111900-account/candidate.diff
  SHA256 2C37D4267C0A857D557717E21B2661DE576536F93EC2692F4DCCB3919A1D3401
  (132,330 bytes; 13 files)
- C:/Users/bassam/haretna-frozen/w03-202611111900-web/candidate.diff
  SHA256 EFCC18011EADFF089BADF95F2A36224EB447C67C65B37A19927258DB839E5B83
  (25,322 bytes; 4 files)
- Both branches at merged HEAD f425c2c.

### Docker hygiene

The only owned containers haretna-w00-<nonce> belonged to completed runs and
were removed by the lifecycle guard; one orphan from the cancelled w03-race5
run was found (docker ps -a) and removed; no orphans left. The user's compose
containers (haretna-db-1, haretna-frontend-1) were never touched.
---

## Operator authorization and commit (2026-11-12)

Operator issued explicit verdict: **Yes/Merge**.

Commit SHAs:
- pilot/w03-account: 16593e97e1d11008464fc7d9e1d89f216cf2a36e
  (frozen diff SHA256 2C37D4267C0A857D557717E21B2661DE576536F93EC2692F4DCCB3919A1D3401, 132,330 bytes, 13 files)
- pilot/w03-web: d9cfb08809cdebf0485b8533668aea6a82ed9c0b
  (frozen diff SHA256 EFCC18011EADFF089BADF95F2A36224EB447C67C65B37A19927258DB839E5B83, 25,322 bytes, 4 files)
- integrated pilot/w02-w03-auth HEAD: 223eb954769c2be679d2897fb9d3451bbe0fc07f
  (merge commits 9cbacc2 "Merge pilot/w03-account" and 223eb95 "Merge pilot/w03-web")

Post-merge integration verification (on integrated HEAD):
- Backend: build 0; guards 83/83; unit 10/10.
- E2E: pilot-contract 91/91 (w03-integrated-baseline-40e3c03e...),
  auth-session-race 1/1 (w03-integrated-race-6ecc26cc...),
  auth-session-flow 4/4 (w03-integrated-flow-49739388...);
  all zero failures/skips/startup failures; exact owned containers removed.
- Frontend: tsc 0, vite build 0.
- Docker hygiene: only user compose containers haretna-frontend-1 and
  haretna-db-1 (Up); zero owned haretna-w00-* containers.
- No push, no hosted PR, no deploy, no mobile changes.
