# Backend W00/W01 candidate handoff

**Status:** backend containment candidate for independent lead review, not an
approved merge or pilot-ready release. Browser and TestSprite verification remain
unexecuted. No staging, commit, push, deployment, or final Judge invocation was
performed by this worker.

## Candidate and authority

- Worktree: `C:\Users\bassam\AppData\Local\Temp\opencode\haretna-w00-w01-backend`.
- Branch: `pilot/w00-w01-backend`.
- HEAD and pinned application baseline: `6d769e5ae6edc5e779b4ffd4038ff45f18552d41`.
- Original `D:\حارتنا---haretna` was read-only. Approved dirty pilot documents were
  preserved, not copied into or modified by this candidate.
- Writes are confined to `backend/`. No frontend/mobile inspection or changes,
  schema/applied-migration changes, lockfile changes, CI/root edits, user-database
  mutation, or deployment work belong to this backend handoff.
- The worker stopped on an upstream circuit-breaker error before creating the
  proposed `backend/test/.artifacts/w01-handoff/` snapshot bundle. That path is
  absent and is not review evidence. The integration owner creates a separate
  exact backend/CI snapshot outside this worktree, including all new files, and
  records its inventory and SHA-256 in the original repository execution record.
- The lead's actual snapshot inventory and patch hash identify the review candidate,
  including the later bounded review fixes; old file counts are not its identity.

## Implemented containment

- **W00:** fresh Docker PostgreSQL ownership guards, explicit test-only Prisma
  configuration, synthetic fixtures, actual HTTP/auth tests, recursive forbidden
  key/value checks, client request barrier/clock/storage helpers, safe reporter,
  child/pool/container/runtime cleanup, and the documented browser invocation seam.
- **Authentication:** signing and Passport strategy independently require a
  nonblank `JWT_SECRET` through `ConfigService`; refusal is `JWT_SECRET_REQUIRED`.
  Application JWT claims are `{sub}` plus JWT timestamps, not private profile
  fields. Every guarded request fetches current active status and one of
  `user`, `committee`, `super_admin`; blocked/deleted/invalid accounts and legacy
  `admin` fail closed. Retained tokens do not preserve stale role authority.
- **Administration:** committee/global legacy commands are denied until canonical
  assignments exist. Super Admin commands check actor and target and cannot
  self-sanction or mutate privileged/unknown targets. The sole legacy promotion
  destination is `committee`, for a regular target with legacy active/blocked
  status; caller-selected roles and Super Admin elevation are not accepted.
- **Projections:** shared explicit selects/constructors cover owner/browse/
  participant/moderator responses, ratings, avatars, posts, linked notifications,
  alerts, and tickets. Own phone is limited to explicit owner response paths;
  credentials, emails, and personal coordinates are excluded from these views.
  Profile phone PATCH rejects explicit values, including null/empty values.
- **Exchanges:** participant responses contain own role, counterpart alias, and
  empty `allowedActions`, never counterpart IDs/name/avatar/contact/profile links.
  All generic status PATCH commands are denied, regardless of caller or state.
  Anonymous/orphan linked exchange/rating graphs are quarantined from reads.
- **Requests/initiatives:** identifying historical anonymous posts are excluded;
  anonymous creation and arbitrary-origin/private-coordinate probing are denied.
  Initiative browse is authenticated and returns `[]`. Publication/join/approval/
  rejection stay denied, including unsafe Super Admin shortcuts. Historical rows
  are not deleted or rewritten; safe admin initiative rows are marked quarantined.
- **Errors/storage logging:** responses use allowlisted stable codes rather than
  exception content, sensitive validation values, ID paths, or request data.
  Changed storage error logs contain fixed codes, not provider errors or uploads.

## Executed verification

### Final bounded shutdown correction

Standards v3 confirmed the two original cleanup Majors fixed but found POSIX
SIGTERM-only shutdown could wait indefinitely. Delegated fix session
`ses_e73ffda94ffeB3o1GSchBi4wts`, actual `agentrouter/gpt-6-astra`, changed only
`test/run-owned.cjs` and `test/owned-db/runner.test.cjs`: bounded TERM/KILL escalation,
actual closure deadlines, safe failure and listener/timer disposal. Its targeted
POSIX regressions failed before the correction. No closure is fabricated if a
process cannot be stopped; exact DB cleanup still proceeds and the run fails.

