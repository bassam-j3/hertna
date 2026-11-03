-- W02 SPEC P1 corrections, forward-only from the actually applied expansion.
-- No historical facts, admission origins, statements or migration bytes change.
BEGIN;

-- A decision ID is already an immutable case binding. Use the typed outbox
-- aggregate/purpose/version rather than adding private content to safeMetadata.
CREATE OR REPLACE FUNCTION public.w02_verified_decision_notice(n public.decision_notices) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $w02$
  SELECT EXISTS (
    SELECT 1 FROM public.dispute_decisions d
    JOIN public.dispute_cases c ON c.id = d."caseId"
    JOIN public.swap_items s ON s.id = c."swapId"
    WHERE d.id = n."decisionId" AND n."partyId" IN (s."borrowerId", s."lenderId")
      AND n."notifiedAt" >= d."decidedAt" AND n."recordedAt" >= n."notifiedAt"
      AND n."deadlineAt" = n."notifiedAt" + interval '7 days'
      AND (
        (n.transport = 'APP' AND n."assignmentId" IS NULL AND EXISTS (
          SELECT 1 FROM public.notification_deliveries delivery
          JOIN public.outbox_events event ON event.id = delivery."eventId"
          JOIN public.notifications notification ON notification.id = delivery."notificationId"
          WHERE delivery.id = n."deliveryId" AND delivery."recipientId" = n."partyId"
            AND notification."userId" = n."partyId" AND delivery.status = 'DELIVERED'
            AND delivery."invalidatedAt" IS NULL AND delivery."deliveredAt" = n."notifiedAt"
            AND event."eventType" = 'DECISION_NOTICE' AND event."aggregateType" = 'DECISION'
            AND event."aggregateId" = d.id AND event."aggregateVersion" = d.version
            AND delivery."eventVersion" = d.version
            AND event.purpose = 'CASE_REVIEW' AND delivery.purpose = 'CASE_REVIEW'
            AND event."createdAt" >= d."decidedAt" AND event."availableAt" >= event."createdAt"
            AND delivery."createdAt" >= event."createdAt"
            AND delivery."deliveredAt" >= greatest(event."availableAt", delivery."createdAt")
        )) OR
        (n.transport = 'SUPERVISED' AND n."deliveryId" IS NULL AND EXISTS (
          SELECT 1 FROM public.case_assignments a WHERE a.id = n."assignmentId"
            AND a."caseId" = d."caseId" AND a."userId" = n."recordedById"
            AND a.purpose = 'SUPERVISED_STATEMENT' AND a."grantedAt" <= n."notifiedAt"
            AND (a."revokedAt" IS NULL OR a."revokedAt" > n."notifiedAt")
        ))
      )
  );
$w02$;

CREATE OR REPLACE FUNCTION public.w02_decision_clock_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $w02$
DECLARE decision_id text; notice public.decision_notices;
BEGIN
  IF TG_TABLE_NAME = 'decision_notices' THEN
    IF NOT public.w02_verified_decision_notice(NEW) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_NOTICE_EXACT_DECISION_PROOF';
    END IF;
  ELSIF TG_TABLE_NAME = 'appeal_submissions' THEN
    SELECT * INTO notice FROM public.decision_notices WHERE id = NEW."noticeId";
    IF notice.id IS NULL OR NOT public.w02_verified_decision_notice(notice) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_APPEAL_NOTICE_PROOF_REQUIRED';
    END IF;
  ELSE
    IF TG_TABLE_NAME = 'dispute_cases' THEN
      IF NEW.phase <> 'CLOSED' THEN RETURN NEW; END IF;
      SELECT id INTO decision_id FROM public.dispute_decisions WHERE "caseId" = NEW.id ORDER BY version DESC LIMIT 1;
    ELSE
      decision_id := NEW."decisionId";
    END IF;
    -- Existing notices are preserved, but an old invalid notice cannot authorize
    -- closure/review after this forward migration. The original window, appeal,
    -- jurisdiction and final-outcome guards continue to run independently.
    IF (SELECT count(*) FROM public.decision_notices n WHERE n."decisionId" = decision_id AND public.w02_verified_decision_notice(n)) <> 2 THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CASE_FINAL_VERIFIED_NOTICES_REVIEW';
    END IF;
  END IF;
  RETURN NEW;
