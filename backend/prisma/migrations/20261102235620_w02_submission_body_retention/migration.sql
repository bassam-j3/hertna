-- Fix-forward: eligible expired submission content may be minimized without the
-- historical recorder's assignment remaining current, and a satisfied typed
-- return proof may clear its protected body after the ordinary retention gates.
-- Earlier applied W02 migrations remain byte-for-byte immutable.
BEGIN;

-- A content-minimization UPDATE is the one exception to current-assignment
-- currency. The recording act was validated at INSERT; retention eligibility
-- (final closure + 30 days, no active holds) still gates the content clear.
CREATE OR REPLACE FUNCTION public.w02_case_contract() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $w02$
DECLARE s public.swap_items; c public.dispute_cases; a public.case_assignments; d public.dispute_decisions; review public.appeal_reviews; notice public.decision_notices; delivered public.notification_deliveries; r jsonb := to_jsonb(NEW); maximum_deadline timestamptz; notices int;
BEGIN
  IF TG_TABLE_NAME = 'dispute_cases' THEN
    SELECT * INTO s FROM public.swap_items WHERE id = NEW."swapId";
    IF s.id IS NULL OR s."recordContract" <> 'PILOT' OR s."neighborhoodId" IS DISTINCT FROM NEW."neighborhoodId" THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CASE_JURISDICTION_SNAPSHOT';
    END IF;
    IF NEW."openedById" NOT IN (s."borrowerId",s."lenderId") THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CASE_ACTUAL_CLAIMANT'; END IF;
    IF TG_OP = 'INSERT' AND (NEW.phase <> 'OPEN' OR NOT NEW.held OR NEW.version <> 1) THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CASE_INITIAL_HELD_PHASE'; END IF;
    IF TG_OP = 'UPDATE' AND (NEW."swapId" IS DISTINCT FROM OLD."swapId" OR NEW."neighborhoodId" IS DISTINCT FROM OLD."neighborhoodId" OR NEW."openedById" IS DISTINCT FROM OLD."openedById" OR NEW.purpose IS DISTINCT FROM OLD.purpose OR NEW."openedAt" IS DISTINCT FROM OLD."openedAt") THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CASE_ORIGIN_IMMUTABLE';
    END IF;
    IF TG_OP = 'UPDATE' AND (OLD.phase = 'CLOSED' OR NEW.version IS DISTINCT FROM OLD.version + 1) THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CASE_FINALITY_VERSION_IMMUTABLE'; END IF;
    IF NEW.phase <> 'CLOSED' AND (NOT NEW.held OR NEW."finalOutcome" IS NOT NULL) THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_PROVISIONAL_CASE_REMAINS_HELD'; END IF;
    IF NEW.phase = 'CLOSED' THEN
      SELECT * INTO d FROM public.dispute_decisions WHERE "caseId" = NEW.id ORDER BY version DESC LIMIT 1;
      SELECT count(*), max("deadlineAt") INTO notices, maximum_deadline FROM public.decision_notices WHERE "decisionId" = d.id;
      SELECT * INTO review FROM public.appeal_reviews WHERE "decisionId" = d.id;
      IF d.id IS NULL OR notices <> 2 OR NEW."finalClosedAt" < maximum_deadline OR NEW."finalClosedAt" > transaction_timestamp() OR
        (EXISTS (SELECT 1 FROM public.appeal_submissions WHERE "decisionId" = d.id) AND review.id IS NULL) OR
        (review.id IS NOT NULL AND NEW."finalClosedAt" < review."finalizedAt") OR
        NEW."finalOutcome" IS DISTINCT FROM coalesce(review.outcome,d.outcome) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CASE_FINAL_VERIFIED_NOTICES_REVIEW';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME IN ('decision_notices','appeal_submissions','appeal_reviews') THEN
    SELECT * INTO d FROM public.dispute_decisions WHERE id = r->>'decisionId';
    SELECT * INTO c FROM public.dispute_cases WHERE id = d."caseId";
  ELSE
    SELECT * INTO c FROM public.dispute_cases WHERE id = r->>'caseId';
  END IF;
  SELECT * INTO s FROM public.swap_items WHERE id = c."swapId";
  IF c.id IS NULL OR s.id IS NULL THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CASE_LINK_REQUIRED'; END IF;
  IF TG_TABLE_NAME = 'case_assignments' THEN
    IF NEW."userId" IN (s."borrowerId",s."lenderId") OR (NEW.purpose = 'APPEAL_REVIEW' AND EXISTS (SELECT 1 FROM public.dispute_decisions WHERE "caseId" = c.id AND "decidedById" = NEW."userId")) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CASE_ASSIGNMENT_CONFLICT';
    END IF;
    IF TG_OP = 'INSERT' AND (NOT public.w02_staff_jurisdiction(NEW."userId",c."neighborhoodId") OR
      NOT public.w02_staff_jurisdiction(NEW."grantedById",c."neighborhoodId") OR NOT public.w02_staff_jurisdiction(NEW."conflictCheckedById",c."neighborhoodId") OR
      NEW."conflictCheckedById" IN (NEW."userId",s."borrowerId",s."lenderId") OR NEW."grantedById" IN (s."borrowerId",s."lenderId")) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CASE_EXPLICIT_JURISDICTION_ASSIGNMENT';
    END IF;
    IF NEW.purpose = 'APPEAL_REVIEW' AND NOT EXISTS (SELECT 1 FROM public.users WHERE id = NEW."userId" AND role = 'super_admin' AND "recordContract" = 'PILOT') THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_INDEPENDENT_SUPER_ADMIN_REVIEWER';
    END IF;
    IF TG_OP = 'UPDATE' AND ((to_jsonb(NEW) - ARRAY['revokedAt','revokedById','revocationReason']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['revokedAt','revokedById','revocationReason']) OR (OLD."revokedAt" IS NOT NULL AND NEW."revokedAt" IS DISTINCT FROM OLD."revokedAt")) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_ASSIGNMENT_PROVENANCE_IMMUTABLE';
    END IF;
    RETURN NEW;
  END IF;
  IF r->>'assignmentId' IS NOT NULL THEN
    SELECT * INTO a FROM public.case_assignments WHERE id = r->>'assignmentId';
    IF a.id IS NULL OR a."caseId" <> c.id THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CURRENT_PURPOSE_ASSIGNMENT_REQUIRED'; END IF;
    -- Content minimization of an eligible expired submission must not require the
    -- historical recorder's assignment to remain current. Every other write still
    -- requires a live, unrevoked purpose assignment. Nested guards keep
    -- submission-only columns out of evaluation for every other table.
    IF a."revokedAt" IS NOT NULL THEN
      IF TG_TABLE_NAME <> 'case_submissions' OR TG_OP <> 'UPDATE' THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CURRENT_PURPOSE_ASSIGNMENT_REQUIRED';
      END IF;
      IF a."userId" <> NEW."recordedById" OR a.purpose <> 'SUPERVISED_STATEMENT'
        OR (to_jsonb(NEW) - ARRAY['protectedBody','encryptionKeyRef','purgeAfter','purgedAt']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['protectedBody','encryptionKeyRef','purgeAfter','purgedAt'])
        OR OLD."protectedBody" IS NULL OR NEW."protectedBody" IS NOT NULL
        OR OLD."encryptionKeyRef" IS NULL OR NEW."encryptionKeyRef" IS NOT NULL
        OR OLD."purgedAt" IS NOT NULL OR NEW."purgedAt" IS NULL OR NEW."purgedAt" > transaction_timestamp()
        OR c.phase <> 'CLOSED' OR c.held OR c."finalClosedAt" IS NULL
        OR NEW."purgedAt" < c."finalClosedAt" + interval '30 days'
        OR EXISTS (SELECT 1 FROM public.retention_holds h WHERE h."releasedAt" IS NULL AND h."expiresAt" > transaction_timestamp() AND (h."caseId" = c.id OR h."swapId" = c."swapId")) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CURRENT_PURPOSE_ASSIGNMENT_REQUIRED';
      END IF;
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'case_submissions' THEN
    IF TG_OP = 'UPDATE' THEN
      IF (to_jsonb(NEW) - ARRAY['protectedBody','encryptionKeyRef','purgeAfter','purgedAt']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['protectedBody','encryptionKeyRef','purgeAfter','purgedAt']) OR
        (NEW."protectedBody" IS DISTINCT FROM OLD."protectedBody" AND NEW."protectedBody" IS NOT NULL) OR
        (NEW."encryptionKeyRef" IS DISTINCT FROM OLD."encryptionKeyRef" AND NEW."encryptionKeyRef" IS NOT NULL) OR
        (OLD."purgedAt" IS NOT NULL AND NEW."purgedAt" IS DISTINCT FROM OLD."purgedAt") THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_SUBMISSION_PROVENANCE_IMMUTABLE';
      END IF;
      IF OLD."protectedBody" IS NOT NULL AND NEW."protectedBody" IS NULL AND (NEW."purgedAt" IS NULL OR NEW."purgedAt" > transaction_timestamp() OR
        c.phase <> 'CLOSED' OR c."finalClosedAt" IS NULL OR NEW."purgedAt" < c."finalClosedAt" + interval '30 days' OR
        EXISTS (SELECT 1 FROM public.retention_holds WHERE "releasedAt" IS NULL AND "expiresAt" > transaction_timestamp() AND ("caseId" = c.id OR "swapId" = c."swapId"))) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_SUBMISSION_PURGE_HELD_OR_EARLY';
      END IF;
    END IF;
    IF NEW.source = 'SUPERVISED' AND (a.id IS NULL OR a."userId" <> NEW."recordedById" OR a.purpose <> 'SUPERVISED_STATEMENT') THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_SUBMISSION_SUPERVISED_RECORDER'; END IF;
    IF NEW."authorId" NOT IN (s."borrowerId",s."lenderId") AND (a.id IS NULL OR a."userId" <> NEW."authorId" OR a.purpose <> NEW.purpose) THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_SUBMISSION_CASE_PARTICIPANT_OR_ASSIGNMENT'; END IF;
  ELSIF TG_TABLE_NAME = 'dispute_decisions' THEN
    IF a.id IS NULL OR a."userId" <> NEW."decidedById" OR a.purpose <> 'ADJUDICATION' THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_DECISION_ASSIGNED_ADJUDICATOR'; END IF;
  ELSIF TG_TABLE_NAME = 'decision_notices' THEN
    IF NEW."partyId" NOT IN (s."borrowerId",s."lenderId") THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_NOTICE_ACTUAL_PARTY'; END IF;
    IF NEW.transport = 'APP' THEN
      SELECT * INTO delivered FROM public.notification_deliveries WHERE id = NEW."deliveryId";
      IF delivered.id IS NULL OR delivered."recipientId" <> NEW."partyId" OR delivered.status <> 'DELIVERED' OR delivered."deliveredAt" IS DISTINCT FROM NEW."notifiedAt" THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_NOTICE_VERIFIED_RECIPIENT_DELIVERY'; END IF;
    ELSIF a.id IS NULL OR a."userId" <> NEW."recordedById" OR a.purpose <> 'SUPERVISED_STATEMENT' THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_NOTICE_SUPERVISED_PROOF'; END IF;
  ELSIF TG_TABLE_NAME = 'appeal_submissions' THEN
    SELECT * INTO notice FROM public.decision_notices WHERE id = NEW."noticeId";
    IF notice.id IS NULL OR notice."decisionId" <> d.id OR notice."partyId" <> NEW."partyId" OR NEW."submittedAt" NOT BETWEEN notice."notifiedAt" AND notice."deadlineAt" THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_APPEAL_OWN_NOTICE_WINDOW'; END IF;
    IF NEW.source = 'SUPERVISED' AND (a.id IS NULL OR a."userId" <> NEW."recordedById" OR a.purpose <> 'SUPERVISED_STATEMENT') THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_APPEAL_ACTUAL_SUPERVISED_STATEMENT'; END IF;
  ELSIF TG_TABLE_NAME = 'appeal_reviews' THEN
    SELECT count(*), max("deadlineAt") INTO notices, maximum_deadline FROM public.decision_notices WHERE "decisionId" = d.id;
    IF notices <> 2 OR NEW."windowClosedAt" < maximum_deadline OR a.id IS NULL OR a."userId" <> NEW."reviewerId" OR a.purpose <> 'APPEAL_REVIEW' OR
      NEW."reviewerId" IN (s."borrowerId",s."lenderId",d."decidedById") OR EXISTS (SELECT 1 FROM public.dispute_decisions WHERE "caseId" = c.id AND "decidedById" = NEW."reviewerId") THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CLOSED_WINDOW_UNINVOLVED_REVIEW';
    END IF;
  END IF;
  RETURN NEW;
