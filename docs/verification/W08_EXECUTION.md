# W08 Web Initiatives — Execution & Verification Evidence

Worktree: `C:\Users\bassam\haretna-w08-initiatives`
Branch: `pilot/w08-initiatives`
Status: implementation and full verification complete; stopped before commit/merge.
Supersedes the earlier frozen candidate `C:\Users\bassam\haretna-frozen\w08-20261121-060013\candidate.diff`, which contained a rejected production filter.

## Scope / guardrails

- Phase A (`W00`–`W07`) was not repeated; its PASS record is `D:\حارتنا---haretna\docs\verification\W00_W07_AUDIT.md`.
- W08 was not rewritten. The existing `backend/src/initiatives/*`, `backend/test/helpers/w08-fixtures.ts`, and `backend/test/initiative-lifecycle.e2e-spec.ts` implementation was preserved.
- `backend/prisma/migrations/` remains exactly 9 folders; no migration was added, altered, or deleted. `backend/prisma/schema.prisma` was untouched.
- Out of scope and untouched: `haretna_mobile`, `frontend/`, `haretna-db-1`, `haretna-frontend-1`.
- No commit, merge, or push was performed.
- PowerShell 5.1 syntax only (`;`, never `&&` or `||`).

## Production regression corrected

An earlier candidate scoped `AdminService.getAllUsers()` and `getAllInitiatives()` to `RecordContract.QUARANTINED`. That hid real admitted `PILOT` users and W08 `PILOT` initiatives from Super Admin moderation lists and violated `docs/PILOT_SPEC.md` Section 2 / W10 Web Admin Dashboard expectations.

That change was fully reverted with:

```powershell
Set-Location C:\Users\bassam\haretna-w08-initiatives
git reset HEAD -- backend/src/admin/admin.service.ts
git checkout -- backend/src/admin/admin.service.ts
```

`backend/src/admin/admin.service.ts` is now identical to `HEAD` and is not part of the candidate. `GET /api/admin/users` and `GET /api/admin/initiatives` return real `PILOT` records again.

## Root cause of the 13 cross-suite E2E failures and final fix

Diagnostic artifact: `backend/test/.artifacts/w00-e2e-0ceac4f76f18bfcd96196cf4ed71ea5e/backend-results.json`.

### 11 failures — stale fixture collision

`storage-durability.e2e-spec.ts:47` called `resetPilotFixtures()`, which hit `PrismaClientKnownRequestError: Unique constraint failed on the fields: (email)` at `backend/test/helpers/pilot-fixtures.ts:230`. Stale W00 fixture actors remained in the shared owned DB because adding W08 changed Jest's duration-based suite order.

Fix in `backend/test/helpers/pilot-fixtures.ts`:
- Added `clearStalePilotFixtureActors()`, called at the start of `resetPilotFixtures()`.
- It removes stale fixture graphs by fixed synthetic phone, excluding current actor IDs, via the existing `clearPilotFixtures()` chain before `user.createMany`.
- Fixture reset is now order-independent.

### 2 failures — W00 tests assumed an empty DB

`pilot-contract.e2e-spec.ts` used exact global counts and hardcoded response index `0`:

- `approved Super Admin has a global safe user list` required `response.body.length === Object.keys(fixtures.actors).length`.
- `Super Admin successful initiative list has actual fixtures but no venue/attendee graph` required `listing.body.length === 1` and read row `[0]`.

When W08 ran earlier in the same owned DB, real `PILOT` rows appeared in these global moderation lists. There was no field/privacy leak; the assertions were incorrectly treating the shared DB as empty and assuming W00's row was first.

Fix in `backend/test/pilot-contract.e2e-spec.ts` (no security/privacy assertion weakened):
- User list: assert `rows.length >= fixtureActorCount`, locate every own fixture actor by exact ID, require distinct row indices, and keep `safeAccountIds()` allowances at each dynamically found `[index, 'id']` path.
- Initiative list: assert at least one row, locate W00's initiative by `fixtures.initiativeId`, require its organizer is `fixtures.actors.committee.id`, and keep the same `safeAccountIds()` allowances and `forbiddenKeys`/`privateValues` checks at the dynamically found `[index, 'organizer', 'id']` path.
- Other suites' `PILOT` rows are not treated as leaks; W00's own fixture identifiers and privacy containment are still enforced exactly.

