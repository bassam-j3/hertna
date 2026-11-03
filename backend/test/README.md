# Owned backend security harness

This harness verifies the backend W00/W01 containment candidate. It is not a
pilot-readiness, session, admission, consent, or full-lifecycle test suite.

## Setup and commands

Run commands from `backend/`. Use the lockfile-compatible Node/npm installation
and a local Docker daemon capable of running `postgres:15-alpine` Linux containers.
The Docker context must use a local named pipe or Unix socket, not a remote daemon.

Run database-backed commands serially within each backend checkout: they generate
the Prisma client into the same local dependency directory. Separate databases do
not isolate those generated files. Use separate installed worktrees for concurrent
database suites.

```powershell
npm ci --ignore-scripts
npm run test:owned-guards
npm run test:e2e -- --label w01-security --runInBand
npm run test:pilot:smoke -- --label w00-smoke
```

Skipping install lifecycle scripts prevents ordinary Prisma configuration or
dotenv discovery during installation. The owned runner installs Prisma engine
binaries, applies the existing migrations, and generates the client only after
proving its fresh database ownership. Do not run ordinary Prisma migration,
reset, seed, or database-creation commands to prepare these tests.

No `.env`, existing PostgreSQL service, caller-provided `DATABASE_URL`, or signing
secret is needed. The runner discards inherited database, signing, storage, and
application configuration and supplies fresh per-run credentials to backend
children only. `AppModule` ignores ordinary dotenv files in `NODE_ENV=test`.

Intentional startup-failure probes exit **1**, even when cleanup succeeds:

```powershell
npm run test:pilot:smoke -- --label fail-db --fail-at db-start
npm run test:pilot:smoke -- --label fail-api --fail-at api-start
```

The separately labelled diagnostic mode was used against the vulnerable baseline:

```powershell
npm run test:pilot:diagnose -- --label w00-deferred
```

Its self-help, duplicate-application, and concurrent-winner observations are **not
security passes**. Final status denial and redacted projections do not prove the
deferred W06 invariants; this baseline diagnostic is not a W06 regression gate.

Other checks:

```powershell
npm run build
node node_modules/typescript/bin/tsc --noEmit -p test/tsconfig.json
npm test -- --runInBand
node node_modules/eslint/bin/eslint.js "{src,apps,libs,test}/**/*.ts" --format json
```

The last command is non-fixing. Avoid `npm run lint` and blanket `npm run format`
when verifying this candidate: those scripts modify unrelated files.

## Database and process boundaries

- Every database run creates a new random-name container, database, user, and
  password. PostgreSQL data uses tmpfs, not a persistent or anonymous volume.
- Ownership checks require the full container ID, exact name/image, labels and
  nonce, safe mounts, local Docker endpoint, and the exact dynamically published
  `127.0.0.1` target. Existing host port 5432 is never used.
- Checks precede runtime application imports, migration/client commands, pool
  creation, and fixture mutation. `test/prisma.config.ts` is the explicit test
  config and has no dotenv, seed, reset, or shadow-database fallback.
- Fixtures are synthetic. Reset deletes only their captured actor IDs in the
  same proven database; it is not a truncation or demo seed.
- HTTP tests use real `AppModule`, Prisma/PostgreSQL, Passport, `JwtAuthGuard`,
  validation, controllers, and current-account resolution. Only storage adapters
  are replaced in the HTTP suite. Clock/barrier helpers stay at test boundaries.
- Finally handlers close applications, Prisma and externally owned real pg
  pools, stop registered children, and remove only the exact re-proven container.
  The nonce-marked upload runtime directory is also removed.
- An identity/port mismatch **refuses deletion** and reports failure. Hard kills,
  daemon outages, and identity mismatches are not promises of successful cleanup;
  never compensate with global prune, broad deletion, or removal by name prefix.

## Browser worker contract — not yet executed

From this backend worktree:

```powershell
npm run test:pilot:browser -- --web-worktree "C:\Users\bassam\AppData\Local\Temp\opencode\haretna-w00-w01-web"
```

