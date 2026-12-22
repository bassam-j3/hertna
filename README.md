# حارتنا — Haretna

**حارتنا** منصة تكافل بين الجيران: ينشر الجار طلب مساعدة (إعارة، تبرع، أو خدمة)، ويتقدّم جار آخر للمساعدة، وتُدار المبادلة خطوة بخطوة مع حماية الخصوصية، والنزاعات، والاستئناف تحت إشراف لجنة الحي. المشروع مشروع تخرّج يُشغَّل كتجربة مضبوطة (pilot) في أحياء مُفعّلة فقط، والانضمام فيه بدعوة لا بتسجيل مفتوح.

**Haretna** ("our neighborhood") is a neighborhood mutual-aid platform and graduation project. A resident publishes a **Request** for help; a neighbor applies as a **Helper**; the two run an **Exchange** with versioned terms, two-sided handover and fulfillment confirmations, privacy-preserving aliases, and supervised disputes and appeals. Terminology is defined in [CONTEXT.md](CONTEXT.md).

> **Release status:** this is the W14 **QA / defense release**. Real resident admission stays **CLOSED**. See [docs/QA_HANDOFF.md](docs/QA_HANDOFF.md) before filing bugs.

---

## Architecture

| Part | Stack | Folder |
| --- | --- | --- |
| API | NestJS 11, Prisma 7, PostgreSQL | [`backend/`](backend/) |
| Web client (residents + committee/admin) | React 19, Vite, Tailwind, TypeScript | [`frontend/`](frontend/) |
| Mobile client (residents only) | Flutter 3.47.5, Riverpod, GoRouter, Dio | [`haretna_mobile/`](haretna_mobile/) |

Key properties:

- **Request-only.** Every post is a `REQUEST`. Loan/donation/service is agreed later in the Exchange terms.
- **Controlled admission.** Invitation plus a supervised phone check; no open sign-up.
- **Sessions.** The web client uses `HttpOnly; Secure; SameSite=Strict` cookies with a CSRF double-submit token. The mobile client uses bearer tokens kept in secure storage. Refresh tokens rotate, and reusing one revokes the whole session family.
- **Privacy.** Browse shows coarse neighborhood-centroid distance bands, never user GPS. Counterparts see aliases until the owner explicitly grants identity, phone or meeting-point disclosure, one scope at a time.
- **Authority.** `role` / `accountStatus` / `admission` are the only identity fields that grant access ([ADR-0001](docs/adr/0001-role-admission-single-source-of-truth.md)).

### W14 deployment design (QA / defense)

- **One Render web service** serves the built web app (`frontend/dist`) and `/api/*` from a single HTTPS origin ([ADR-0002](docs/adr/0002-single-origin-render-service.md)). It is a single free-tier instance, kept awake by an external monitor that pings `GET /api/health`.
- **Neon PostgreSQL.** At runtime the API uses the pooled `DATABASE_URL`. `DIRECT_DATABASE_URL` is used only by `prisma migrate deploy`.
- **Cloudflare R2, used only for object storage.** There are two private buckets, and every read goes through the API. Storage fails closed in production ([ADR-0003](docs/adr/0003-private-r2-through-api-fail-closed.md)).
- **In-process scheduler.** Outbox delivery runs every 30 s, loan reminders hourly and retention daily. Each job runs once on boot, then on its timer.

Operations, the environment variables and the release gates are in [docs/PILOT_RUNBOOK.md](docs/PILOT_RUNBOOK.md).

## Repository layout

```text
backend/            NestJS API, Prisma schema + migrations, owned test harness (test/)
frontend/           React web client (src/views, src/components, src/services)
haretna_mobile/     Flutter app (lib/core, lib/features/*)
docs/               Pilot spec, decisions, runbook, ADRs, verification evidence
docs/adr/           Architecture decision records
docs/verification/  Per-workstream execution evidence (W00-W13)
docs/archive/       Pre-pilot documents kept for history only
scripts/release/    Static release-configuration guard (runs in CI)
scripts/archive/    Retired one-off maintenance/migration scripts
.github/workflows/  Required Pilot CI
```

