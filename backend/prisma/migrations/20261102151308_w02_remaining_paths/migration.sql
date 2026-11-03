-- Forward correction: independent actual return and cancellation-only authority.
-- Neither earlier applied W02 migration is rewritten.
BEGIN;

ALTER TABLE public.case_submissions ADD COLUMN "returnObligationId" TEXT;
CREATE UNIQUE INDEX "case_submissions_returnObligationId_key" ON public.case_submissions("returnObligationId");
ALTER TABLE public.case_submissions ADD CONSTRAINT "case_submissions_returnObligationId_fkey"
  FOREIGN KEY ("returnObligationId") REFERENCES public.exchange_obligations(id) ON DELETE RESTRICT ON UPDATE CASCADE;

-- A typed proof binds one actual supervised statement to one immutable obligation.
-- It is not a HANDOVER/FULFILLMENT confirmation and grants no completion credit.
CREATE FUNCTION public.w02_independent_return_valid(o public.exchange_obligations, p public.case_submissions) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $w02$
  SELECT EXISTS (
    SELECT 1 FROM public.swap_items s
    JOIN public.dispute_cases c ON c."swapId" = s.id AND c.id = p."caseId"
    JOIN public.case_assignments a ON a.id = p."assignmentId" AND a."caseId" = c.id
    WHERE s.id = o."swapId" AND s."recordContract" = 'PILOT'
      AND p."returnObligationId" = o.id AND p."authorId" = o."obligorId"
      AND p.source = 'SUPERVISED' AND p.purpose = 'RETURN_HANDLING' AND p."purgedAt" IS NULL
      AND p."recordedById" NOT IN (s."borrowerId", s."lenderId")
      AND public.w02_staff_jurisdiction(p."recordedById", c."neighborhoodId")
      AND a."userId" = p."recordedById" AND a.purpose = 'SUPERVISED_STATEMENT'
      AND a."revokedAt" IS NULL AND a."grantedAt" <= p."recordedAt"
      AND EXISTS (SELECT 1 FROM public.case_assignments r WHERE r."caseId" = c.id
        AND r."userId" = p."recordedById" AND r.purpose = 'RETURN_HANDLING'
        AND r."revokedAt" IS NULL AND r."grantedAt" <= p."recordedAt")
      AND length(btrim(p."verificationReference")) > 0
      AND p."submittedAt" >= o."openedAt" AND p."recordedAt" >= c."openedAt"
      AND p."recordedAt" BETWEEN p."submittedAt" AND transaction_timestamp()
      AND NOT EXISTS (SELECT 1 FROM public.exchange_confirmations f WHERE f."swapId" = s.id
        AND f."termsVersion" = o."termsVersion" AND f.phase = 'HANDOVER' AND f."statedAt" > p."submittedAt")
  );
$w02$;

CREATE FUNCTION public.w02_return_submission_contract() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $w02$
DECLARE o public.exchange_obligations;
BEGIN
  IF NEW."returnObligationId" IS NULL THEN RETURN NEW; END IF;
  -- Parent request, exchange, case: the same order used by obligation writes.
  PERFORM 1 FROM public.posts WHERE id = (SELECT s."postId" FROM public.swap_items s
    JOIN public.exchange_obligations linked ON linked."swapId" = s.id WHERE linked.id = NEW."returnObligationId") FOR UPDATE;
  PERFORM 1 FROM public.swap_items WHERE id = (SELECT "swapId" FROM public.exchange_obligations WHERE id = NEW."returnObligationId") FOR UPDATE;
  PERFORM 1 FROM public.dispute_cases WHERE id = NEW."caseId" FOR UPDATE;
  SELECT * INTO o FROM public.exchange_obligations WHERE id = NEW."returnObligationId";
  IF o.id IS NULL OR NOT public.w02_independent_return_valid(o, NEW) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_INDEPENDENT_RETURN_PROOF_REQUIRED';
  END IF;
  RETURN NEW;
END $w02$;
CREATE TRIGGER w02_return_submission_contract BEFORE INSERT ON public.case_submissions
  FOR EACH ROW EXECUTE FUNCTION public.w02_return_submission_contract();
-- Existing UPDATE provenance checks include the new binding, so it cannot be
-- attached later or rebound. Normal permitted content retention remains possible.