END $w02$;
CREATE TRIGGER w02_decision_clock BEFORE INSERT ON "decision_notices" FOR EACH ROW EXECUTE FUNCTION public.w02_decision_clock_guard();
CREATE TRIGGER w02_decision_clock BEFORE INSERT ON "appeal_submissions" FOR EACH ROW EXECUTE FUNCTION public.w02_decision_clock_guard();
CREATE TRIGGER w02_decision_clock BEFORE INSERT ON "appeal_reviews" FOR EACH ROW EXECUTE FUNCTION public.w02_decision_clock_guard();
CREATE TRIGGER w02_decision_clock BEFORE UPDATE ON "dispute_cases" FOR EACH ROW EXECUTE FUNCTION public.w02_decision_clock_guard();

-- Extract only the obligation branch of the expansion's shared trigger. Keep
-- every original terms/history/actual-confirmation/staff defense, and allow the
-- ordinary bilateral SELF path without imposing an unrequested staff workflow.
CREATE OR REPLACE FUNCTION public.w02_return_contract() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $w02$
DECLARE s public.swap_items; terms public.exchange_terms; actual public.exchange_confirmations;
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
  IF NEW.status = 'SATISFIED' THEN
    SELECT * INTO actual FROM public.exchange_confirmations WHERE id = NEW."returnConfirmationId"
      AND "swapId" = NEW."swapId" AND phase = 'FULFILLMENT' AND "participantId" = NEW."obligorId" AND "termsVersion" = NEW."termsVersion";
    IF actual.id IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETURN_ACTUAL_CONFIRMATION_REQUIRED';
    END IF;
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
      ) IS TRUE THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETURN_EXPLICIT_VERIFIER';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $w02$;
DROP TRIGGER w02_exchange_contract ON "exchange_obligations";
CREATE TRIGGER w02_exchange_contract BEFORE INSERT OR UPDATE ON "exchange_obligations" FOR EACH ROW EXECUTE FUNCTION public.w02_return_contract();