The lead independently ran `npm.cmd run test:owned-guards`: **53 passed**; and
`npm.cmd run test:e2e -- --label w01-final-candidate --runInBand`: **93 passed**,
zero failures/skips/startup failures, exact owned container removed. The worker
also ran `npm.cmd run test:pilot:smoke -- --label w01-posix-fix-smoke`: exit 0,
children closed, container/runtime removed. Final exact-candidate review and
Judge approval remain external integration gates, not claims made by this handoff.

### Review-fix verification on resume

Independent v2 reviews found two cleanup defects, a helper-controlled title
disclosure bypass, and missing counterpart-ID/Super Admin coverage. Saved delegated
fixes address these with observed cleanup failures, request-derived exchange titles,
scoped identifier checks, and nonvacuous privileged-path tests. Fix sessions ended
on upstream DNS/circuit errors without a final model-identifying handoff; do not
count those failed routes as completed reviewer/Judge participation.

The integration owner subsequently executed from `backend/`:

| Command | Result |
| --- | --- |
| `npm.cmd run test:owned-guards` | 44 passed, 0 failed/skipped |
| `npm.cmd run test:e2e -- --label w01-resume-green --runInBand` | 93 passed, 0 failed/skipped/startup failures; owned container removed |
| `npm.cmd run build` | Exit 0 |
| `node node_modules/typescript/bin/tsc --noEmit -p test/tsconfig.json` | Exit 0 |
| `npm.cmd run test:pilot:smoke -- --label w01-resume-smoke` | Exit 1, W00_CLIENT_GENERATION_FAILED during overlapping checkout runs; cleanup succeeded |
| `npm.cmd run test:pilot:smoke -- --label w01-resume-fail-api --fail-at api-start` | Expected exit 1, W00_API_STARTUP_FAILED; cleanup succeeded |
| `npm.cmd run test:pilot:smoke -- --label w01-resume-fail-db --fail-at db-start` | Expected exit 1, W00_INJECTED_STARTUP_FAILURE; cleanup succeeded |
| `npm.cmd run test:pilot:smoke -- --label w01-resume-smoke-serial` | Serial rerun: actual API/fixtures started, exit 0; cleanup succeeded |

Database suites share generated Prisma files in one checkout and must run serially.
These results require independent review of the revised candidate before any merge.

### Historical pre-review verification

All commands below run from `backend/`. Existing safe lifecycle/test records
remain under `backend/test/.artifacts/`; no missing bundle is counted as evidence.

| Command | Executed result |
| --- | --- |
| `npm run test:e2e -- --label w00-red-final --runInBand` | Before W01: 22 passed, 62 failed, 0 skipped, 0 startup failures; exit 1 |
| `npm run test:e2e -- --label w01-green-final --runInBand` | 84 passed, 0 failed/skipped/startup failures; exit 0 |
| `npm.cmd run test:e2e -- --label w01-lead-green --runInBand` | Integration-owner rerun: 84 passed, 0 failed/skipped/startup failures; exit 0 |
| `npm run test:owned-guards` | 26 passed, 0 failed/skipped; exit 0 |
| `npm run test:pilot:smoke -- --label w00-smoke-final` | Real API and synthetic fixtures started; exit 0 |
| `npm run test:pilot:smoke -- --label w00-fail-db-start-final --fail-at db-start` | Intentional exit 1, `W00_INJECTED_STARTUP_FAILURE`; cleanup passed |
| `npm run test:pilot:smoke -- --label w00-fail-api-start-final --fail-at api-start` | Intentional exit 1, `W00_API_STARTUP_FAILED`; cleanup passed |
| `npm run build` | Exit 0 |
| `node node_modules/typescript/bin/tsc --noEmit -p test/tsconfig.json` | Exit 0 |
| `npm test -- --runInBand` | 10 passed in 1 suite; exit 0 |
| `node node_modules/eslint/bin/eslint.js "{src,apps,libs,test}/**/*.ts" --format json` | Exit 1: candidate 0 errors/0 warnings; untouched files 73 errors/12 warnings |
| Owned-file Prettier API check, including a second format pass | All 40 TypeScript/declaration files formatted and idempotent; no mixed candidate line endings |
| `git -c core.autocrlf=false diff --check` | Exit 0; no repository Git configuration changed |

The red baseline used pinned application code plus the W00 harness; these are not
84 pre-existing stock tests at the pinned commit. Tests use real Passport/current
account resolution and legitimate HTTP login, not authentication overrides. The
existing upload unit suite is a separate storage/validation test, not an auth gate.

