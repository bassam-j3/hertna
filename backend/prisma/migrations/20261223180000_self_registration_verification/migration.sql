-- A49: residents may register themselves; the neighborhood committee verifies.
-- Additive. Every existing account keeps working: the default is VERIFIED, and
-- only the sign-up route writes PENDING_VERIFICATION.
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING_VERIFICATION', 'VERIFIED', 'REJECTED');

ALTER TABLE "users"
  ADD COLUMN "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'VERIFIED',
  ADD COLUMN "selfRegisteredAt" TIMESTAMPTZ(3),
  ADD COLUMN "verificationDecidedAt" TIMESTAMPTZ(3),
  ADD COLUMN "verificationReason" VARCHAR(300);

-- An unverified account is always a self-registration and never admitted, so
-- the exchange rules (both participants ADMITTED) hold for it unchanged.
ALTER TABLE "users" ADD CONSTRAINT "a49_unverified_not_admitted" CHECK (
  "verificationStatus" = 'VERIFIED' OR
  ("selfRegisteredAt" IS NOT NULL AND "admission" IS NOT NULL AND "admission" <> 'ADMITTED')
);

CREATE INDEX "users_registration_queue" ON "users" ("neighborhoodId", "verificationStatus", "selfRegisteredAt");

-- Same function as 20261102131544_w02_spec_contracts, plus registration_review.
CREATE OR REPLACE FUNCTION public.w02_credential_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $w02$
DECLARE r jsonb := to_jsonb(NEW); old_r jsonb; k text; u public.users; p public.phone_challenges; i public.invitations; recovery public.recovery_cases; lost_setup boolean := false; registration_review boolean := false;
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
  -- A49: the committee of the neighborhood may admit a resident who registered
  -- there. Only for that resident, only for ADMISSION, and only while the
  -- account still waits for a decision. Everything else keeps Super Admin.
  IF TG_TABLE_NAME IN ('invitations','credential_setups') AND r->>'purpose' = 'ADMISSION' THEN
    registration_review := (u.id IS NOT NULL AND u."selfRegisteredAt" IS NOT NULL
      AND (TG_OP = 'UPDATE' OR u."verificationStatus" <> 'VERIFIED')
      AND r->>'authorizedById' <> u.id
      AND public.w02_staff_jurisdiction(r->>'authorizedById', r->>'neighborhoodId')) IS TRUE;
  END IF;
  IF TG_TABLE_NAME = 'invitations' THEN
    IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = NEW."authorizedById" AND role = 'super_admin' AND "recordContract" = 'PILOT' AND NOT "legacyFrozen" AND "accountStatus" = 'ACTIVE' AND "archivedAt" IS NULL)
      AND NOT registration_review THEN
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
    IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = NEW."authorizedById" AND role = 'super_admin' AND "recordContract" = 'PILOT' AND NOT "legacyFrozen" AND "accountStatus" = 'ACTIVE' AND "archivedAt" IS NULL)
      AND NOT registration_review THEN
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
