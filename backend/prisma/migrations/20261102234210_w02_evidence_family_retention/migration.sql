-- Forward-only W02 correction: derived media inherits its evidence family's
-- current purge eligibility, not merely the family's serialization gate.
BEGIN;

CREATE FUNCTION public.w02_object_family_purge_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $w02$
DECLARE
  family_ids text[];
  swap_ids text[];
  case_ids text[];
BEGIN
  IF TG_OP <> 'UPDATE' OR NEW."deletedAt" IS NULL OR OLD."deletedAt" IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  -- w02_00_retention_scope already acquired request -> stable swaps -> stable
  -- cases for this family. originalId is immutable and may reference only an
  -- ORIGINAL, so this is the complete original/redacted/derived chain.
  SELECT array_agg(o.id ORDER BY o.id) INTO family_ids FROM public.stored_objects o
    WHERE coalesce(o."originalId", o.id) = coalesce(OLD."originalId", OLD.id);
  SELECT coalesce(array_agg(DISTINCT c."swapId"), ARRAY[]::text[]) INTO swap_ids
    FROM public.case_evidence e JOIN public.dispute_cases c ON c.id = e."caseId"
    WHERE e."storedObjectId" = ANY(family_ids);
  SELECT coalesce(array_agg(c.id ORDER BY c.id), ARRAY[]::text[]) INTO case_ids
    FROM public.dispute_cases c WHERE c."swapId" = ANY(swap_ids);

  IF EXISTS (SELECT 1 FROM public.retention_holds h
      WHERE h."expiresAt" > transaction_timestamp()
        AND (h."releasedAt" IS NULL OR h."releasedAt" > transaction_timestamp())
        AND (h."storedObjectId" = ANY(family_ids) OR h."caseId" = ANY(case_ids)
          OR h."swapId" = ANY(swap_ids))) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_COMMITTED_HOLD_PREVENTS_PURGE';
  END IF;
  IF EXISTS (SELECT 1 FROM public.dispute_cases c WHERE c.id = ANY(case_ids)
      AND (c.phase <> 'CLOSED' OR c.held OR c."finalClosedAt" IS NULL
        OR c."finalClosedAt" + interval '30 days' > transaction_timestamp())) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_FINAL_CLOSURE_ATTACHMENT_CLOCK';
  END IF;
  IF EXISTS (SELECT 1 FROM public.swap_items s WHERE s.id = ANY(swap_ids)
      AND (s."caseHeld" OR s."obligationHeld"))
    OR EXISTS (SELECT 1 FROM public.exchange_obligations o WHERE o."swapId" = ANY(swap_ids)
      AND o.status = 'OPEN') THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_OBJECT_FAMILY_OUTSTANDING_WORK';
  END IF;
  RETURN NEW;
END $w02$;

CREATE TRIGGER w02_01_object_family_purge BEFORE UPDATE ON public.stored_objects
  FOR EACH ROW EXECUTE FUNCTION public.w02_object_family_purge_guard();

COMMIT;