The web worktree must already provide `frontend/package.json` with `test:e2e` and
its installed dependencies. The backend does not install or edit frontend files.
The runner starts a real backend on a random loopback port, then invokes frontend
`npm run test:e2e` in that worktree. Additional frontend arguments go after a
second `--`; `--label` selects a safe evidence-directory label.

| Child environment | Contract |
| --- | --- |
| `HARETNA_API_URL`, `VITE_API_URL`, `VITE_API_BASE_URL` | Same runner-owned loopback API URL, including `/api` |
| `HARETNA_WEB_URL` | Exact permitted loopback frontend origin |
| `HARETNA_WEB_PORT` | Reserved-for-the-run frontend port; the web suite must start its server there |
| `HARETNA_FIXTURES_JSON` | Volatile fixture JSON: version 1, `synthetic:true`, `canonicalAssignments:false`, actor credentials and synthetic resource IDs |
| `HARETNA_ARTIFACT_DIR` | Destination for safely redacted browser evidence |

The frontend receives **no database URL/proof or JWT signing secret**. Use fixture
credentials for real HTTP login; never replace backend guards or invent privileged
frontend authentication. Legacy neighborhood strings are not canonical assignment
proof. The real admin block route is provided in the fixture metadata.

Keep frontend test/server/browser processes in the suite's owned foreground
lifecycle and close them on exit. Never print or persist fixture JSON, passwords,
phones, password hashes, bearer tokens, private values, or raw auth responses in
traces, screenshots, reports, or attachments. Backend child output is suppressed;
the frontend worker owns safe browser artifact collection and test assertions.

Browser/smoke mode uses the real local storage implementation inside the owned
upload sandbox, not the HTTP suite's storage adapter. This is not evidence of
production upload durability, retrieval, or restore behavior.

## Evidence

`test/.artifacts/` is ignored by Git. Each run retains safe test names/counts and
allowlisted failure codes plus a lifecycle record; runtime database credentials,
signing secret, fixture payloads, and raw child output are not retained.

See [W00_W01_HANDOFF.md](W00_W01_HANDOFF.md) for executed results, exact candidate
inventory/diff, cleanup evidence, implementation provenance, and pending gates.

## W02 schema verification

Run serially from `backend/`:

```powershell
node test/run-owned.cjs w02-check --label w02-schema
node test/run-owned.cjs w02-verify --preflight --label w02-sql-trial
node test/run-owned.cjs w02-verify --label w02-full
npm run test:owned-guards
npm run test:e2e -- --label w02-http --runInBand
```

`w02-check` validates and generates the client in a proven disposable context.
`--preflight` is explicitly rollback-only; it cannot satisfy deployment gates.
Full `w02-verify` actually deploys the migrations, verifies checksums, reruns deploy
idempotently, checks Prisma drift, then tests dirty synthetic legacy upgrade and
whole-graph read-only inventory/dry-run repeatability. It restores a real in-memory
custom-format `pg_dump` into a separately owned PostgreSQL container, verifies all
original-column fingerprints, reapplies forward migrations and repeats SQL and
quarantine contracts. The backup is never written to an artifact; only its digest
and byte count are retained. Every owned container has separate cleanup evidence.

The synthetic legacy fixture deliberately drops three historical FKs only inside
its original-only disposable database so real orphan anomalies can be preserved
and tested. No application seed, live mapping, or unguarded URL is used. Historical
migration files are never modified. `w02-results.json` records actual exits and
checks; any missing check or cleanup failure makes the run fail.

Generation is `w02-generate --name w02_<suffix> --label <label>` (the runner generates
one UTC migration identifier). It uses locked Prisma 7 forward diff from the
deployed owned database to the schema, with an exclusive output file and no
shadow/live URL. Generated SQL still requires schema-owner review, SQL-only
constraints, actual deployment/testing, and independent exact-diff approval.
Do not rerun generation to overwrite an existing applied migration.

After an applied W02 migration needs a correction, add a later forward migration.
Both preflight and full verification discover the complete ordered W02 chain;
actual deployment checks every migration's recorded checksum against its file.
An independent review of an earlier frozen candidate does not approve correction
bytes: rerun affected checks, freeze the new diff, and obtain a fresh Judge verdict.
