# W13 Cyber Shield Security Audit Report

- Date: 2026-12-20
- Repository worktree: `C:\Users\bassam\haretna-w13-security`
- Branch: `pilot/w13-security`
- Base HEAD: `a829e208142a5f28de03c45e712b68452aa8f720`
- W13 code commit SHA: `d8cf24904df33f3ad0c646965cd5c1e60aed3c0b`
- W13 code commit title: `feat(security): implement W13 cyber shield hardening, fail-closed throttling, and OWASP API red-team suite`
- Operator authorization: **Yes/Merge** (authorized commit, report publication, fast-forward merge to `main`, worktree cleanup, and push to `origin/main`)
- Candidate scope: exact 16 W13 files (13 modified, 3 added); no `.scratch/`, `docs/verification/`, or `backend/prisma/` paths in the code candidate
- Prisma state: all nine migration folders and `backend/prisma/schema.prisma` untouched
- Frozen code-candidate diff: `C:\Users\bassam\haretna-frozen\w13-20261219T210405Z\candidate.diff`
- Frozen diff size: `241101` bytes
- Frozen diff SHA256: `28f4d303bb767c8f6edbbb0041ce98abeb128d34f2ef8a5e67fed8d6ccc23df4`
- Freeze verification: `MATCH=True` (PowerShell `Get-FileHash`, Node `sha256`, and a second live Git `--output` diff all matched; pre-commit re-hash of the staged 16-file diff also matched the same SHA256)

## Principal Security Architect & Judge Verdict

Reviewer: `fableai/claude-fable-5-2` (read-only Principal Security Architect & Judge review of W13).

> **VERDICT: Yes/Merge**
>
> I reviewed the W13 Cyber Shield candidate (16 staged files, frozen SHA256 `28f4d303bb767c8f6edbbb0041ce98abeb128d34f2ef8a5e67fed8d6ccc23df4`, `MATCH=True`), all green verification counts (`247/247` owned PostgreSQL E2E including 13 OWASP Red-Team tests, `87/87` owned guards, `14/14` unit, `5/5` Playwright, `33/33` Flutter, `117/117` release-config checks, `0` frontend audit vulnerabilities, `0` Prisma diff, `0` leftover containers), and the read-only Principal Security Architect verdict from `fableai/claude-fable-5-2` (`PASS (Yes/Merge)` — 0 BLOCKER, 0 MAJOR, 0 MINOR).

- **Final Verdict:** `PASS (Yes/Merge)`
- **BLOCKER:** none
- **MAJOR:** none
- **MINOR:** none

The review confirmed the W13 application-layer hardening is suitable for QA handoff and graduation defense, with residual production risks confined to infrastructure-layer controls and deployment configuration (documented below).

## W13 Hardening Summary

- **HTTP hardening (`backend/src/security/http-hardening.ts`):**
  - Helmet default-deny CSP: `useDefaults:false`, `default-src 'none'`, `base-uri 'none'`, `form-action 'none'`, `frame-ancestors 'none'`.
  - `hidePoweredBy`, `noSniff`, `frameguard: deny`, `Referrer-Policy: no-referrer`, COOP `same-origin`, CORP `same-site`, COEP disabled.
  - Production-only HSTS (`max-age=15552000`, `includeSubDomains`, no preload).
  - Explicit `1mb` JSON and URL-encoded body limits with `bodyParser:false`.
  - Production-only `trust proxy = 1` using Express's numeric hop count.
- **Fail-closed rate limiting (`backend/src/security/rate-limit.ts`):**
  - `SecurityThrottlerGuard` tracks `req.ip` (trust-proxy aware, never `req.ips` or client-supplied leftmost forwarding headers).
  - Production: throttling always enabled; `THROTTLE_ENABLED=false` cannot disable it.
  - Test: disabled by default unless `THROTTLE_ENABLED=true`; non-test development enabled unless explicitly `false`.
  - Defaults: `300/min` global, `10/min` sensitive auth routes, `20/min` refresh, `20/min` uploads; TTL `60000ms`; integer overrides validated.
  - Auth routes register/login/recovery/request/credentials/setup/phone-change/complete use the auth bucket; refresh uses the refresh bucket; `POST /api/uploads`, avatar upload, and dispute evidence upload use the upload bucket.
