-- Forward W02 SPEC P2.3 decision-history retention contract.
-- Follows the immutable expansion/spec corrections and the return correction.
-- No provider deletion, scheduler, schema tables or Prisma changes.
BEGIN;

-- Only this NOLOGIN, non-member principal may exercise the narrow DELETE
-- exception. Runtime roles receive EXECUTE on the entry point, never membership
-- in this role. A caller-controlled GUC is not an authorization mechanism.
DO $w02$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'w02_retention_executor') THEN
    CREATE ROLE w02_retention_executor NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  -- W14 (managed Postgres, e.g. Neon): a non-superuser installer that creates
  -- a role is made a member of it (and PostgreSQL requires that membership to
  -- transfer function ownership). Exactly that one transient membership is
  -- tolerated here; it is removed before COMMIT and re-checked strictly below.
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'w02_retention_executor'
      AND (rolcanlogin OR rolinherit OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m
      JOIN pg_catalog.pg_roles r ON r.oid IN (m.roleid, m.member)
      JOIN pg_catalog.pg_roles target ON target.oid = m.roleid
      JOIN pg_catalog.pg_roles member ON member.oid = m.member
      WHERE r.rolname = 'w02_retention_executor'
        AND NOT (target.rolname = 'w02_retention_executor'
          AND member.rolname = current_user
          AND NOT (SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname = current_user))) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'W02_RETENTION_OWNER_NOT_ISOLATED';
  END IF;
END $w02$;

-- Reuse the existing redacted audit shape as the durable, non-content purge
-- receipt and anti-resurrection marker. Its namespace cannot be caller minted.
CREATE UNIQUE INDEX w02_decision_history_receipt_once
  ON public.audit_events ("subjectReferenceHash")
  WHERE purpose = 'RETENTION' AND "subjectType" = 'CASE_DECISION_HISTORY'
    AND "resultCode" = 'W02_DECISION_HISTORY_PURGED';

CREATE FUNCTION public.w02_decision_history_receipt_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $w02$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD."subjectType" = 'CASE_DECISION_HISTORY' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'W02_RETENTION_RECEIPT_PROTECTED';
  END IF;
  IF TG_OP <> 'DELETE' AND NEW."subjectType" = 'CASE_DECISION_HISTORY' THEN
    IF TG_OP <> 'INSERT' OR current_user <> 'w02_retention_executor'
      OR NEW.purpose <> 'RETENTION' OR NEW."resultCode" <> 'W02_DECISION_HISTORY_PURGED'
      OR NEW."actorId" IS NOT NULL OR NEW."actorReferenceHash" IS NULL
      OR NEW."safeMetadata"->'redacted' IS DISTINCT FROM 'true'::jsonb
      OR NEW."safeMetadata"->'version' IS DISTINCT FROM '1'::jsonb THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'W02_RETENTION_RECEIPT_PROTECTED';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $w02$;
CREATE TRIGGER w02_00_decision_history_receipt
  BEFORE INSERT OR UPDATE OR DELETE ON public.audit_events
  FOR EACH ROW EXECUTE FUNCTION public.w02_decision_history_receipt_guard();