ALTER TABLE public.exchange_obligations DROP CONSTRAINT w02_return_proof_contract;
ALTER TABLE public.exchange_obligations ADD CONSTRAINT w02_return_proof_contract CHECK (
  "termsVersion" > 0 AND "obligorId" <> "recipientId" AND
  ((status = 'OPEN' AND "returnedAt" IS NULL AND "returnConfirmationId" IS NULL AND "verifiedById" IS NULL AND "verificationReference" IS NULL) OR
   (status = 'SATISFIED' AND "returnedAt" IS NOT NULL AND "verifiedById" IS NOT NULL AND length(btrim("verificationReference")) > 0)) IS TRUE
);

CREATE OR REPLACE FUNCTION public.w02_return_contract() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $w02$
DECLARE s public.swap_items; terms public.exchange_terms; actual public.exchange_confirmations; proof public.case_submissions;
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
      AND "swapId" = NEW."swapId" AND phase = 'FULFILLMENT' AND "participantId" = NEW."obligorId" AND "termsVersion" = NEW."termsVersion";
    IF actual.id IS NULL THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETURN_ACTUAL_CONFIRMATION_REQUIRED'; END IF;
    IF NOT public.w02_staff_jurisdiction(NEW."verifiedById", s."neighborhoodId") OR NEW."verifiedById" IN (s."borrowerId", s."lenderId") THEN
      IF NOT (
        s.status = 'ACTIVE' AND NOT s."caseHeld" AND s."currentAcceptedTermsId" = terms.id
        AND NOT EXISTS (SELECT 1 FROM public.dispute_cases WHERE "swapId" = s.id AND held)
        AND NEW."verifiedById" IN (s."borrowerId", s."lenderId")
        AND (SELECT count(*) FROM public.users u JOIN public.neighborhoods n ON n.id = u."neighborhoodId"
          WHERE u.id IN (s."borrowerId", s."lenderId") AND u."recordContract" = 'PILOT' AND NOT u."legacyFrozen"
            AND u."accountStatus" = 'ACTIVE' AND u.admission = 'ADMITTED' AND u."archivedAt" IS NULL AND n."pilotEnabled") = 2
        AND (SELECT count(*) FROM public.exchange_confirmations f WHERE f."swapId" = s.id AND f.phase = 'FULFILLMENT'
          AND f."termsVersion" = NEW."termsVersion" AND f.source = 'SELF' AND f."recordedById" = f."participantId"
          AND f."participantId" IN (s."borrowerId", s."lenderId")
          AND NEW."returnedAt" BETWEEN NEW."openedAt" AND f."statedAt"
          AND NEW."returnedAt" >= (SELECT max("statedAt") FROM public.exchange_confirmations WHERE "swapId" = s.id AND phase = 'HANDOVER')) = 2
        AND EXISTS (SELECT 1 FROM public.exchange_confirmations f WHERE f."swapId" = s.id AND f.phase = 'FULFILLMENT'
          AND f."termsVersion" = NEW."termsVersion" AND f."participantId" = NEW."verifiedById"
          AND f.source = 'SELF' AND f."statementReference" = NEW."verificationReference")
      ) IS TRUE THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETURN_EXPLICIT_VERIFIER'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $w02$;