- **Nest wiring (`backend/src/app.module.ts`, `backend/src/main.ts`):**
  - `ThrottlerModule.forRoot` and global `APP_GUARD` throttler wired in `AppModule`.
  - `bodyParser:false` in bootstrap so only explicit hardened parsers run; Helmet and runtime hardening applied before routes.
- **Safe error handling (`backend/src/http-exception.filter.ts`):**
  - Non-`HttpException` 4xx `status`/`statusCode` values map to safe codes without leaking exception messages/stacks: 413 → `UPLOAD_TOO_LARGE`, 400 → `REQUEST_INVALID`, 429 → `RATE_LIMITED`.
- **Test harness (`backend/test/helpers/owned-app.ts`):**
  - E2E app factory mirrors production parser/header/body hardening.
- **Static release guard (`scripts/release/verify-release-config.mjs`):**
  - Added W13 static assertions for Helmet, body limits, trusted proxy, throttler wiring, route buckets, and production fail-closed ordering.
  - Result: **PASS (117 checks, 4 CI jobs)**.

## npm Audit Findings (final lockfiles)

| Scope | Total | Breakdown | Action / Rationale |
| --- | --- | --- | --- |
| Backend `--omit=dev` | 3 | 3 high: `prisma`, `@prisma/config`, `effect` | Remaining Prisma toolchain ReDoS (`GHSA-7589-6fvf-x4pw`, `effect <=3.22.0`, `prisma >=6.13.0-dev.1`); only offered fix is breaking downgrade `prisma@6.12.0`; not applied. |
| Backend full | 22 | 19 moderate dev-only + 3 high above | `npm audit fix --dry-run` proposes 0 changes; remaining moderates are Jest 30.5.x / `@nestjs/cli` glob/minimatch tooling requiring major changes; not applied. |
| Frontend prod | 0 | 0 | `express` constraint `^4.21.2 -> ^4.22.3` (lock `4.22.2 -> 4.22.3`); frontend prod audit clean. |
| Frontend full | 0 | 0 | Clean. |

Safe in-range backend fixes applied: added `helmet@9.0.0` and `@nestjs/throttler@6.8.0`; updated `@nestjs/platform-express 11.1.28 -> 11.2.14`, `multer 2.2.0 -> 2.5.0`, `body-parser 2.3.0 -> 2.4.0`, `qs 6.15.3 -> 6.17.2`, `cross-spawn 7.0.6 -> 7.1.2`, `proxy-addr 2.0.7 -> 2.0.8`, `fast-uri 3.1.5 -> 3.1.9`, and `prisma`/`@prisma/config 7.9.1 -> 7.10.1` (backend lock delta: 32 added / 38 removed / 127 changed).

## OWASP API Top 10 Red-Team Matrix

All tests execute against the live owned PostgreSQL-backed Nest application; no security behavior is mocked.

### API1 — Broken Object Level Authorization

- Foreign swap `GET /api/swaps/:id` → **404** `SWAP_RESOURCE_UNAVAILABLE`.
- Foreign `GET /api/swaps/:id/counterpart-disclosures` → **403** `SWAP_RESOURCE_UNAVAILABLE`.
- Foreign notification `PATCH /api/notifications/:id/read` and `DELETE /api/notifications/:id` → **403 / 403**; row remains `read=false`.
- Foreign `POST /api/posts/:id/reopen` → **404** `POST_RESOURCE_UNAVAILABLE`; post availability unchanged.
- Foreign dispute `GET /api/disputes/:id` and `POST /api/disputes/:id/submissions` → **403 / 403**.
- Foreign `POST /api/disputes/:id/evidence` (link existing stored object) → **403**.
- RESTRICTED ORIGINAL evidence direct read (`GET /api/disputes/:id/evidence/:evidenceId`) by outsider and counterpart helper → **403 / 403**.
- Raw `GET /api/media/:storedObjectId` for CASE_EVIDENCE by requester/helper/outsider → **403 / 403 / 403**.

### API2 — Broken Authentication

- Unsigned `alg:none` JWT → **401**; tampered HMAC signature → **401**; expired HS256 JWT signed with real test `JWT_SECRET` → **401**.
- Mobile bearer logout → **201**; old session token `/api/auth/me` → **401**; DB reason `W03_LOGOUT_CURRENT`.
- Role change by super-admin → **200**; old target session token → **401**; DB reason `W02_ROLE_CHANGED`; role restored to `user` (200).
- Refresh rotation → **201**; replay of consumed refresh token → **401**; session revoked with `W03_REFRESH_REUSE_DETECTED`; rotated refresh also **401**.
- Mixed Cookie + Bearer `PATCH /api/users/me` → **403** `AUTH_MIXED_TRANSPORT_REJECTED`.
- Default test baseline: 5 failed logins all **401** (no 429); runtime policy checks confirm production always true even with `THROTTLE_ENABLED=false`.