-- Case-bound proof checks are reused at authorization, setup issue/consumption,
-- and the actual identity write. A lost phone is identity metadata, not evidence
-- of control over that unavailable number.
CREATE OR REPLACE FUNCTION public.w02_recovery_challenge_valid(c public.recovery_cases, challenge_id text, expected_purpose public."CredentialPurpose", expected_phone text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $w02$
  SELECT EXISTS (
    SELECT 1 FROM public.phone_challenges p WHERE p.id = challenge_id
      AND p.purpose = expected_purpose AND p."recoveryCaseId" = c.id AND p."invitationId" IS NULL
      AND p."subjectUserId" = c."subjectUserId" AND p."subjectAuthVersion" = c."subjectAuthVersion"
      AND p."normalizedPhone" = expected_phone AND p."neighborhoodId" = c."neighborhoodId"
      AND p.outcome = 'VERIFIED' AND p."revokedAt" IS NULL AND p."failedAttempts" < p."maxAttempts"
      AND p."verifiedAt" BETWEEN p."deliveredAt" AND p."expiresAt" AND p."verifiedAt" <= c."verifiedAt"
      AND c."authorizedAt" BETWEEN p."verifiedAt" AND p."expiresAt"
      AND (c.status <> 'CONSUMED' OR p."consumedAt" = c."consumedAt")
  );
$w02$;

CREATE OR REPLACE FUNCTION public.w02_assert_recovery_proofs(c public.recovery_cases) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $w02$
DECLARE witness public.users;
BEGIN
  IF NOT (
    c.status IN ('AUTHORIZED','CONSUMED') AND c."revokedAt" IS NULL AND c."failedAttempts" < c."maxAttempts"
    AND c."authorizedAt" BETWEEN c."createdAt" AND c."expiresAt" AND c."authorizedAt" <= transaction_timestamp()
    AND c."verifiedAt" BETWEEN c."createdAt" AND c."authorizedAt" AND length(btrim(c."verificationReference")) > 0
    AND (c.status <> 'CONSUMED' OR c."consumedAt" BETWEEN c."authorizedAt" AND c."expiresAt")
    AND c."authorizedById" <> c."subjectUserId" AND c."verifiedById" <> c."subjectUserId"
    AND EXISTS (SELECT 1 FROM public.users WHERE id = c."authorizedById" AND role = 'super_admin'
      AND "recordContract" = 'PILOT' AND NOT "legacyFrozen" AND "accountStatus" = 'ACTIVE' AND "archivedAt" IS NULL)
    AND public.w02_staff_jurisdiction(c."verifiedById", c."neighborhoodId")
    AND ((c.mode = 'PHONE_CHANGE' AND c.purpose = 'PHONE_CHANGE_NEW' AND c."newNormalizedPhone" IS NOT NULL AND c."newNormalizedPhone" <> c."normalizedPhone")
      OR (c.mode IN ('REGISTERED_PHONE','LOST_PHONE') AND c.purpose = 'RECOVERY' AND c."newNormalizedPhone" IS NULL))
  ) IS TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RECOVERY_CURRENT_AUTHORITY';
  END IF;
  IF c.mode = 'LOST_PHONE' OR (c.mode = 'PHONE_CHANGE' AND c."existingPhoneProofId" IS NULL) THEN
    SELECT * INTO witness FROM public.users WHERE id = c."attestorId";
    IF NOT (
      c."inPersonVerifierId" IS NOT NULL AND c."inPersonVerifierId" <> c."subjectUserId"
      AND public.w02_staff_jurisdiction(c."inPersonVerifierId", c."neighborhoodId")
      AND c."inPersonVerifiedAt" BETWEEN c."createdAt" AND c."verifiedAt"
      AND c."attestorId" NOT IN (c."subjectUserId", c."authorizedById", c."inPersonVerifierId", c."verifiedById")
      AND c."attestedAt" BETWEEN c."createdAt" AND c."authorizedAt" AND length(btrim(c."attestationReference")) > 0
      AND witness.id IS NOT NULL AND witness."recordContract" = 'PILOT' AND NOT witness."legacyFrozen"
      AND witness.admission = 'ADMITTED' AND witness."accountStatus" = 'ACTIVE' AND witness."archivedAt" IS NULL
      AND witness."neighborhoodId" = c."neighborhoodId" AND witness."phoneVerifiedAt" = c."attestorPhoneVerifiedAt"
      AND witness."createdAt" <= c."relationshipEstablishedAt" AND witness."admittedAt" <= c."relationshipEstablishedAt"
      AND c."attestorPhoneVerifiedAt" <= c."relationshipEstablishedAt" AND c."relationshipEstablishedAt" < c."createdAt"
    ) IS TRUE THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_LOST_PHONE_INDEPENDENT_ATTESTATION';
    END IF;
  ELSE
    IF NOT public.w02_recovery_challenge_valid(c,
      CASE WHEN c.mode = 'REGISTERED_PHONE' THEN c."registeredPhoneProofId" ELSE c."existingPhoneProofId" END,
      CASE WHEN c.mode = 'REGISTERED_PHONE' THEN 'RECOVERY'::public."CredentialPurpose" ELSE 'PHONE_CHANGE_EXISTING'::public."CredentialPurpose" END,
      c."normalizedPhone") THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_REGISTERED_PHONE_PROOF_REQUIRED';
    END IF;
  END IF;
  IF c.mode = 'PHONE_CHANGE' AND NOT public.w02_recovery_challenge_valid(c, c."newPhoneProofId", 'PHONE_CHANGE_NEW', c."newNormalizedPhone") THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_NEW_PHONE_PROOF_REQUIRED';
  END IF;
END $w02$;

ALTER TABLE "credential_setups" DROP CONSTRAINT "w02_setup_contract";
ALTER TABLE "credential_setups" ADD CONSTRAINT "w02_setup_contract" CHECK ((
  "expiresAt" <= "createdAt" + interval '15 minutes' AND "authorizedAt" <= "createdAt"
  AND ("phoneChallengeId" IS NOT NULL OR ("purpose" = 'RECOVERY' AND "recoveryCaseId" IS NOT NULL))
  AND length(btrim("verificationReference")) > 0
  AND (("consumedAt" IS NULL AND "consumedById" IS NULL) OR ("consumedAt" IS NOT NULL AND "consumedById" IS NOT NULL AND ("subjectUserId" IS NULL OR "subjectUserId" = "consumedById")))
  AND (("purpose" = 'ADMISSION' AND "invitationId" IS NOT NULL) OR ("purpose" <> 'ADMISSION' AND "subjectUserId" IS NOT NULL AND "subjectAuthVersion" > 0 AND "recoveryCaseId" IS NOT NULL))
) IS TRUE);
-- NULL challenge IDs are now legitimate for lost-phone setups; make the case
-- itself the one-time issuance/consumption boundary, including concurrent writes.
CREATE UNIQUE INDEX "w02_setup_recovery_once" ON "credential_setups" ("recoveryCaseId") WHERE "recoveryCaseId" IS NOT NULL;
CREATE UNIQUE INDEX "w02_recovery_consumed_version" ON "recovery_cases" ("subjectUserId", "subjectAuthVersion") WHERE status = 'CONSUMED';

CREATE OR REPLACE FUNCTION public.w02_credential_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $w02$
DECLARE r jsonb := to_jsonb(NEW); old_r jsonb; k text; u public.users; p public.phone_challenges; i public.invitations; recovery public.recovery_cases; lost_setup boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    old_r := to_jsonb(OLD);
    FOREACH k IN ARRAY ARRAY['id','purpose','subjectUserId','subjectAuthVersion','normalizedPhone','newNormalizedPhone','neighborhoodId','invitationId','phoneChallengeId','recoveryCaseId','mode','createdAt','expiresAt','maxAttempts'] LOOP
      IF (r->k) IS DISTINCT FROM (old_r->k) THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CREDENTIAL_BINDING_IMMUTABLE'; END IF;
    END LOOP;
    IF (old_r->>'secretHash') IS NOT NULL AND (r->'secretHash') IS DISTINCT FROM (old_r->'secretHash') THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CREDENTIAL_HASH_IMMUTABLE'; END IF;
    IF (r->>'failedAttempts')::int < (old_r->>'failedAttempts')::int OR
      ((old_r->>'consumedAt') IS NOT NULL AND (r->'consumedAt') IS DISTINCT FROM (old_r->'consumedAt')) OR
      ((old_r->>'revokedAt') IS NOT NULL AND (r->'revokedAt') IS DISTINCT FROM (old_r->'revokedAt')) OR
      ((old_r->>'verifiedAt') IS NOT NULL AND (r->'verifiedAt') IS DISTINCT FROM (old_r->'verifiedAt')) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CREDENTIAL_CONSUME_MONOTONIC';
    END IF;
    IF old_r->>'consumedAt' IS NOT NULL AND (r - ARRAY['failedAttempts','revokedAt','revocationReason']) IS DISTINCT FROM (old_r - ARRAY['failedAttempts','revokedAt','revocationReason']) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CREDENTIAL_CONSUMED_IMMUTABLE';
    END IF;
    IF TG_TABLE_NAME = 'recovery_cases' AND old_r->>'status' IN ('REVOKED','EXPIRED') AND r->>'status' NOT IN ('REVOKED','EXPIRED') THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RECOVERY_TERMINAL_STATE';
    END IF;
    IF TG_TABLE_NAME = 'recovery_cases' AND old_r->>'status' IN ('AUTHORIZED','CONSUMED','REVOKED','EXPIRED') THEN
      IF (r - ARRAY['status','consumedAt','revokedAt','revocationReason','failedAttempts']) IS DISTINCT FROM (old_r - ARRAY['status','consumedAt','revokedAt','revocationReason','failedAttempts'])
        OR r->>'status' NOT IN ('AUTHORIZED','CONSUMED','REVOKED','EXPIRED') THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RECOVERY_PROOF_IMMUTABLE';
      END IF;
    END IF;
    IF TG_TABLE_NAME IN ('invitations','credential_setups') OR (TG_TABLE_NAME = 'phone_challenges' AND old_r->>'verifiedAt' IS NOT NULL) THEN
      FOREACH k IN ARRAY ARRAY['authorizedById','authorizedAt','verifiedById','verificationReference','deliveryReference','deliveredAt','outcome'] LOOP
        IF (r->k) IS DISTINCT FROM (old_r->k) THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CREDENTIAL_PROOF_IMMUTABLE'; END IF;
      END LOOP;
    END IF;
  END IF;
  IF r->>'subjectUserId' IS NOT NULL THEN
    SELECT * INTO u FROM public.users WHERE id = r->>'subjectUserId' FOR UPDATE;
    IF NOT FOUND OR u."legacyFrozen" OR u."recordContract" <> 'PILOT' OR
      (r->>'subjectAuthVersion' IS NOT NULL AND (r->>'subjectAuthVersion')::int IS DISTINCT FROM u."authVersion") OR
      (r->>'purpose' <> 'PHONE_CHANGE_NEW' AND r->>'normalizedPhone' IS DISTINCT FROM u."normalizedPhone") OR
      r->>'neighborhoodId' IS DISTINCT FROM u."neighborhoodId" THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CREDENTIAL_SUBJECT_BINDING';
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'invitations' THEN
    IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = NEW."authorizedById" AND role = 'super_admin' AND "recordContract" = 'PILOT' AND NOT "legacyFrozen" AND "accountStatus" = 'ACTIVE' AND "archivedAt" IS NULL) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_INVITATION_AUTHORIZER';
    END IF;
  ELSIF TG_TABLE_NAME = 'phone_challenges' THEN
    IF NOT public.w02_staff_jurisdiction(NEW."authorizedById", NEW."neighborhoodId") OR NEW."authorizedById" = NEW."subjectUserId" OR
      (NEW.outcome = 'VERIFIED' AND (NOT public.w02_staff_jurisdiction(NEW."verifiedById", NEW."neighborhoodId") OR NEW."verifiedById" = NEW."subjectUserId")) OR
      (NEW."deliveredAt" IS NOT NULL AND NEW."deliveredAt" < NEW."createdAt") OR
      (NEW."consumedAt" IS NOT NULL AND NEW."consumedAt" < NEW."verifiedAt") THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CHALLENGE_CURRENT_VERIFIER';
    END IF;
    IF NEW."invitationId" IS NOT NULL THEN
      SELECT * INTO i FROM public.invitations WHERE id = NEW."invitationId";
      IF NOT FOUND OR i.purpose IS DISTINCT FROM NEW.purpose OR i."normalizedPhone" IS DISTINCT FROM NEW."normalizedPhone" OR i."neighborhoodId" IS DISTINCT FROM NEW."neighborhoodId" OR i."revokedAt" IS NOT NULL OR
        NEW."recoveryCaseId" IS NOT NULL OR (i."subjectUserId" IS NOT NULL AND i."subjectUserId" IS DISTINCT FROM NEW."subjectUserId") THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CHALLENGE_INVITATION_BINDING';
      END IF;
    END IF;
    IF NEW.purpose <> 'ADMISSION' THEN
      SELECT * INTO recovery FROM public.recovery_cases WHERE id = NEW."recoveryCaseId";
      IF NOT (
        recovery.id IS NOT NULL AND recovery."subjectUserId" = NEW."subjectUserId" AND recovery."subjectAuthVersion" = NEW."subjectAuthVersion"
        AND recovery."neighborhoodId" = NEW."neighborhoodId" AND recovery."revokedAt" IS NULL AND NEW."invitationId" IS NULL
        AND ((recovery.mode IN ('REGISTERED_PHONE','LOST_PHONE') AND NEW.purpose = 'RECOVERY' AND NEW."normalizedPhone" = recovery."normalizedPhone")
          OR (recovery.mode = 'PHONE_CHANGE' AND ((NEW.purpose = 'PHONE_CHANGE_EXISTING' AND NEW."normalizedPhone" = recovery."normalizedPhone")
            OR (NEW.purpose = 'PHONE_CHANGE_NEW' AND NEW."normalizedPhone" = recovery."newNormalizedPhone"))))
      ) IS TRUE THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CHALLENGE_RECOVERY_BINDING'; END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'credential_setups' THEN
    IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = NEW."authorizedById" AND role = 'super_admin' AND "recordContract" = 'PILOT' AND NOT "legacyFrozen" AND "accountStatus" = 'ACTIVE' AND "archivedAt" IS NULL) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_SETUP_SUPER_ADMIN_AUTHORITY';
    END IF;
    IF NEW.purpose <> 'ADMISSION' THEN
      SELECT * INTO recovery FROM public.recovery_cases WHERE id = NEW."recoveryCaseId" FOR UPDATE;
      IF NOT (
        recovery.id IS NOT NULL AND recovery.status IN ('AUTHORIZED','CONSUMED')
        AND recovery."subjectUserId" = NEW."subjectUserId" AND recovery."subjectAuthVersion" = NEW."subjectAuthVersion"
        AND recovery.purpose = NEW.purpose AND recovery."neighborhoodId" = NEW."neighborhoodId" AND NEW."invitationId" IS NULL
        AND NEW."normalizedPhone" = (CASE WHEN recovery.mode = 'PHONE_CHANGE' THEN recovery."newNormalizedPhone" ELSE recovery."normalizedPhone" END)
        AND NEW."authorizedById" = recovery."authorizedById" AND NEW."verificationReference" = recovery."verificationReference"
        AND NEW."authorizedAt" >= recovery."authorizedAt" AND NEW."createdAt" BETWEEN recovery."authorizedAt" AND recovery."expiresAt"
        AND ((NEW."consumedAt" IS NULL AND recovery.status = 'AUTHORIZED') OR
          (NEW."consumedAt" IS NOT NULL AND recovery.status = 'CONSUMED' AND NEW."consumedAt" = recovery."consumedAt"))
      ) IS TRUE THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_SETUP_AUTHORIZED_CASE_BINDING'; END IF;
      PERFORM public.w02_assert_recovery_proofs(recovery);
      lost_setup := recovery.mode = 'LOST_PHONE' AND NEW.purpose = 'RECOVERY';
      IF (lost_setup AND NEW."phoneChallengeId" IS NOT NULL) OR
        (NOT lost_setup AND NEW."phoneChallengeId" IS DISTINCT FROM (CASE WHEN recovery.mode = 'PHONE_CHANGE' THEN recovery."newPhoneProofId" ELSE recovery."registeredPhoneProofId" END)) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_SETUP_VERIFIED_PROOF_BINDING';
      END IF;
    ELSIF NEW."recoveryCaseId" IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_SETUP_VERIFIED_PROOF_BINDING';
    END IF;
    IF NOT lost_setup THEN
      SELECT * INTO p FROM public.phone_challenges WHERE id = NEW."phoneChallengeId";
      IF NOT FOUND OR p.outcome <> 'VERIFIED' OR p."verifiedAt" IS NULL OR p."revokedAt" IS NOT NULL OR p.purpose IS DISTINCT FROM NEW.purpose OR
        p."normalizedPhone" IS DISTINCT FROM NEW."normalizedPhone" OR p."neighborhoodId" IS DISTINCT FROM NEW."neighborhoodId" OR
        p."subjectUserId" IS DISTINCT FROM NEW."subjectUserId" OR p."subjectAuthVersion" IS DISTINCT FROM NEW."subjectAuthVersion" OR p."invitationId" IS DISTINCT FROM NEW."invitationId" OR p."recoveryCaseId" IS DISTINCT FROM NEW."recoveryCaseId" OR
        NEW."createdAt" NOT BETWEEN p."verifiedAt" AND p."expiresAt" OR NEW."authorizedAt" < p."verifiedAt" OR p."failedAttempts" >= p."maxAttempts" OR
        (NEW."consumedAt" IS NOT NULL AND p."consumedAt" IS DISTINCT FROM NEW."consumedAt") THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_SETUP_VERIFIED_PROOF_BINDING';
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'recovery_cases' THEN
    -- PHONE_CHANGE_NEW exempts the new-number challenge from the current-phone
    -- comparison, never the recovery case's immutable existing-number identity.
    IF NEW."normalizedPhone" IS DISTINCT FROM u."normalizedPhone" THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CREDENTIAL_SUBJECT_BINDING';
    END IF;
    IF NEW.status IN ('AUTHORIZED','CONSUMED') THEN PERFORM public.w02_assert_recovery_proofs(NEW); END IF;
  END IF;
  RETURN NEW;