CREATE FUNCTION public.w02_decision_history_is_purged(case_id text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $w02$
  SELECT EXISTS (SELECT 1 FROM public.audit_events a
    WHERE a.purpose = 'RETENTION' AND a."subjectType" = 'CASE_DECISION_HISTORY'
      AND a."resultCode" = 'W02_DECISION_HISTORY_PURGED'
      AND a."subjectReferenceHash" = encode(sha256(convert_to('W02_DECISION_HISTORY:' || $1, 'UTF8')), 'hex'));
$w02$;

-- Every competing case/history/hold/return/file write acquires the same request
-- gate. The command locks request -> stable exchanges -> stable cases before
-- reading eligibility. The normal W06/W07 commands must acquire this parent gate
-- before issuing UPDATE/DELETE, whose executor can otherwise pre-lock a child;
-- PostgreSQL deadlock victims must retry the complete transaction.
-- READ COMMITTED is explicit: a repeatable-read snapshot taken before waiting
-- on a mere row lock must not overlook a hold committed by the preceding writer.
CREATE FUNCTION public.w02_retention_scope_lock() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $w02$
DECLARE
  r jsonb;
  case_ids text[] := ARRAY[]::text[];
  swap_ids text[] := ARRAY[]::text[];
  object_ids text[] := ARRAY[]::text[];
  post_ids text[] := ARRAY[]::text[];
  case_id text;
  event public.outbox_events;
  decision_history boolean := false;
BEGIN
  IF TG_OP = 'DELETE' THEN r := to_jsonb(OLD); ELSE r := to_jsonb(NEW); END IF;
  IF TG_TABLE_NAME = 'dispute_cases' THEN
    swap_ids := ARRAY[r->>'swapId'];
  ELSIF TG_TABLE_NAME IN ('case_assignments', 'case_submissions', 'case_evidence', 'dispute_decisions') THEN
    case_ids := ARRAY[r->>'caseId'];
    decision_history := TG_TABLE_NAME = 'dispute_decisions';
  ELSIF TG_TABLE_NAME IN ('decision_notices', 'appeal_submissions', 'appeal_reviews') THEN
    SELECT ARRAY[d."caseId"] INTO case_ids FROM public.dispute_decisions d WHERE d.id = r->>'decisionId';
    decision_history := true;
  ELSIF TG_TABLE_NAME IN ('exchange_obligations', 'exchange_confirmations') THEN
    swap_ids := ARRAY[r->>'swapId'];
  ELSIF TG_TABLE_NAME = 'retention_holds' THEN
    case_ids := ARRAY[r->>'caseId'];
    swap_ids := ARRAY[r->>'swapId'];
    object_ids := ARRAY[r->>'storedObjectId'];
  ELSIF TG_TABLE_NAME = 'stored_objects' THEN
    object_ids := ARRAY[r->>'id', r->>'originalId'];
  ELSIF TG_TABLE_NAME IN ('outbox_events', 'notification_deliveries') THEN
    IF TG_TABLE_NAME = 'outbox_events' THEN
      event := jsonb_populate_record(NULL::public.outbox_events, r);
    ELSE
      SELECT * INTO event FROM public.outbox_events WHERE id = r->>'eventId';
    END IF;
    IF event."aggregateType" = 'CASE' THEN
      case_ids := ARRAY[event."aggregateId"];
    ELSIF event."aggregateType" = 'DECISION' THEN
      SELECT ARRAY[d."caseId"] INTO case_ids FROM public.dispute_decisions d WHERE d.id = event."aggregateId";
      IF TG_OP = 'INSERT' AND case_ids IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_DECISION_REQUIRED';
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'notifications' THEN
    SELECT coalesce(array_agg(DISTINCT coalesce(d."caseId", CASE WHEN e."aggregateType" = 'CASE' THEN e."aggregateId" END)), ARRAY[]::text[])
      INTO case_ids FROM public.notification_deliveries delivery
      JOIN public.outbox_events e ON e.id = delivery."eventId"
      LEFT JOIN public.dispute_decisions d ON e."aggregateType" = 'DECISION' AND d.id = e."aggregateId"
      WHERE delivery."notificationId" = r->>'id';
  END IF;

  -- Holds on any known original/redacted/derived member protect the file family,
  -- including a derived object not yet given its own CaseEvidence row.
  IF cardinality(object_ids) > 0 THEN
    SELECT coalesce(case_ids, ARRAY[]::text[]) || coalesce(array_agg(DISTINCT e."caseId"), ARRAY[]::text[])
      INTO case_ids FROM public.case_evidence e
      JOIN public.stored_objects bound ON bound.id = e."storedObjectId"
      WHERE coalesce(bound."originalId", bound.id) IN (
        SELECT coalesce(o."originalId", o.id) FROM public.stored_objects o WHERE o.id = ANY(object_ids));
  END IF;
  SELECT coalesce(array_agg(DISTINCT s."postId"), ARRAY[]::text[]) INTO post_ids
    FROM public.swap_items s WHERE s.id = ANY(coalesce(swap_ids, ARRAY[]::text[]))
      OR s.id IN (SELECT c."swapId" FROM public.dispute_cases c WHERE c.id = ANY(coalesce(case_ids, ARRAY[]::text[])));
  IF cardinality(post_ids) > 0 THEN
    IF current_setting('transaction_isolation') <> 'read committed' THEN
      RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'W02_RETENTION_READ_COMMITTED_REQUIRED';
    END IF;
    PERFORM 1 FROM public.posts p WHERE p.id = ANY(post_ids) ORDER BY p.id FOR UPDATE;
    PERFORM 1 FROM public.swap_items s WHERE s."postId" = ANY(post_ids) ORDER BY s.id FOR UPDATE;
    PERFORM 1 FROM public.dispute_cases c JOIN public.swap_items s ON s.id = c."swapId"
      WHERE s."postId" = ANY(post_ids) ORDER BY c.id FOR UPDATE OF c;
  END IF;

  IF TG_OP = 'INSERT' AND (decision_history OR event."aggregateType" = 'DECISION') THEN
    FOREACH case_id IN ARRAY coalesce(case_ids, ARRAY[]::text[]) LOOP
      IF public.w02_decision_history_is_purged(case_id) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_HISTORY_ALREADY_PURGED';
      END IF;
      IF decision_history AND EXISTS (SELECT 1 FROM public.dispute_cases c WHERE c.id = case_id AND c.phase = 'CLOSED') THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_CLOSED_HISTORY';
      END IF;
    END LOOP;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $w02$;

DO $w02$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['dispute_cases', 'case_assignments', 'case_submissions', 'dispute_decisions',
    'decision_notices', 'appeal_submissions', 'appeal_reviews', 'exchange_obligations', 'exchange_confirmations',
    'retention_holds', 'case_evidence', 'stored_objects', 'outbox_events', 'notification_deliveries', 'notifications'] LOOP
    EXECUTE format('CREATE TRIGGER w02_00_retention_scope BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.w02_retention_scope_lock()', t);
  END LOOP;
END $w02$;

-- Preserve every existing append-only/TRUNCATE/legacy defense. The sole new
-- exception is DELETE of the four expired decision-history row types by the
-- isolated executor, after the command has written its protected receipt.
CREATE OR REPLACE FUNCTION public.w02_reject_history_write() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $w02$
DECLARE case_id text;
BEGIN
  IF TG_LEVEL = 'ROW' AND TG_OP = 'DELETE' AND current_user = 'w02_retention_executor'
    AND TG_TABLE_NAME IN ('dispute_decisions', 'decision_notices', 'appeal_submissions', 'appeal_reviews') THEN
    IF TG_TABLE_NAME = 'dispute_decisions' THEN case_id := OLD."caseId";
    ELSE SELECT d."caseId" INTO case_id FROM public.dispute_decisions d WHERE d.id = OLD."decisionId";
    END IF;
    IF case_id IS NOT NULL AND public.w02_decision_history_is_purged(case_id) THEN RETURN OLD; END IF;
  END IF;
  RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_APPEND_ONLY_HISTORY';
END $w02$;

-- A submission may now be the only actual verified-return proof. A generic
-- DELETE must not erase it (or other ongoing case material). The decision-only
-- command keeps this spine, including returnObligationId, in place. A typed
-- proof with purgedAt set no longer satisfies w02_independent_return_valid;
-- protect that marker even when the submission has no protectedBody to clear.
-- Unbound 30-day protectedBody minimization retains its existing UPDATE checks.
CREATE FUNCTION public.w02_submission_retention_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $w02$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_APPEND_ONLY_HISTORY';
  END IF;
  IF OLD."returnObligationId" IS NOT NULL AND NEW."purgedAt" IS DISTINCT FROM OLD."purgedAt" THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_RETURN_PROOF_PRESERVED';
  END IF;
  RETURN NEW;
END $w02$;
CREATE TRIGGER w02_01_submission_retention BEFORE UPDATE OR DELETE ON public.case_submissions
  FOR EACH ROW EXECUTE FUNCTION public.w02_submission_retention_guard();

CREATE FUNCTION public.w02_purge_decision_history(case_id text, actor_id text, expected_version integer)
RETURNS TABLE ("receiptId" text, "purgedAt" timestamptz, replayed boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp SET timezone = 'UTC' AS $w02$
DECLARE
  c public.dispute_cases;
  s public.swap_items;
  p public.posts;
  actor public.users;
  latest public.dispute_decisions;
  review public.appeal_reviews;
  receipt public.audit_events;
  post_id text;
  decision_ids text[];
  event_ids text[];
  delivery_ids text[];
  notification_ids text[];
  object_ids text[];
  subject_hash text := encode(sha256(convert_to('W02_DECISION_HISTORY:' || case_id, 'UTF8')), 'hex');
  history_count integer;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'W02_RETENTION_READ_COMMITTED_REQUIRED';
  END IF;
  -- Application identity must come from W07's authenticated job/admin context.
  -- The DB execution ACL is a second independent authority, not an actor GUC.
  SELECT * INTO actor FROM public.users WHERE id = actor_id;
  IF NOT (actor.id IS NOT NULL AND actor."recordContract" = 'PILOT' AND NOT actor."legacyFrozen"
    AND actor.role = 'super_admin' AND actor."accountStatus" = 'ACTIVE'
    AND actor.admission = 'ADMITTED' AND actor."archivedAt" IS NULL) IS TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'W02_RETENTION_AUTHORIZATION_REQUIRED';
  END IF;

  SELECT linked."postId" INTO post_id FROM public.dispute_cases root
    JOIN public.swap_items linked ON linked.id = root."swapId" WHERE root.id = case_id;
  SELECT * INTO p FROM public.posts WHERE id = post_id FOR UPDATE;
  PERFORM 1 FROM public.swap_items WHERE "postId" = post_id ORDER BY id FOR UPDATE;
  PERFORM 1 FROM public.dispute_cases related JOIN public.swap_items linked ON linked.id = related."swapId"
    WHERE linked."postId" = post_id ORDER BY related.id FOR UPDATE OF related;
  SELECT * INTO c FROM public.dispute_cases WHERE id = case_id;
  SELECT * INTO s FROM public.swap_items WHERE id = c."swapId";
  -- Re-read current actor after acquiring the gate, and serialize blocking,
  -- archiving, admission revocation and role changes with this operation.
  SELECT * INTO actor FROM public.users WHERE id = actor_id FOR SHARE;
  IF NOT (actor.id IS NOT NULL AND actor."recordContract" = 'PILOT' AND NOT actor."legacyFrozen"
    AND actor.role = 'super_admin' AND actor."accountStatus" = 'ACTIVE'
    AND actor.admission = 'ADMITTED' AND actor."archivedAt" IS NULL) IS TRUE
    OR EXISTS (SELECT 1 FROM public.swap_items related WHERE related."postId" = post_id
      AND actor_id IN (related."borrowerId", related."lenderId")) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'W02_RETENTION_AUTHORIZATION_REQUIRED';
  END IF;
  IF NOT (c.id IS NOT NULL AND s.id IS NOT NULL AND p.id IS NOT NULL
    AND s."recordContract" = 'PILOT' AND NOT s."legacyFrozen"
    AND p."recordContract" = 'PILOT' AND NOT p."legacyFrozen") IS TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_CASE_REQUIRED';
  END IF;
  IF expected_version IS NULL OR expected_version < 1 OR c.version IS DISTINCT FROM expected_version THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_CASE_VERSION';
  END IF;
  SELECT * INTO receipt FROM public.audit_events a WHERE a.purpose = 'RETENTION'
    AND a."subjectType" = 'CASE_DECISION_HISTORY' AND a."resultCode" = 'W02_DECISION_HISTORY_PURGED'
    AND a."subjectReferenceHash" = subject_hash;
  IF receipt.id IS NOT NULL THEN
    RETURN QUERY SELECT receipt.id, receipt."occurredAt", true;
    RETURN;
  END IF;
  IF NOT (c.phase = 'CLOSED' AND NOT c.held AND c."finalClosedAt" IS NOT NULL
    AND c."finalOutcome" IS NOT NULL AND c."finalOutcome" <> 'ESCALATE') IS TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_NOT_FINAL';
  END IF;
  IF EXISTS (SELECT 1 FROM public.dispute_cases related JOIN public.swap_items linked ON linked.id = related."swapId"
    WHERE linked."postId" = post_id AND (related.phase <> 'CLOSED' OR related.held OR related."finalClosedAt" IS NULL))
    OR EXISTS (SELECT 1 FROM public.swap_items linked WHERE linked."postId" = post_id AND linked."caseHeld") THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_ONGOING_CASE';
  END IF;
  IF p.availability NOT IN ('CLOSED_UNFULFILLED', 'FULFILLED', 'ARCHIVED')
    OR EXISTS (SELECT 1 FROM public.swap_items linked WHERE linked."postId" = post_id
      AND (linked.status NOT IN ('COMPLETED', 'CANCELLED') OR linked."terminalAt" IS NULL)) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_ONGOING_EXCHANGE';
  END IF;
  IF EXISTS (SELECT 1 FROM public.swap_items linked WHERE linked."postId" = post_id AND linked."obligationHeld")
    OR EXISTS (SELECT 1 FROM public.exchange_obligations o JOIN public.swap_items linked ON linked.id = o."swapId"
      WHERE linked."postId" = post_id AND o.status = 'OPEN')
    OR EXISTS (SELECT 1 FROM public.swap_items linked JOIN public.exchange_terms t ON t.id = linked."currentAcceptedTermsId"
      WHERE linked."postId" = post_id AND t."returnRequired"
        AND EXISTS (SELECT 1 FROM public.exchange_confirmations f WHERE f."swapId" = linked.id AND f.phase = 'HANDOVER')
        AND NOT EXISTS (SELECT 1 FROM public.exchange_obligations o WHERE o."swapId" = linked.id
          AND o."termsVersion" = t.version AND o.status = 'SATISFIED')) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_OUTSTANDING_RETURN';
  END IF;
  IF c."finalClosedAt" + interval '180 days' > transaction_timestamp() THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_180_DAY_CLOCK';
  END IF;

  -- Verify historical finality, not the historical actors' CURRENT assignments,
  -- roles or account status. Revocation after their actual acts is legitimate.
  SELECT * INTO latest FROM public.dispute_decisions WHERE "caseId" = case_id ORDER BY version DESC LIMIT 1;
  SELECT * INTO review FROM public.appeal_reviews WHERE "decisionId" = latest.id;
  IF latest.id IS NULL OR latest."decidedAt" < c."openedAt" OR latest."decidedAt" > c."finalClosedAt"
    OR (SELECT count(*) FROM public.decision_notices n WHERE n."decisionId" = latest.id
      AND public.w02_verified_decision_notice(n) AND n."deadlineAt" <= c."finalClosedAt"
      AND n."recordedAt" <= c."finalClosedAt") <> 2
    OR c."finalOutcome" IS DISTINCT FROM coalesce(review.outcome, latest.outcome)
    OR (review.id IS NOT NULL AND review."finalizedAt" > c."finalClosedAt") THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_FINAL_PROOF';
  END IF;
  IF EXISTS (SELECT 1 FROM public.dispute_decisions d LEFT JOIN public.case_assignments a ON a.id = d."assignmentId"
      WHERE d."caseId" = case_id AND (d."decidedAt" NOT BETWEEN c."openedAt" AND c."finalClosedAt"
        OR a.id IS NULL OR a."caseId" <> case_id OR a."userId" <> d."decidedById" OR a.purpose <> 'ADJUDICATION'
        OR a."grantedAt" > d."decidedAt" OR (a."revokedAt" IS NOT NULL AND a."revokedAt" <= d."decidedAt")))
    OR EXISTS (SELECT 1 FROM public.decision_notices n JOIN public.dispute_decisions d ON d.id = n."decisionId"
      WHERE d."caseId" = case_id AND (NOT public.w02_verified_decision_notice(n)
        OR n."recordedAt" > c."finalClosedAt" OR n."deadlineAt" > c."finalClosedAt"))
    OR EXISTS (SELECT 1 FROM public.appeal_submissions appeal JOIN public.dispute_decisions d ON d.id = appeal."decisionId"
      LEFT JOIN public.appeal_reviews final ON final."decisionId" = d.id
      WHERE d."caseId" = case_id AND (final.id IS NULL OR appeal."recordedAt" > c."finalClosedAt"))
    OR EXISTS (SELECT 1 FROM public.appeal_reviews final JOIN public.dispute_decisions d ON d.id = final."decisionId"
      LEFT JOIN public.case_assignments a ON a.id = final."assignmentId"
      WHERE d."caseId" = case_id AND (final."finalizedAt" > c."finalClosedAt"
        OR final."windowClosedAt" > final."finalizedAt"
        OR (SELECT count(*) FROM public.decision_notices n WHERE n."decisionId" = d.id AND n."deadlineAt" <= final."windowClosedAt") <> 2
        OR a.id IS NULL OR a."caseId" <> case_id OR a."userId" <> final."reviewerId" OR a.purpose <> 'APPEAL_REVIEW'
        OR a."grantedAt" > final."finalizedAt" OR (a."revokedAt" IS NOT NULL AND a."revokedAt" <= final."finalizedAt")
        OR final."reviewerId" IN (s."borrowerId", s."lenderId")
        OR EXISTS (SELECT 1 FROM public.dispute_decisions original WHERE original."caseId" = case_id AND original."decidedById" = final."reviewerId"))) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_FINAL_PROOF';
  END IF;

  SELECT coalesce(array_agg(o.id ORDER BY o.id), ARRAY[]::text[]) INTO object_ids FROM public.stored_objects o
    WHERE coalesce(o."originalId", o.id) IN (
      SELECT coalesce(bound."originalId", bound.id) FROM public.case_evidence e
      JOIN public.stored_objects bound ON bound.id = e."storedObjectId"
      JOIN public.dispute_cases related ON related.id = e."caseId"
      JOIN public.swap_items linked ON linked.id = related."swapId" WHERE linked."postId" = post_id);
  PERFORM 1 FROM public.stored_objects WHERE id = ANY(object_ids) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM public.retention_holds hold WHERE hold."storedObjectId" = ANY(object_ids)
    OR hold."swapId" IN (SELECT id FROM public.swap_items WHERE "postId" = post_id)
    OR hold."caseId" IN (SELECT related.id FROM public.dispute_cases related JOIN public.swap_items linked ON linked.id = related."swapId" WHERE linked."postId" = post_id)
    ORDER BY hold.id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.retention_holds hold WHERE hold."expiresAt" > transaction_timestamp()
      AND (hold."releasedAt" IS NULL OR hold."releasedAt" > transaction_timestamp())
      AND (hold."storedObjectId" = ANY(object_ids)
        OR hold."swapId" IN (SELECT id FROM public.swap_items WHERE "postId" = post_id)
        OR hold."caseId" IN (SELECT related.id FROM public.dispute_cases related JOIN public.swap_items linked ON linked.id = related."swapId" WHERE linked."postId" = post_id))) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_ACTIVE_HOLD';
  END IF;

  SELECT array_agg(id ORDER BY id) INTO decision_ids FROM public.dispute_decisions WHERE "caseId" = case_id;
  PERFORM 1 FROM public.dispute_decisions WHERE id = ANY(decision_ids) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM public.decision_notices WHERE "decisionId" = ANY(decision_ids) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM public.appeal_submissions WHERE "decisionId" = ANY(decision_ids) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM public.appeal_reviews WHERE "decisionId" = ANY(decision_ids) ORDER BY id FOR UPDATE;
  SELECT coalesce(array_agg(id ORDER BY id), ARRAY[]::text[]) INTO event_ids FROM public.outbox_events
    WHERE "aggregateType" = 'DECISION' AND "aggregateId" = ANY(decision_ids);
  PERFORM 1 FROM public.outbox_events WHERE id = ANY(event_ids) ORDER BY id FOR UPDATE;
  SELECT coalesce(array_agg(id ORDER BY id), ARRAY[]::text[]),
      coalesce(array_agg(DISTINCT "notificationId") FILTER (WHERE "notificationId" IS NOT NULL), ARRAY[]::text[])
    INTO delivery_ids, notification_ids FROM public.notification_deliveries WHERE "eventId" = ANY(event_ids);
  PERFORM 1 FROM public.notification_deliveries WHERE id = ANY(delivery_ids) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM public.notifications WHERE id = ANY(notification_ids) ORDER BY id FOR UPDATE;
  -- A notification can technically be shared by several deliveries. Preserve
  -- unrelated live proof and fail atomically rather than falsely claim its copy
  -- was removed. W07 can split an improperly shared notification before retry.
  IF EXISTS (SELECT 1 FROM public.notification_deliveries delivery WHERE delivery."notificationId" = ANY(notification_ids)
      AND NOT (delivery.id = ANY(delivery_ids)))
    OR EXISTS (SELECT 1 FROM public.decision_notices n WHERE n."deliveryId" = ANY(delivery_ids)
      AND NOT (n."decisionId" = ANY(decision_ids))) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'W02_RETENTION_SHARED_NOTIFICATION';
  END IF;

  history_count := cardinality(decision_ids)
    + (SELECT count(*)::integer FROM public.decision_notices WHERE "decisionId" = ANY(decision_ids))
    + (SELECT count(*)::integer FROM public.appeal_submissions WHERE "decisionId" = ANY(decision_ids))
    + (SELECT count(*)::integer FROM public.appeal_reviews WHERE "decisionId" = ANY(decision_ids));
  INSERT INTO public.audit_events (id, "actorReferenceHash", purpose, "subjectType", "subjectReferenceHash", "resultCode", "safeMetadata", "occurredAt", "retainUntil")
    VALUES (gen_random_uuid()::text, encode(sha256(convert_to(actor_id, 'UTF8')), 'hex'), 'RETENTION',
      'CASE_DECISION_HISTORY', subject_hash, 'W02_DECISION_HISTORY_PURGED',
      jsonb_build_object('version', 1, 'count', history_count, 'redacted', true), transaction_timestamp(), transaction_timestamp() + interval '180 days')
    RETURNING * INTO receipt;
  -- FK order, with all triggers and constraints enabled throughout. No partial
  -- receipt/deletion can commit if any late check or reference prevents deletion.
  DELETE FROM public.appeal_submissions WHERE "decisionId" = ANY(decision_ids);
  DELETE FROM public.appeal_reviews WHERE "decisionId" = ANY(decision_ids);
  DELETE FROM public.decision_notices WHERE "decisionId" = ANY(decision_ids);
  DELETE FROM public.notification_deliveries WHERE id = ANY(delivery_ids);
  DELETE FROM public.notifications WHERE id = ANY(notification_ids);
  DELETE FROM public.outbox_events WHERE id = ANY(event_ids);
  DELETE FROM public.dispute_decisions WHERE id = ANY(decision_ids);
  RETURN QUERY SELECT receipt.id, receipt."occurredAt", false;
END $w02$;

GRANT USAGE ON SCHEMA public TO w02_retention_executor;
GRANT SELECT ON public.users, public.posts, public.swap_items, public.dispute_cases,
  public.case_assignments, public.case_submissions, public.exchange_terms, public.exchange_confirmations,
  public.exchange_obligations, public.dispute_decisions, public.decision_notices, public.appeal_submissions,
  public.appeal_reviews, public.case_evidence, public.stored_objects, public.retention_holds,
  public.audit_events, public.outbox_events, public.notification_deliveries, public.notifications,
  public.legacy_quarantine TO w02_retention_executor;
-- Row-locking SELECT needs UPDATE privilege on at least one column. The role
-- cannot log in or be assumed by an application role, and owns no arbitrary SQL
-- entry point that can update these columns.
GRANT UPDATE (id) ON public.users, public.posts, public.swap_items, public.dispute_cases,
  public.dispute_decisions, public.decision_notices, public.appeal_submissions, public.appeal_reviews,
  public.stored_objects, public.retention_holds, public.outbox_events, public.notification_deliveries,
  public.notifications TO w02_retention_executor;
GRANT DELETE ON public.dispute_decisions, public.decision_notices, public.appeal_submissions,
  public.appeal_reviews, public.outbox_events, public.notification_deliveries, public.notifications TO w02_retention_executor;
GRANT INSERT ON public.audit_events TO w02_retention_executor;
REVOKE ALL ON FUNCTION public.w02_purge_decision_history(text, text, integer) FROM PUBLIC;

-- Ownership transfer that works for a superuser installer (CI/Docker) and for a
-- non-superuser database owner (managed Postgres such as Neon), and ends with
-- the same strict isolation either way.
DO $w02$
DECLARE
  installer_is_super boolean;
  installer name;
  membership record;
BEGIN
  SELECT rolsuper INTO installer_is_super FROM pg_catalog.pg_roles WHERE rolname = current_user;

  IF NOT installer_is_super THEN
    -- A non-superuser may only give an object to a role it can SET ROLE to.
    -- PostgreSQL 16+ records membership options and its automatic creator
    -- grant carries ADMIN only, so grant SET (never INHERIT) explicitly;
    -- PostgreSQL 15 membership always implies SET.
    IF current_setting('server_version_num')::integer >= 160000 THEN
      IF NOT pg_has_role(current_user, 'w02_retention_executor', 'SET') THEN
        EXECUTE format('GRANT w02_retention_executor TO %I WITH SET TRUE, INHERIT FALSE', current_user);
      END IF;
    ELSIF NOT pg_has_role(current_user, 'w02_retention_executor', 'MEMBER') THEN
      EXECUTE format('GRANT w02_retention_executor TO %I', current_user);
    END IF;
  END IF;

  -- A non-superuser may only transfer ownership to a role that may create in
  -- the schema. Grant it for the transfer alone and revoke it immediately.
  GRANT CREATE ON SCHEMA public TO w02_retention_executor;
  ALTER FUNCTION public.w02_purge_decision_history(text, text, integer) OWNER TO w02_retention_executor;
  REVOKE CREATE ON SCHEMA public FROM w02_retention_executor;

  IF NOT installer_is_super THEN
    -- On managed Postgres the installing role is also the application's
    -- runtime role. It receives only the narrow EXECUTE entry point (the W02
    -- design's runtime grant), which cannot be granted once membership in the
    -- owner role is gone; then the transient membership is removed.
    -- The grant is made as the owner (membership has no INHERIT on PG16+).
    installer := current_user;
    EXECUTE 'SET LOCAL ROLE w02_retention_executor';
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION public.w02_purge_decision_history(text, text, integer) TO %I',
      installer);
    EXECUTE format('SET LOCAL ROLE %I', installer);
    EXECUTE format('REVOKE w02_retention_executor FROM %I', installer);
    -- PostgreSQL 16+ may keep a separate grant recorded by another grantor.
    FOR membership IN
      SELECT grantor.rolname AS grantor_name
      FROM pg_catalog.pg_auth_members m
      JOIN pg_catalog.pg_roles target ON target.oid = m.roleid
      JOIN pg_catalog.pg_roles member ON member.oid = m.member
      JOIN pg_catalog.pg_roles grantor ON grantor.oid = m.grantor
      WHERE target.rolname = 'w02_retention_executor' AND member.rolname = current_user
    LOOP
      EXECUTE format('REVOKE w02_retention_executor FROM %I GRANTED BY %I',
        current_user, membership.grantor_name);
    END LOOP;
  END IF;

  -- Final invariant, identical for every installer: the owner role has no
  -- members and no memberships, cannot create in the schema, and keeps all
  -- dangerous attributes off. Otherwise the whole migration rolls back.
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles r
      ON r.oid IN (m.roleid, m.member) WHERE r.rolname = 'w02_retention_executor')
    OR has_schema_privilege('w02_retention_executor', 'public', 'CREATE')
    OR EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'w02_retention_executor'
      AND (rolcanlogin OR rolinherit OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
    OR (SELECT pg_catalog.pg_get_userbyid(p.proowner) FROM pg_catalog.pg_proc p
      WHERE p.oid = 'public.w02_purge_decision_history(text, text, integer)'::regprocedure)
      <> 'w02_retention_executor' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'W02_RETENTION_OWNER_NOT_ISOLATED';
  END IF;
END $w02$;
-- W07/W12: a superuser installation grants EXECUTE only to the authenticated
-- retention job's database role at provisioning. No runtime role is ever a
-- member of w02_retention_executor.

COMMIT;