### Cleanup and preserved failures

Final security, smoke, and both intentional-failure lifecycle records show
`childrenClosed:true` and `containerRemoved:true`; their nonce-marked runtime
directories are absent. The fresh containers were removed by exact proven full
ID, not by prefix/name or global prune. Final Docker inventory preserves unrelated
containers `e8066e5a4ac5` and `f6286a804f4f` and contains no container from these
owned runs. Per-run `lifecycle.json` records contain full IDs and cleanup checks;
the lead independently rechecks current Docker/runtime inventory.

Earlier API-start failure evidence is preserved honestly:
`w00-fail-api-start-0cc9e6b6f4acca3055c50ac718211b76/lifecycle.json` recorded
`W00_CHILD_CLEANUP_FAILED`, `childrenClosed:false`, and `containerRemoved:true`.
The IPC acknowledgement race was repaired by observing child `close` and making
stop sends race-safe. The corrected run
`w00-fail-api-start-fixed-407c8306643e2bc905ad3845961d3d6f/lifecycle.json` and final
probe both acknowledge closed children and removed containers. A refused
identity-mismatched cleanup is a failure, never permission to delete unrelated
resources. See [README.md](README.md) for cleanup boundaries.

### Deferred real-HTTP observations

`npm run test:pilot:diagnose -- --label w00-deferred-red` separately reproduced:
self-help (201), duplicate live applications (201/201), and two concurrent
accepted winners (200/200, client barrier with two real HTTP requests). The report
is `w00-deferred-red-6ee061b6a80665e351ac8ca2d8fdb5fd/diagnostics.json`.
These are recorded defects, **not security passes**. Generic transition denial
contains the unsafe command; it does not implement atomic single-winner selection.

## Implementation/review provenance

- Actual direct backend implementer: **AgentRouter / GPT-6.1 Sol**, provider ID
  `agentrouter`, model ID `gpt-6.1-sol`.
- Auth delegation was attempted through `opencode-debate-mcp.delegate_code_task`
  with `kimi-k2.7-code` and failed with
  `CLI Execution Error (opencode-go/kimi-k2.7-code)`. Auth files were untouched by
  that failed attempt before direct fallback implementation. It is not evidence
  of a successful participating implementer or reviewer.
- No independent backend reviewer or final Judge has approved this candidate.
  Planning identities recorded in the original locked spec are separate from
  implementation/review participation.
- The lead owns independent Standards/Spec/Judge review of the **exact** bundled
  candidate and any approved integration/commit. This worker neither invokes that
  Judge nor grants Yes/Merge. Any candidate change requires renewed relevant
  verification and review; do not reuse a verdict for different file hashes.

## Pending gates and limitations

- **Browser:** not run. The separate web worker owns frontend harness/source
  failures and W01 UX. This is neither a backend implementation gate nor a claim
  that tickets 03/06 or web acceptance are complete. The exact invocation and
  environment/credential boundaries are in [README.md](README.md).
- **TestSprite:** no backend test was created or run. CLI 0.11.0 is installed;
  actual PowerShell `testsprite auth status` exited 0. An earlier Node `.cmd`
  launch exited 2 and was a launch problem, not failed authentication. Backend
  TestSprite execution needs an authorized externally reachable target; the only
  authorized backend here is runner-owned loopback. CLI `--local` tunnelling is
  frontend-only. No public target, tunnel, project mutation, or deployment was
  authorized. Treat this candidate as **unverified by TestSprite**.
- **Future stages:** real sessions/refresh/cookies/CSRF, admission/recovery,
  canonical neighborhoods/assignments, directional consent, bilateral/full
  lifecycle, self-help/duplicate/single-winner fixes, verified reputation, private
  media/retention/restore, and full browser/release acceptance remain deferred.
  Tokens still use legacy seven-day bearer transport. Registration remains open
  legacy behavior, rejects privileged selection, and explicitly starts unverified
  with zero trust/help defaults and no fabricated coordinates. Historical metric
  values and rating eligibility/arithmetic/atomicity are not verified or repaired.
- **Repository lint:** candidate findings are clean, but the untouched existing
  73 errors/12 warnings keep the repository-wide command red. No unrelated lint
  files were reformatted or repaired.

No pilot-readiness, hosted PR, successful deployment, or approval claim follows
from the backend containment results.
