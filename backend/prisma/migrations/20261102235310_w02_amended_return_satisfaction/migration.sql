-- Fix-forward: an actual bilateral SELF return recorded under a later accepted
-- terms version truthfully satisfies an earlier OPEN obligation of the same loan.
-- Earlier applied W02 migrations remain byte-for-byte immutable.
BEGIN;

-- The evidence version must be a genuinely accepted terms version: its bilateral
-- acknowledgments precede the actual return statement. The obligation's own
-- version/due date stay historical and immutable. New proof INSERT paths and the
-- independent supervised return path are unchanged.
CREATE OR REPLACE FUNCTION public.w02_return_contract() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $w02$
DECLARE s public.swap_items; terms public.exchange_terms; actual public.exchange_confirmations; proof public.case_submissions; accepted_floor boolean;
BEGIN
  PERFORM 1 FROM public.posts WHERE id = (SELECT "postId" FROM public.swap_items WHERE id = NEW."swapId") FOR UPDATE;
  SELECT * INTO s FROM public.swap_items WHERE id = NEW."swapId" FOR UPDATE;
  SELECT * INTO terms FROM public.exchange_terms WHERE "swapId" = NEW."swapId" AND version = NEW."termsVersion";
  IF s.id IS NULL OR terms.id IS NULL OR s."recordContract" <> 'PILOT' OR terms."assistanceKind" <> 'LOAN' OR
    NEW."obligorId" <> s."borrowerId" OR NEW."recipientId" <> s."lenderId" OR NEW."dueAt" IS DISTINCT FROM terms."dueAt" THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETURN_TERMS_BINDING';
  END IF;
  IF TG_OP = 'UPDATE' AND ((to_jsonb(NEW) - ARRAY['status','returnedAt','returnConfirmationId','verifiedById','verificationReference']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','returnedAt','returnConfirmationId','verifiedById','verificationReference']) OR OLD.status = 'SATISFIED') THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETURN_HISTORY_IMMUTABLE';
  END IF;
  IF NEW.status = 'SATISFIED' AND NEW."returnConfirmationId" IS NULL THEN
    SELECT * INTO proof FROM public.case_submissions WHERE "returnObligationId" = NEW.id;
    PERFORM 1 FROM public.dispute_cases WHERE id = proof."caseId" FOR UPDATE;
    IF proof.id IS NULL OR NOT public.w02_independent_return_valid(NEW, proof)
      OR NEW."returnedAt" IS DISTINCT FROM proof."submittedAt"
      OR NEW."verifiedById" IS DISTINCT FROM proof."recordedById"
      OR NEW."verificationReference" IS DISTINCT FROM proof."verificationReference" THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_INDEPENDENT_RETURN_PROOF_REQUIRED';
    END IF;
  ELSIF NEW.status = 'SATISFIED' THEN
    SELECT * INTO actual FROM public.exchange_confirmations WHERE id = NEW."returnConfirmationId"
      AND "swapId" = NEW."swapId" AND phase = 'FULFILLMENT' AND "participantId" = NEW."obligorId";
    IF actual.id IS NULL OR actual."termsVersion" < NEW."termsVersion" THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETURN_ACTUAL_CONFIRMATION_REQUIRED';
    END IF;
    -- The return statement must cite a version that was actually agreed by both
    -- participants before it was stated; a never-accepted future version cannot
    -- satisfy an earlier obligation.
    SELECT EXISTS (
      SELECT 1 FROM public.exchange_terms later
      WHERE later."swapId" = s.id AND later.version = actual."termsVersion" AND later."assistanceKind" = 'LOAN'
        AND (SELECT count(*) FROM public.terms_acknowledgments ack WHERE ack."swapId" = s.id
          AND ack."termsVersion" = later.version AND ack."recordedAt" <= actual."statedAt") = 2
    ) INTO accepted_floor;
    IF NOT accepted_floor THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETURN_ACCEPTED_TERMS_EVIDENCE_REQUIRED';
    END IF;
    IF NOT public.w02_staff_jurisdiction(NEW."verifiedById", s."neighborhoodId") OR NEW."verifiedById" IN (s."borrowerId", s."lenderId") THEN
      IF NOT (
        s.status = 'ACTIVE' AND NOT s."caseHeld"
        AND (SELECT version FROM public.exchange_terms WHERE id = s."currentAcceptedTermsId") >= NEW."termsVersion"
        AND NOT EXISTS (SELECT 1 FROM public.dispute_cases WHERE "swapId" = s.id AND held)
        AND NEW."verifiedById" IN (s."borrowerId", s."lenderId")
        AND (SELECT count(*) FROM public.users u JOIN public.neighborhoods n ON n.id = u."neighborhoodId"
          WHERE u.id IN (s."borrowerId", s."lenderId") AND u."recordContract" = 'PILOT' AND NOT u."legacyFrozen"
            AND u."accountStatus" = 'ACTIVE' AND u.admission = 'ADMITTED' AND u."archivedAt" IS NULL AND n."pilotEnabled") = 2
        AND (SELECT count(*) FROM public.exchange_confirmations f WHERE f."swapId" = s.id AND f.phase = 'FULFILLMENT'
          AND f."termsVersion" = actual."termsVersion" AND f.source = 'SELF' AND f."recordedById" = f."participantId"
          AND f."participantId" IN (s."borrowerId", s."lenderId")
          AND NEW."returnedAt" BETWEEN NEW."openedAt" AND f."statedAt"
          AND NEW."returnedAt" >= (SELECT max("statedAt") FROM public.exchange_confirmations WHERE "swapId" = s.id AND phase = 'HANDOVER')) = 2
        AND EXISTS (SELECT 1 FROM public.exchange_confirmations f WHERE f."swapId" = s.id AND f.phase = 'FULFILLMENT'
          AND f."termsVersion" = actual."termsVersion" AND f."participantId" = NEW."verifiedById"
          AND f.source = 'SELF' AND f."statementReference" = NEW."verificationReference")
      ) IS TRUE THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETURN_EXPLICIT_VERIFIER'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $w02$;

-- No lifecycle confirmations, completion credit, consent or legacy facts are
-- created. The completion check keeps requiring every OPEN obligation satisfied.
COMMIT;