## Running locally

Prerequisites: Node 24, npm, Docker (for PostgreSQL and the owned test harness), and Flutter 3.47.5 for mobile.

### Backend (API on `http://localhost:3000/api`)

```bash
# 1. A throwaway local PostgreSQL
docker run -d --name haretna-dev-db -e POSTGRES_USER=haretna -e POSTGRES_PASSWORD=<local-only> \
  -e POSTGRES_DB=haretna -p 127.0.0.1:5432:5432 postgres:15-alpine

# 2. Configure: copy backend/.env.example to backend/.env, then for local development set
#    NODE_ENV=development, COOKIE_SECURE=false, a local DATABASE_URL and a freshly generated JWT_SECRET.
cd backend
npm ci
npx prisma migrate deploy
npm run start:dev
```

To create the first account, use the controlled Super Admin bootstrap (`npm run pilot:bootstrap-super-admin`, see [runbook §2.1](docs/PILOT_RUNBOOK.md#21-controlled-super-admin-bootstrap)), then invite users from the web admin dashboard. Never commit a filled `.env`.

### Web (`http://localhost:5173`)

```bash
cd frontend
npm ci
HARETNA_API_URL=http://localhost:3000 npm run dev   # Vite proxies same-origin /api to the API
```

### Mobile

```bash
cd haretna_mobile
flutter pub get
flutter run --dart-define=API_URL=http://10.0.2.2:3000/api   # Android emulator
# physical device on the LAN: --dart-define=API_URL=http://<your-lan-ip>:3000/api
```

Release builds against the hosted service use an `https://` `API_URL`.

## Testing

| Suite | Command (working directory) |
| --- | --- |
| Backend build / test typecheck | `npm run build` and `npx tsc --noEmit -p test/tsconfig.json` (`backend`) |
| Database guards | `npm run test:owned-guards` (`backend`) |
| Unit | `npm test -- --testPathIgnorePatterns "test/e2e" --runInBand` (`backend`) |
| Full PostgreSQL E2E (incl. W13 OWASP red-team) | `node test/run-owned.cjs e2e` (`backend`; starts and removes its own Docker PostgreSQL) |
| Real-backend browser harness | `node test/run-owned.cjs browser --web-worktree <repo-root>` (`backend`) |
| Web typecheck / build | `npm run lint` and `npm run build` (`frontend`) |
| Mobile | `flutter analyze` and `flutter test` (`haretna_mobile`) |
| Release configuration guard | `node scripts/release/verify-release-config.mjs` (repo root) |

The required CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs all of these. The owned harness is described in [backend/test/README.md](backend/test/README.md).

## Documentation

| Document | Purpose |
| --- | --- |
| [docs/PILOT_SPEC.md](docs/PILOT_SPEC.md) | Normative pilot behaviour (A1-A40) |
| [docs/PILOT_DECISIONS.md](docs/PILOT_DECISIONS.md) | Decision provenance |
| [docs/adr/](docs/adr/) | Architecture decisions: [0001](docs/adr/0001-role-admission-single-source-of-truth.md), [0002](docs/adr/0002-single-origin-render-service.md), [0003](docs/adr/0003-private-r2-through-api-fail-closed.md) |
| [docs/PILOT_RUNBOOK.md](docs/PILOT_RUNBOOK.md) | Deployment and operations |
| [docs/QA_HANDOFF.md](docs/QA_HANDOFF.md) | What QA tests, intentional limitations, how to report bugs |
| [docs/DEFENSE_SCRIPT.md](docs/DEFENSE_SCRIPT.md) | Timed defense walkthrough and committee Q&A |
| [docs/THESIS_CODE_GUIDE.md](docs/THESIS_CODE_GUIDE.md) | Arabic code map for the thesis |
| [REVIEW_CHECKLIST.md](REVIEW_CHECKLIST.md) | Release checklist |
| [docs/verification/](docs/verification/) | Execution evidence per workstream, incl. [security audit](docs/verification/SECURITY_AUDIT_REPORT.md) |