### API3 — Broken Object Property Level Authorization / Mass Assignment

- `PATCH /api/users/me` with `phone` plus privilege fields → **403** `PROFILE_PHONE_CHANGE_UNAVAILABLE`; DB fields (`name`, role/userType, accountStatus, warnings, trustPoints, isVerified, phone, passwordHash) unchanged; submitted phone absent from response.
- `PATCH /api/users/me` without `phone` but with privilege extras → **200**; only `name` changed; restricted DB fields and passwordHash unchanged; no passwordHash in response.
- `POST /api/posts` with spoofed `userId/role/availability/status/warnings/trustPoints/isVerified/recordContract` → **201**; DB owner is caller, availability is server default `null` (not `CLOSED`), `isAnonymous=false`, `recordContract !== LEGACY`; privacy helper clean on create and `GET /api/posts/:id` (**200**).

### API4 — Unrestricted Resource Consumption

- Throttler-enabled fresh app with `THROTTLE_ENABLED=true` and test env limits (auth `3/min`): bad login attempts **401, 401, 401, 429** `RATE_LIMITED`.
- `POST /api/auth/recovery/request` **201, 201, 201, 429** `RATE_LIMITED`.
- JSON body >1MB to `/api/auth/register` → **413** `UPLOAD_TOO_LARGE`; response body is small safe JSON with no payload or stack leak.

### API5 — Broken Function Level Authorization

- `GET /api/admin/users`: regular user **403** `ADMIN_FORBIDDEN`; committee **403** `ADMIN_FORBIDDEN`; super-admin **200** array, privacy helper clean.
- `PATCH /api/admin/users/:id/role` by regular/committee → **403 / 403** `ADMIN_FORBIDDEN`; target role/userType unchanged.
- Legacy `PATCH /api/swaps/:id/status` → **403** `SWAP_STATUS_CHANGE_UNAVAILABLE`.
- Cross-neighborhood `POST /api/admin/phone-challenges`: foreign committee → **403** `ADMIN_FORBIDDEN`; home committee → **201** with home `neighborhoodId`.

### API8 — Security Misconfiguration

- Headers on `GET /api/auth/csrf` (**200**): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, no `X-Powered-By`, CSP includes `default-src 'none'` / `base-uri 'none'` / `form-action 'none'` / `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-site`, `Cross-Origin-Opener-Policy: same-origin`, HSTS absent outside production.
- Web login cookies: access/refresh `HttpOnly` + `SameSite=Strict`; refresh `Path=/api/auth`; CSRF cookie readable (not HttpOnly) + `SameSite=Strict`.
- Cookie CSRF/origin attacks on `PATCH /api/users/me`: missing CSRF token **403** `AUTH_CSRF_TOKEN_MISSING`; mismatched token **403** `AUTH_CSRF_TOKEN_MISMATCH`; missing Origin **403** `AUTH_ORIGIN_REQUIRED`; spoofed Origin **403** `AUTH_ORIGIN_REQUIRED`; name unchanged in DB.
- `POST /api/uploads`: traversal filename + fake PNG magic **400**; fake MIME/magic **400**; valid PNG header with traversal `pathPrefix` **400**.

### Static Scan