Prisma `deleteMany`/`TRUNCATE` cleanup attempts were fully reverted because immutable W02 triggers `W02_PILOT_HISTORY_RESTRICTED` and `W02_APPEND_ONLY_HISTORY` forbid removing PILOT history. Temporary diagnostics in `owned-app.ts` and `safe-reporter.cjs` were also reverted.

## Final verification gate (final code state)

All commands were run from `C:\Users\bassam\haretna-w08-initiatives\backend` unless noted.

| Command | Result |
| --- | --- |
| `npm.cmd run build` | exit `0` |
| `npx tsc --noEmit -p test/tsconfig.json` | exit `0` |
| `npx eslint "src/initiatives/**/*.ts" "test/initiative-lifecycle.e2e-spec.ts" "test/helpers/w08-fixtures.ts" "test/helpers/pilot-fixtures.ts" "test/pilot-contract.e2e-spec.ts"` | `0 errors, 0 warnings`; no `/* eslint-disable */` headers |
| `git diff --check` | exit `0` |
| `npm.cmd run test:owned-guards` | `83/83` passed |
| `npm.cmd test -- --testPathIgnorePatterns "test/e2e" --runInBand` | `14/14` passed |
| `node test/run-owned.cjs e2e --testPathPatterns "initiative-lifecycle"` | `28 passed, 0 failed, 0 skipped, 0 startupFailures` |
| `node test/run-owned.cjs e2e` | `197 passed, 0 failed, 0 skipped, 0 startupFailures` |

Final targeted W08 artifact:
`C:\Users\bassam\haretna-w08-initiatives\backend\test\.artifacts\w00-e2e-9c3752a56377748f9aa95246107ee925`
Exact owned container removed: `true`.

Final full combined E2E artifact:
`C:\Users\bassam\haretna-w08-initiatives\backend\test\.artifacts\w00-e2e-3c4755848ee5c39ab1c5e84803681dbd`
Exact owned container removed: `true`.

Leftover `haretna-w00-*` containers: `0`.

## Frozen candidate

Frozen diff: `C:\Users\bassam\haretna-frozen\w08-20261121-061059\candidate.diff`
SHA256: `14E40D7CD7CFF7D0BDC052F1DCBF21485DD5C026BFF7FE2D8E21AFFBF1540D71`

Staged files (backend candidate only):
- `backend/src/initiatives/dto/create-initiative.dto.ts`
- `backend/src/initiatives/dto/update-initiative.dto.ts`
- `backend/src/initiatives/initiatives.controller.ts`
- `backend/src/initiatives/initiatives.module.ts`
- `backend/src/initiatives/initiatives.service.ts`
- `backend/test/helpers/pilot-fixtures.ts`
- `backend/test/helpers/w08-fixtures.ts`
- `backend/test/initiative-lifecycle.e2e-spec.ts`
- `backend/test/pilot-contract.e2e-spec.ts`

`backend/src/admin/admin.service.ts` is reverted and not staged.

Never staged: copied `docs/PILOT_*.md`, `docs/agents/`, `docs/verification/`, `.scratch/`, `backend/prisma/migrations/`, `opencode.json`, `backend/test/owned-db/safe-reporter.cjs`.

## Review gate

`@judge` (`fableai/claude-fable-5-2`, read-only) was invoked once only on the updated frozen diff after all 197 E2E tests passed. Verdict: **PASS** — no blocking defects; frozen diff accepted. The verdict is recorded verbatim in `.scratch/pilot-w08/issues/01-w08-initiatives.md`.

Stop point: no commit, merge, or push until explicit Operator `Yes/Merge`.

## Operator authorization
- Authorization: Yes/Merge
- W08 commit SHA: 77bd2964900a5a15027f8cd66ea3567ac28ea61e
- Integrated pilot/w02-w03-auth HEAD SHA: 77bd2964900a5a15027f8cd66ea3567ac28ea61e
- Operator authorized commit and fast-forward merge into pilot/w02-w03-auth; no push, PR, deploy, or UI work.