END $w02$;

CREATE OR REPLACE FUNCTION public.w02_admission_proof() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $w02$
DECLARE prior_origin boolean := false; initial_activation boolean := false; origin_auth_version int := NEW."authVersion"; phone_changed boolean; password_changed boolean; recovery public.recovery_cases; setup public.credential_setups; proof public.phone_challenges;
BEGIN
  IF NEW."recordContract" <> 'PILOT' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    origin_auth_version := OLD."authVersion";
    prior_origin := OLD.admission IN ('ADMITTED','REVOKED') AND OLD."admissionInvitationId" IS NOT NULL AND OLD."admittedAt" IS NOT NULL;
    initial_activation := (NOT prior_origin AND OLD.admission IN ('UNADMITTED','INVITED') AND NEW.admission = 'ADMITTED') IS TRUE;
    IF prior_origin AND (NEW."admissionInvitationId" IS DISTINCT FROM OLD."admissionInvitationId" OR NEW."admittedAt" IS DISTINCT FROM OLD."admittedAt" OR NEW.admission NOT IN ('ADMITTED','REVOKED')) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_ADMISSION_ORIGIN_IMMUTABLE';
    END IF;
  END IF;
  IF NOT prior_origin AND (NEW."admissionInvitationId" IS NOT NULL OR NEW."admittedAt" IS NOT NULL) AND NEW.admission IS DISTINCT FROM 'ADMITTED' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_ADMISSION_PROVENANCE_REQUIRED';
  END IF;
  IF NEW.admission = 'ADMITTED' AND NOT EXISTS (
    SELECT 1 FROM public.invitations i JOIN public.phone_challenges p ON p."invitationId" = i.id JOIN public.credential_setups c ON c."phoneChallengeId" = p.id
    WHERE i.id = NEW."admissionInvitationId" AND i."consumedById" = NEW.id AND i."consumedAt" IS NOT NULL AND i."revokedAt" IS NULL
      AND i.purpose = 'ADMISSION' AND p.purpose = 'ADMISSION' AND c.purpose = 'ADMISSION'
      AND p."normalizedPhone" = i."normalizedPhone" AND c."normalizedPhone" = i."normalizedPhone"
      AND p."neighborhoodId" = i."neighborhoodId" AND c."neighborhoodId" = i."neighborhoodId"
      AND (i."subjectUserId" IS NULL OR i."subjectUserId" = NEW.id) AND (p."subjectUserId" IS NULL OR p."subjectUserId" = NEW.id)
      AND (c."subjectUserId" IS NULL OR c."subjectUserId" = NEW.id) AND c."invitationId" = i.id
      AND p.outcome = 'VERIFIED' AND p."consumedAt" = i."consumedAt" AND p."revokedAt" IS NULL
      AND c."consumedById" = NEW.id AND c."consumedAt" = i."consumedAt" AND c."revokedAt" IS NULL AND c."consumedAt" = NEW."admittedAt"
      AND (prior_origin OR (i."normalizedPhone" = NEW."normalizedPhone" AND i."neighborhoodId" = NEW."neighborhoodId" AND p."verifiedAt" = NEW."phoneVerifiedAt"
        AND (p."subjectAuthVersion" IS NULL OR p."subjectAuthVersion" = origin_auth_version)
        AND (c."subjectAuthVersion" IS NULL OR c."subjectAuthVersion" = origin_auth_version)))
  ) THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_ADMISSION_PROVENANCE_REQUIRED'; END IF;
  IF TG_OP = 'UPDATE' THEN
    phone_changed := NEW."normalizedPhone" IS DISTINCT FROM OLD."normalizedPhone" OR NEW.phone IS DISTINCT FROM OLD.phone
      OR (OLD."phoneVerifiedAt" IS NOT NULL AND NEW."phoneVerifiedAt" IS DISTINCT FROM OLD."phoneVerifiedAt");
    password_changed := NEW."passwordHash" IS DISTINCT FROM OLD."passwordHash";
    IF NEW."authVersion" < OLD."authVersion" OR NEW."phoneVersion" < OLD."phoneVersion" OR NEW."identityVersion" < OLD."identityVersion" OR
      (NEW."authVersion" IS DISTINCT FROM OLD."authVersion" AND NEW."authVersion" IS DISTINCT FROM OLD."authVersion" + 1) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_ACCOUNT_VERSION_MONOTONIC';
    END IF;
    -- First activation already proved its original consumed invitation/setup
    -- above. A claimant may choose that first password without a recovery case.
    IF initial_activation AND password_changed AND NEW."authVersion" IS DISTINCT FROM OLD."authVersion" + 1 THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_ADMISSION_CREDENTIAL_ACTIVATION_REQUIRED';
    END IF;
    SELECT * INTO recovery FROM public.recovery_cases WHERE "subjectUserId" = NEW.id AND "subjectAuthVersion" = OLD."authVersion" AND status = 'CONSUMED';
    IF phone_changed OR (password_changed AND NOT initial_activation) OR recovery.id IS NOT NULL THEN
      SELECT * INTO setup FROM public.credential_setups WHERE "recoveryCaseId" = recovery.id AND "consumedById" = NEW.id AND "consumedAt" = recovery."consumedAt" AND "revokedAt" IS NULL;
      IF recovery.id IS NULL OR setup.id IS NULL OR recovery."normalizedPhone" IS DISTINCT FROM OLD."normalizedPhone" OR recovery."neighborhoodId" IS DISTINCT FROM OLD."neighborhoodId" OR
        NEW."neighborhoodId" IS DISTINCT FROM OLD."neighborhoodId" OR NEW."authVersion" IS DISTINCT FROM OLD."authVersion" + 1 THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CREDENTIAL_CHANGE_LINEAGE_REQUIRED';
      END IF;
      PERFORM public.w02_assert_recovery_proofs(recovery);
      IF recovery.mode = 'PHONE_CHANGE' THEN
        SELECT * INTO proof FROM public.phone_challenges WHERE id = recovery."newPhoneProofId";
        IF NOT phone_changed OR password_changed OR NEW."normalizedPhone" IS DISTINCT FROM recovery."newNormalizedPhone" OR
          NEW."normalizedPhone" IS NOT DISTINCT FROM OLD."normalizedPhone" OR NEW."phoneVerifiedAt" IS DISTINCT FROM proof."verifiedAt" OR
          NEW."phoneVersion" IS DISTINCT FROM OLD."phoneVersion" + 1 OR (NEW.phone IS NOT NULL AND NEW.phone IS DISTINCT FROM NEW."normalizedPhone") THEN
          RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_PHONE_CHANGE_LINEAGE_REQUIRED';
        END IF;
      ELSIF NOT password_changed OR phone_changed OR recovery.purpose <> 'RECOVERY' THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CREDENTIAL_RESET_EFFECT_REQUIRED';
      END IF;
    END IF;
    IF NEW."authVersion" IS DISTINCT FROM OLD."authVersion" AND EXISTS (
      SELECT 1 FROM public.auth_sessions WHERE "userId" = NEW.id AND "authVersion" <= OLD."authVersion" AND "revokedAt" IS NULL
    ) THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_CREDENTIAL_SESSION_REVOCATION_REQUIRED'; END IF;
  END IF;
  RETURN NEW;