Scoped scan of `backend/src`, `frontend/src`, and `haretna_mobile/lib`: no `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `child_process`, raw unsafe SQL, CORS wildcard, hardcoded secret/private-key/DB credential patterns, or literal `JWT_SECRET` assignments found. Only benign environment key lookups for `SUPABASE_SERVICE_ROLE_KEY` were observed (not secret values).

## Verification Counts

| Gate | Result |
| --- | --- |
| Release config guard | PASS (117 checks, 4 CI jobs) |
| Backend build / test tsc | exit 0 / exit 0 |
| Owned database guards | **87/87** pass |
| Backend unit | **14/14** pass |
| Full owned PostgreSQL E2E | **247/247** pass (234 baseline + 13 W13), 0 failed/skipped/startup failures; container removed |
| Web `lint` (`tsc --noEmit`) / `build` | exit 0 / built successfully |
| Real-backend browser harness | exit 0; Playwright **5 expected, 0 unexpected, 0 skipped, 0 flaky** |
| Flutter analyze / tests | No issues / **33/33** pass |
| `git diff --cached --check` | clean |
| Prisma diff | empty (`backend/prisma` untouched) |
| Owned containers | none remaining (`haretna-w00-*` absent) |

## Production Shield Sign-Off Notes

For the professor and QA team:

- **App-layer controls verified on live PostgreSQL:** Helmet security headers/CSP, explicit `1mb` body limits, fail-closed production throttling, safe 4xx mapping, BOLA/BFLA checks, CSRF/origin enforcement, and JWT session revocation were exercised against the real owned PostgreSQL backend using the owned-app/owned-DB harness. The 13 W13 red-team E2E tests are genuine attack-path tests with zero mocked security passes.
- **Throttler state in multi-replica deployments:** the default `@nestjs/throttler` storage is in-memory per process. Single-instance deployments and proxy-fronted setups behave correctly, but horizontal scaling needs a shared throttle store or platform-level WAF/rate limiting so limits are consistent across replicas. Limits are read as module-load constants, so environment changes require a restart/redeploy.
- **`trust proxy` hop count:** production sets numeric `trust proxy = 1`, and the guard keys on `req.ip`, which prevents clients from spoofing the leftmost `X-Forwarded-For` value. This correctly models a single platform edge hop (typical Render). If Cloudflare sits in front of Render, the actual chain has an additional hop: configure the exact numeric hop count for the deployed topology. Setting it too low groups all clients behind an edge bucket (availability risk); setting it too high enables client-IP spoofing. Re-verify this during Render/Cloudflare cutover.
- **`SameSite=Strict` same-origin proxy architecture:** access/refresh cookies are `HttpOnly` + `SameSite=Strict`; CSRF is readable + `SameSite=Strict`; production requires HTTPS and `COOKIE_SECURE=true`. Keep the SPA and API same-origin through the existing nginx/render proxy architecture. A cross-site API hostname would cause `Strict` cookies to be dropped; if cross-site deployment is ever required, it needs an explicit `SameSite=None; Secure` + CSRF design review rather than weakening cookies silently.
- **Helmet CSP vs Swagger/SPA:** the API's default-deny CSP applies to API responses; the SPA is served by Vite/nginx and is unaffected. Swagger UI is not currently mounted in `main.ts`. If backend-hosted Swagger docs are added later, scope a separate relaxed Helmet policy to the docs path or host docs separately rather than loosening the API CSP. CORP `same-site` and COOP `same-origin` assume the same-origin proxy model.
- **Remaining audit advisories:** backend production audit retains 3 high advisories in the Prisma toolchain (`prisma`, `@prisma/config`, `effect` ReDoS `GHSA-7589-6fvf-x4pw`) where the only offered fix is a breaking downgrade to `prisma@6.12.0`; backend full audit retains 19 moderate dev-tooling advisories (Jest/@nestjs/cli dependencies) requiring major changes. No non-breaking fix is proposed by `npm audit fix`. Frontend prod and full audits are at 0 vulnerabilities.
- **Recommended external defense-in-depth before public graduation deployment:** configure Cloudflare WAF managed/custom rulesets and rate limits in front of the API, use R2 (or the deployed object store) with least-privilege and signed/expiring access for uploads and case evidence, verify Neon/Render network egress, TLS origin policy, secret rotation, and database connection restrictions, and confirm the actual proxy hop count and `COOKIE_SECURE=true` in the deployment manifest.
- **Deferred/out-of-scope authorization guard:** `backend/prisma/` schema and all nine migrations were intentionally untouched by W13; any migration/DDL authorization remains outside this candidate and should be addressed under its own change control if deployment requires new schema controls.

## Authorization and Merge Record

- Operator decision: **Yes/Merge** — authorized publication of this report, fast-forward merge of `pilot/w13-security` into `main`, removal of the `haretna-w13-security` worktree after merge, dependency sync, and push of `main` to `origin`.
- W13 code commit SHA: `d8cf24904df33f3ad0c646965cd5c1e60aed3c0b`.
- Audit report publication commit: created on `pilot/w13-security` immediately after this file is staged (see Git log / merge report for its exact SHA).
- No W14 work has been started.