-- Keep the original member/event branches untouched. The initiative-row branch
-- recognizes a cancellation-only write before revalidating publication actors.
CREATE FUNCTION public.w02_initiative_record_contract() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $w02$
DECLARE registrations int; material_changed boolean;
BEGIN
  IF NEW."legacyFrozen" THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW."recordContract" = 'PILOT' AND NEW.status::text = 'CANCELLED' AND OLD.status::text IN ('UPCOMING','ACTIVE') THEN
    IF NEW.version IS DISTINCT FROM OLD.version + 1 THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CANCELLATION_NEXT_VERSION_REQUIRED';
    END IF;
    IF (to_jsonb(NEW) - ARRAY['status','version','cancelledAt','cancelledById','cancellationReason','updatedAt']) IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status','version','cancelledAt','cancelledById','cancellationReason','updatedAt']) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CANCELLATION_ONLY_UPDATE_REQUIRED';
    END IF;
    IF NOT public.w02_staff_jurisdiction(NEW."cancelledById", OLD."neighborhoodId") THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_INITIATIVE_AUTHORIZED_CANCELLER';
    END IF;
    IF NEW."cancelledAt" < coalesce(OLD."startedAt", OLD."createdAt") OR NEW."cancelledAt" > transaction_timestamp() THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CANCELLATION_ACTUAL_TIME_REQUIRED';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW."organizerId" IS DISTINCT FROM OLD."organizerId" OR NEW."neighborhoodId" IS DISTINCT FROM OLD."neighborhoodId" OR
      (OLD."materialLockedAt" IS NOT NULL AND NEW."materialLockedAt" IS DISTINCT FROM OLD."materialLockedAt") THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_INITIATIVE_OWNER_JURISDICTION_LOCK';
    END IF;
    material_changed := (to_jsonb(NEW) - ARRAY['id','organizerId','neighborhoodId','recordContract','legacyFrozen','version','materialRevision','moderationStatus','reviewerId','reviewedRevision','reviewedAt','reviewPurpose','reviewReference','capacity','maxParticipants','materialLockedAt','venuePublicationGrantedById','venuePublicationConsentedAt','venueConsentRevokedAt','status','startedAt','completedAt','cancelledAt','cancelledById','cancellationReason','archivedAt','createdAt','updatedAt']) IS DISTINCT FROM
      (to_jsonb(OLD) - ARRAY['id','organizerId','neighborhoodId','recordContract','legacyFrozen','version','materialRevision','moderationStatus','reviewerId','reviewedRevision','reviewedAt','reviewPurpose','reviewReference','capacity','maxParticipants','materialLockedAt','venuePublicationGrantedById','venuePublicationConsentedAt','venueConsentRevokedAt','status','startedAt','completedAt','cancelledAt','cancelledById','cancellationReason','archivedAt','createdAt','updatedAt']);
    IF OLD."materialLockedAt" IS NOT NULL AND material_changed THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_JOINED_MATERIAL_REQUIRES_NEW_INITIATIVE'; END IF;
    IF OLD.status::text IN ('COMPLETED','CANCELLED') AND (to_jsonb(NEW) - ARRAY['archivedAt','updatedAt']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['archivedAt','updatedAt']) THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_TERMINAL_INITIATIVE_IMMUTABLE'; END IF;
    IF NEW."recordContract" = 'PILOT' AND material_changed AND (NEW."materialRevision" IS DISTINCT FROM OLD."materialRevision" + 1 OR NEW."moderationStatus" <> 'PENDING' OR NEW."reviewerId" IS NOT NULL OR NEW."reviewedRevision" IS NOT NULL) THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_MATERIAL_REVISION_REAPPROVAL'; END IF;
  END IF;
  IF NEW."recordContract" = 'PILOT' THEN
    IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW."timeZone") OR NOT public.w02_staff_jurisdiction(NEW."organizerId",NEW."neighborhoodId") THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_ZONED_CURATOR_SCHEDULE'; END IF;
    IF NEW."moderationStatus" IN ('APPROVED','REJECTED') AND (NEW."reviewerId" IS NULL OR NEW."reviewerId" = NEW."organizerId" OR NOT public.w02_staff_jurisdiction(NEW."reviewerId",NEW."neighborhoodId")) THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_INDEPENDENT_ASSIGNED_INITIATIVE_REVIEWER'; END IF;
    SELECT count(*) INTO registrations FROM public.initiative_participants WHERE "initiativeId" = NEW.id AND "leftAt" IS NULL;
    IF NEW.capacity < registrations THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CAPACITY_CURRENT_REGISTRATION_FLOOR'; END IF;
    IF TG_OP = 'INSERT' AND NEW.status::text <> 'UPCOMING' THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_INITIATIVE_INITIAL_PHASE'; END IF;
    IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND NOT (
      (OLD.status::text = 'UPCOMING' AND NEW.status::text IN ('ACTIVE','CANCELLED')) OR (OLD.status::text = 'ACTIVE' AND NEW.status::text IN ('COMPLETED','CANCELLED'))
    ) THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_INITIATIVE_ORDERED_PHASES'; END IF;
    IF NEW.status::text IN ('ACTIVE','COMPLETED') AND NEW."moderationStatus" <> 'APPROVED' THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_APPROVAL_IS_NOT_COMPLETION'; END IF;
    IF NEW.status::text = 'CANCELLED' AND NEW."cancelledById" IS DISTINCT FROM NEW."organizerId" AND NOT EXISTS (
      SELECT 1 FROM public.users WHERE id = NEW."cancelledById" AND "recordContract" = 'PILOT' AND NOT "legacyFrozen" AND role = 'super_admin' AND "accountStatus" = 'ACTIVE'
    ) THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_INITIATIVE_AUTHORIZED_CANCELLER'; END IF;
  END IF;
  RETURN NEW;
END $w02$;
DROP TRIGGER w02_initiative_contract ON public.community_initiatives;
CREATE TRIGGER w02_initiative_contract BEFORE INSERT OR UPDATE ON public.community_initiatives
  FOR EACH ROW EXECUTE FUNCTION public.w02_initiative_record_contract();

COMMIT;