END $w02$;

-- Serialize new session families with the account's version/revocation write.
-- The original transport, CSRF, absolute-expiry and refresh-lineage guards stay.
CREATE OR REPLACE FUNCTION public.w02_session_subject_lock() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $w02$
DECLARE u public.users;
BEGIN
  SELECT * INTO u FROM public.users WHERE id = NEW."userId" FOR UPDATE;
  IF u.id IS NULL OR u."recordContract" <> 'PILOT' OR u."legacyFrozen" OR NEW."authVersion" IS DISTINCT FROM u."authVersion" THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_SESSION_USER_VERSION';
  END IF;
  RETURN NEW;
END $w02$;
CREATE TRIGGER w02_auth_session_subject_lock BEFORE INSERT ON "auth_sessions" FOR EACH ROW EXECUTE FUNCTION public.w02_session_subject_lock();

CREATE OR REPLACE FUNCTION public.w02_recovery_consumption_graph() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $w02$
DECLARE c public.recovery_cases; setup public.credential_setups; u public.users; case_id text;
BEGIN
  IF TG_TABLE_NAME = 'recovery_cases' THEN case_id := NEW.id; ELSE case_id := NEW."recoveryCaseId"; END IF;
  SELECT * INTO c FROM public.recovery_cases WHERE id = case_id;
  SELECT * INTO setup FROM public.credential_setups WHERE "recoveryCaseId" = case_id;
  IF c.status = 'CONSUMED' OR setup."consumedAt" IS NOT NULL THEN
    SELECT * INTO u FROM public.users WHERE id = c."subjectUserId";
    IF NOT (
      c.status = 'CONSUMED' AND c."consumedAt" IS NOT NULL AND c."revokedAt" IS NULL AND setup.id IS NOT NULL
      AND setup."subjectUserId" = c."subjectUserId" AND setup."subjectAuthVersion" = c."subjectAuthVersion"
      AND setup."consumedById" = c."subjectUserId" AND setup."consumedAt" = c."consumedAt" AND setup."revokedAt" IS NULL
      AND u."authVersion" > c."subjectAuthVersion"
      AND NOT EXISTS (SELECT 1 FROM public.auth_sessions WHERE "userId" = c."subjectUserId" AND "authVersion" <= c."subjectAuthVersion" AND "revokedAt" IS NULL)
    ) IS TRUE THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RECOVERY_ATOMIC_CONSUMPTION_REQUIRED'; END IF;
  END IF;
  RETURN NULL;
END $w02$;
CREATE CONSTRAINT TRIGGER w02_recovery_consumption_final AFTER INSERT OR UPDATE ON "recovery_cases" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.w02_recovery_consumption_graph();
CREATE CONSTRAINT TRIGGER w02_setup_consumption_final AFTER INSERT OR UPDATE ON "credential_setups" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW."recoveryCaseId" IS NOT NULL) EXECUTE FUNCTION public.w02_recovery_consumption_graph();

COMMIT;
