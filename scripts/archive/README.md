# Archived scripts (retired)

One-off Node scripts from the pre-pilot phase, kept for history only. **Do not run them.**
They patch source files by string replacement, and they target file paths that
no longer exist (e.g. `frontend/src/components/HomeFeed.tsx`). Running them
against the current tree would corrupt code.

| Folder | What it was |
| --- | --- |
| `maintenance/` | Source-rewriting helpers (`document_*.js` added Arabic code comments for the thesis; `extract_*.js` / `fix_*.js` refactored early web components). |
| `migrations/` | Despite the name, these are not database migrations: they are source-rewriting scripts that added categories and the profile ticket form to early web components. |

Nothing in CI, `scripts/release/`, or the deployment descriptors references them.
Schema changes now go only through reviewed Prisma migrations in
`backend/prisma/migrations/`.
