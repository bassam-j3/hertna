-- Fix-forward: admitted independent return proof survives later authority changes.
-- The four applied W02 migrations remain byte-for-byte immutable.
BEGIN;

-- Satisfaction reads an already admitted, unique, immutable submission. Its case
-- assignments must have been valid when the actual statement was recorded, not
-- still active when the obligation is later updated. Current recorder authority
-- belongs to INSERT below; revocation cannot undo an earlier verified return.
CREATE OR REPLACE FUNCTION public.w02_independent_return_valid(o public.exchange_obligations, p public.case_submissions) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $w02$
  SELECT EXISTS (
    SELECT 1 FROM public.swap_items s
    JOIN public.dispute_cases c ON c."swapId" = s.id AND c.id = p."caseId"
    JOIN public.case_assignments a ON a.id = p."assignmentId" AND a."caseId" = c.id
    WHERE s.id = o."swapId" AND s."recordContract" = 'PILOT'
      AND p."returnObligationId" = o.id AND p."authorId" = o."obligorId"
      AND p.source = 'SUPERVISED' AND p.purpose = 'RETURN_HANDLING' AND p."purgedAt" IS NULL
      AND p."recordedById" NOT IN (s."borrowerId", s."lenderId")
      AND a."userId" = p."recordedById" AND a.purpose = 'SUPERVISED_STATEMENT'
      AND a."grantedAt" <= p."recordedAt"
      AND (a."revokedAt" IS NULL OR a."revokedAt" > p."recordedAt")
      AND EXISTS (SELECT 1 FROM public.case_assignments r WHERE r."caseId" = c.id
        AND r."userId" = p."recordedById" AND r.purpose = 'RETURN_HANDLING'
        AND r."grantedAt" <= p."recordedAt"
        AND (r."revokedAt" IS NULL OR r."revokedAt" > p."recordedAt"))
      AND length(btrim(p."verificationReference")) > 0
      AND p."submittedAt" >= o."openedAt" AND p."recordedAt" >= c."openedAt"
      AND p."recordedAt" BETWEEN p."submittedAt" AND transaction_timestamp()
      AND NOT EXISTS (SELECT 1 FROM public.exchange_confirmations f WHERE f."swapId" = s.id
        AND f."termsVersion" = o."termsVersion" AND f.phase = 'HANDOVER' AND f."statedAt" > p."submittedAt")
  );
$w02$;

-- New proof still requires a currently authorized recorder and both live purpose
-- assignments, as well as their historical validity at recordedAt. Backdating a
-- statement cannot reuse authority already revoked before this INSERT. Existing
-- participant/source/binding/uniqueness and UPDATE/DELETE guards stay unchanged.
CREATE OR REPLACE FUNCTION public.w02_return_submission_contract() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $w02$
DECLARE o public.exchange_obligations; c public.dispute_cases;
BEGIN
  IF NEW."returnObligationId" IS NULL THEN RETURN NEW; END IF;
  -- Preserve the shared parent request -> exchange -> case lock order.
  PERFORM 1 FROM public.posts WHERE id = (SELECT s."postId" FROM public.swap_items s
    JOIN public.exchange_obligations linked ON linked."swapId" = s.id WHERE linked.id = NEW."returnObligationId") FOR UPDATE;
  PERFORM 1 FROM public.swap_items WHERE id = (SELECT "swapId" FROM public.exchange_obligations WHERE id = NEW."returnObligationId") FOR UPDATE;
  SELECT * INTO c FROM public.dispute_cases WHERE id = NEW."caseId" FOR UPDATE;
  SELECT * INTO o FROM public.exchange_obligations WHERE id = NEW."returnObligationId";
  IF o.id IS NULL OR c.id IS NULL
    OR NOT public.w02_staff_jurisdiction(NEW."recordedById", c."neighborhoodId")
    OR NOT EXISTS (SELECT 1 FROM public.case_assignments a WHERE a.id = NEW."assignmentId"
      AND a."caseId" = c.id AND a."userId" = NEW."recordedById"
      AND a.purpose = 'SUPERVISED_STATEMENT' AND a."revokedAt" IS NULL)
    OR NOT EXISTS (SELECT 1 FROM public.case_assignments r WHERE r."caseId" = c.id
      AND r."userId" = NEW."recordedById" AND r.purpose = 'RETURN_HANDLING' AND r."revokedAt" IS NULL)
    OR NOT public.w02_independent_return_valid(o, NEW) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_INDEPENDENT_RETURN_PROOF_REQUIRED';
  END IF;
  RETURN NEW;
END $w02$;

-- No lifecycle confirmations, completion, consent, or legacy facts are created.
COMMIT;
