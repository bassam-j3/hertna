-- Exchange terms free text is optional: "conditions" may be the empty string.
-- Only the conditions clause changes (at most 4000 characters after trimming);
-- every other clause is copied byte-for-byte from 20261102120000_w02_expansion.
-- Relaxing the check keeps every existing row valid. Plain ALTER TABLE on a
-- table the migration role owns; earlier migrations remain immutable.
BEGIN;
ALTER TABLE "exchange_terms" DROP CONSTRAINT "w02_valid_assistance_terms";
ALTER TABLE "exchange_terms" ADD CONSTRAINT "w02_valid_assistance_terms" CHECK (
  "version" > 0 AND length(btrim("conditions")) <= 4000 AND
  (("assistanceKind" = 'LOAN' AND "returnRequired" AND "dueAt" IS NOT NULL AND ("plannedStartAt" IS NULL OR "dueAt" > "plannedStartAt")) OR
  ("assistanceKind" IN ('DONATION','SERVICE') AND NOT "returnRequired" AND "dueAt" IS NULL))
);
COMMIT;