END $w02$;

-- A typed return proof's protected body may be cleared only after its obligation
-- is satisfied and the ordinary retention gates (final closure + 30 days, no
-- active holds) hold. Satisfaction history is immutable, so the admitted proof
-- can no longer be consumed afterward. OPEN obligations keep their proof intact.
CREATE OR REPLACE FUNCTION public.w02_submission_retention_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $w02$
DECLARE o public.exchange_obligations; c public.dispute_cases;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_APPEND_ONLY_HISTORY';
  END IF;
  IF OLD."returnObligationId" IS NOT NULL AND NEW."purgedAt" IS DISTINCT FROM OLD."purgedAt" THEN
    SELECT * INTO o FROM public.exchange_obligations WHERE id = OLD."returnObligationId";
    SELECT * INTO c FROM public.dispute_cases WHERE id = OLD."caseId";
    IF NOT (NEW."purgedAt" IS NOT NULL AND OLD."purgedAt" IS NULL
        AND o.id IS NOT NULL AND o.status = 'SATISFIED'
        AND c.id IS NOT NULL AND c.phase = 'CLOSED' AND NOT c.held AND c."finalClosedAt" IS NOT NULL
        AND NEW."purgedAt" <= transaction_timestamp()
        AND NEW."purgedAt" >= c."finalClosedAt" + interval '30 days'
        AND NOT EXISTS (SELECT 1 FROM public.retention_holds h WHERE h."releasedAt" IS NULL
          AND h."expiresAt" > transaction_timestamp() AND (h."caseId" = c.id OR h."swapId" = c."swapId"))) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_RETURN_PROOF_PRESERVED';
    END IF;
  END IF;
  RETURN NEW;
END $w02$;

COMMIT;
