---
status: accepted
---

# `role`, `accountStatus` and `admission` are the only authority for who a user is

The `users` table carries two generations of identity fields: legacy `userType` / `status` (free strings) and pilot `role` / `accountStatus` / `admission` (enums). Before W14 some services read the legacy pair and others the pilot trio, so "promote" changed only `userType` and "block" never set `accountStatus = BLOCKED`. From W14 every authorization and admin command reads and writes only `role`, `accountStatus` and `admission`; the legacy columns stay in the database, unread and unwritten, until the post-pilot "contract" migration drops them (PILOT_IMPLEMENTATION_PLAN.md defers all column drops to a separate reviewed cleanup).

## Consequences

- Anyone seeing `userType`/`status` in the schema must not "fix" code to use them again.
- The legacy no-session login transport is removed at the same time, because it authorized on the legacy pair only.
