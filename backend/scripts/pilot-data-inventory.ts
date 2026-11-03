import { assertOwnedMigrationTarget } from '../test/owned-db/migration-guard.cjs';

/** A dedicated, connected client, already ownership-checked by its caller.
 * Do not pass a pool or a client inside an existing transaction.
 */
export interface PilotInventoryClient {
  query(sql: string): Promise<{ rows: Record<string, unknown>[] }>;
}

// Expanded-schema inventory only: requires 20261102120000_w02_expansion.
// Every result column is an aggregate count. Grouping values stay in PostgreSQL.
const COUNT_QUERIES = {
  legacyRoles: {
    fields: [
      'users',
      'legacyAdmin',
      'otherNoncanonicalRoles',
      'missingCanonicalRole',
      'canonicalRoleMismatch',
    ],
    sql: `SELECT
      COUNT(*) AS "users",
      COUNT(*) FILTER (WHERE "userType" = 'admin') AS "legacyAdmin",
      COUNT(*) FILTER (WHERE "userType" IS NULL OR
        "userType" NOT IN ('user', 'committee', 'super_admin', 'admin')) AS "otherNoncanonicalRoles",
      COUNT(*) FILTER (WHERE "role" IS NULL) AS "missingCanonicalRole",
      COUNT(*) FILTER (WHERE "role" IS NOT NULL AND
        "userType" IS DISTINCT FROM "role"::text) AS "canonicalRoleMismatch"
      FROM public.users`,
  },
  normalizedPhoneCollisions: {
    fields: [
      'missingNormalizedPhone',
      'invalidNormalizedPhone',
      'normalizedCollisionGroups',
      'normalizedCollisionRows',
      'missingDigitCandidate',
      'digitCandidateCollisionGroups',
      'digitCandidateCollisionRows',
    ],
    // ASCII digit stripping is a suspect-collision heuristic, NOT normalization
    // or a proposed mapping. It cannot establish country codes/phone ownership.
    sql: `WITH digit_candidates AS (
      SELECT NULLIF(regexp_replace("phone", '[^0-9]', '', 'g'), '') AS candidate
      FROM public.users
    ), digit_collisions AS (
      SELECT COUNT(*) AS members FROM digit_candidates
      WHERE candidate IS NOT NULL GROUP BY candidate HAVING COUNT(*) > 1
    ), normalized_collisions AS (
      SELECT COUNT(*) AS members FROM public.users
      WHERE "normalizedPhone" IS NOT NULL
      GROUP BY "normalizedPhone" HAVING COUNT(*) > 1
    ) SELECT
      (SELECT COUNT(*) FROM public.users WHERE "normalizedPhone" IS NULL) AS "missingNormalizedPhone",
      (SELECT COUNT(*) FROM public.users WHERE "normalizedPhone" IS NOT NULL
        AND "normalizedPhone" !~ '^[+][1-9][0-9]{7,14}$') AS "invalidNormalizedPhone",
      (SELECT COUNT(*) FROM normalized_collisions) AS "normalizedCollisionGroups",
      COALESCE((SELECT SUM(members) FROM normalized_collisions), 0) AS "normalizedCollisionRows",
      (SELECT COUNT(*) FROM digit_candidates WHERE candidate IS NULL) AS "missingDigitCandidate",
      (SELECT COUNT(*) FROM digit_collisions) AS "digitCandidateCollisionGroups",
      COALESCE((SELECT SUM(members) FROM digit_collisions), 0) AS "digitCandidateCollisionRows"`,
  },
  defaultGeography: {
    fields: [
      'legacyDefaultCityMatches',
      'legacyDefaultNeighborhoodMatches',
      'legacyDefaultPairMatches',
      'unmappedUsers',
      'unmappedPosts',
      'unmappedSwaps',
      'unmappedInitiatives',
      'disabledNeighborhoods',
      'neighborhoodsMissingCentroids',
    ],
    // These are the historical schema defaults, not evidence of residence.
    sql: `SELECT
      (SELECT COUNT(*) FROM public.users WHERE "city" = 'دمشق') AS "legacyDefaultCityMatches",
      (SELECT COUNT(*) FROM public.users WHERE "neighborhood" = 'حي الروضة') AS "legacyDefaultNeighborhoodMatches",
      (SELECT COUNT(*) FROM public.users WHERE "city" = 'دمشق'
        AND "neighborhood" = 'حي الروضة') AS "legacyDefaultPairMatches",
      (SELECT COUNT(*) FROM public.users WHERE "neighborhoodId" IS NULL) AS "unmappedUsers",
      (SELECT COUNT(*) FROM public.posts WHERE "neighborhoodId" IS NULL) AS "unmappedPosts",
      (SELECT COUNT(*) FROM public.swap_items WHERE "neighborhoodId" IS NULL) AS "unmappedSwaps",
      (SELECT COUNT(*) FROM public.community_initiatives WHERE "neighborhoodId" IS NULL) AS "unmappedInitiatives",
      (SELECT COUNT(*) FROM public.neighborhoods WHERE NOT "pilotEnabled") AS "disabledNeighborhoods",
      (SELECT COUNT(*) FROM public.neighborhoods WHERE "centroidLat" IS NULL
        OR "centroidLng" IS NULL) AS "neighborhoodsMissingCentroids"`,
  },
  swaps: {
    fields: [
      'total',
      'missingPostLink',
      'orphanedPost',
      'orphanedRequester',
      'orphanedHelper',
      'requesterPostMismatch',
      'nonRequestPost',
      'selfHelp',
      'duplicateLiveApplicationGroups',
      'duplicateLiveApplicationRows',
      'multipleLiveWinnerRequests',
      'multipleLiveWinnerRows',
    ],
    sql: `WITH live_duplicates AS (
      SELECT COUNT(*) AS members FROM public.swap_items
      WHERE "postId" IS NOT NULL AND "status" IN ('PENDING', 'ACCEPTED', 'ACTIVE')
      GROUP BY "postId", "lenderId" HAVING COUNT(*) > 1
    ), live_winners AS (
      SELECT COUNT(*) AS members FROM public.swap_items
      WHERE "postId" IS NOT NULL AND "status" IN ('ACCEPTED', 'ACTIVE')
      GROUP BY "postId" HAVING COUNT(*) > 1
    ) SELECT
      COUNT(*) AS "total",
      COUNT(*) FILTER (WHERE s."postId" IS NULL) AS "missingPostLink",
      COUNT(*) FILTER (WHERE s."postId" IS NOT NULL AND p.id IS NULL) AS "orphanedPost",
      COUNT(*) FILTER (WHERE requester.id IS NULL) AS "orphanedRequester",
      COUNT(*) FILTER (WHERE helper.id IS NULL) AS "orphanedHelper",
      COUNT(*) FILTER (WHERE p.id IS NOT NULL AND
        p."userId" IS DISTINCT FROM s."borrowerId") AS "requesterPostMismatch",
      COUNT(*) FILTER (WHERE p."type" <> 'REQUEST') AS "nonRequestPost",
      COUNT(*) FILTER (WHERE s."borrowerId" = s."lenderId") AS "selfHelp",
      (SELECT COUNT(*) FROM live_duplicates) AS "duplicateLiveApplicationGroups",
      COALESCE((SELECT SUM(members) FROM live_duplicates), 0) AS "duplicateLiveApplicationRows",
      (SELECT COUNT(*) FROM live_winners) AS "multipleLiveWinnerRequests",
      COALESCE((SELECT SUM(members) FROM live_winners), 0) AS "multipleLiveWinnerRows"
      FROM public.swap_items s
      LEFT JOIN public.posts p ON p.id = s."postId"
      LEFT JOIN public.users requester ON requester.id = s."borrowerId"
      LEFT JOIN public.users helper ON helper.id = s."lenderId"`,
  },
  ratings: {
    fields: [
      'total',
      'missingExchangeLink',
      'orphanedExchange',
      'orphanedAuthor',
      'orphanedTarget',
      'selfRatings',
      'invalidCounterpart',
      'outOfRange',
      'duplicateAuthorExchangeGroups',
      'duplicateAuthorExchangeRows',
      'unverifiedOrIncompleteExchange',
    ],
    sql: `WITH duplicates AS (
      SELECT COUNT(*) AS members FROM public.ratings
      WHERE "swapItemId" IS NOT NULL
      GROUP BY "swapItemId", "authorId" HAVING COUNT(*) > 1
    ) SELECT
      COUNT(*) AS "total",
      COUNT(*) FILTER (WHERE r."swapItemId" IS NULL) AS "missingExchangeLink",
      COUNT(*) FILTER (WHERE r."swapItemId" IS NOT NULL AND s.id IS NULL) AS "orphanedExchange",
      COUNT(*) FILTER (WHERE author.id IS NULL) AS "orphanedAuthor",
      COUNT(*) FILTER (WHERE target.id IS NULL) AS "orphanedTarget",
      COUNT(*) FILTER (WHERE r."authorId" = r."targetUserId") AS "selfRatings",
      COUNT(*) FILTER (WHERE s.id IS NOT NULL AND (
        (r."authorId" = s."borrowerId" AND r."targetUserId" = s."lenderId") OR
        (r."authorId" = s."lenderId" AND r."targetUserId" = s."borrowerId")
      ) IS NOT TRUE) AS "invalidCounterpart",
      COUNT(*) FILTER (WHERE r.rating NOT BETWEEN 1 AND 5) AS "outOfRange",
      (SELECT COUNT(*) FROM duplicates) AS "duplicateAuthorExchangeGroups",
      COALESCE((SELECT SUM(members) FROM duplicates), 0) AS "duplicateAuthorExchangeRows",
      COUNT(*) FILTER (WHERE s.id IS NOT NULL AND (
        s.status <> 'COMPLETED' OR s."legacyFrozen" OR s."recordContract" <> 'PILOT' OR
        s."verifiedCompletedAt" IS NULL OR s."completionRecordedById" IS NULL OR
        s."currentAcceptedTermsId" IS NULL OR
        NULLIF(btrim(s."completionVerificationReference"), '') IS NULL
      )) AS "unverifiedOrIncompleteExchange"
      FROM public.ratings r
      LEFT JOIN public.swap_items s ON s.id = r."swapItemId"
      LEFT JOIN public.users author ON author.id = r."authorId"
      LEFT JOIN public.users target ON target.id = r."targetUserId"`,
  },
  unsafeMediaReferences: {
    fields: [
      'requiringProviderVisibilityReview',
      'avatars',
      'postImages',
      'anonymousPostImages',
      'swapImages',
      'initiativeImages',
      'httpOrHttpsUrls',
      'protocolRelativeUrls',
      'otherSchemes',
      'relativeOrUnclassifiedReferences',
    ],
    // A URL/path alone supplies no provider, durability or visibility proof.
    // All nonblank legacy references need review; no URL is fetched or emitted.
    sql: `WITH references_to_review AS (
      SELECT 'avatar' AS source, avatar AS reference, false AS anonymous FROM public.users
      UNION ALL
      SELECT 'post', image, "isAnonymous" FROM public.posts
      UNION ALL
      SELECT 'swap', image, false FROM public.swap_items
      UNION ALL
      SELECT 'initiative', image, false FROM public.community_initiatives
    ) SELECT
      COUNT(*) AS "requiringProviderVisibilityReview",
      COUNT(*) FILTER (WHERE source = 'avatar') AS "avatars",
      COUNT(*) FILTER (WHERE source = 'post') AS "postImages",
      COUNT(*) FILTER (WHERE source = 'post' AND anonymous) AS "anonymousPostImages",
      COUNT(*) FILTER (WHERE source = 'swap') AS "swapImages",
      COUNT(*) FILTER (WHERE source = 'initiative') AS "initiativeImages",
      COUNT(*) FILTER (WHERE reference ~* '^https?://') AS "httpOrHttpsUrls",
      COUNT(*) FILTER (WHERE reference ~ '^//') AS "protocolRelativeUrls",
      COUNT(*) FILTER (WHERE reference ~ '^[[:alpha:]][[:alnum:]+.-]*:'
        AND reference !~* '^https?://') AS "otherSchemes",
      COUNT(*) FILTER (WHERE reference !~ '^[[:alpha:]][[:alnum:]+.-]*:'
        AND reference !~ '^//') AS "relativeOrUnclassifiedReferences"
      FROM references_to_review WHERE NULLIF(btrim(reference), '') IS NOT NULL`,
  },
  completedUnverified: {
    fields: ['completedSwaps', 'missingTimestamp', 'unverifiedOrQuarantined'],
    sql: `SELECT
      COUNT(*) AS "completedSwaps",
      COUNT(*) FILTER (WHERE "verifiedCompletedAt" IS NULL) AS "missingTimestamp",
      COUNT(*) FILTER (WHERE "legacyFrozen" OR "recordContract" <> 'PILOT' OR
        "verifiedCompletedAt" IS NULL OR "completionRecordedById" IS NULL OR
        "currentAcceptedTermsId" IS NULL OR
        NULLIF(btrim("completionVerificationReference"), '') IS NULL) AS "unverifiedOrQuarantined"
      FROM public.swap_items WHERE status = 'COMPLETED'`,
  },
  initiativeApprovalConflation: {
    fields: [
      'missingModerationState',
      'activeWithoutIndependentApproval',
      'completedWithoutIndependentApproval',
      'rejectedButCompleted',
      'completedWithoutLifecycleEvidence',
    ],
    sql: `WITH initiative_review AS (
      SELECT "status", "moderationStatus", "startedAt", "completedAt", (
        "moderationStatus" = 'APPROVED' AND "reviewerId" IS NOT NULL AND
        "reviewerId" <> "organizerId" AND "reviewedAt" IS NOT NULL AND
        "reviewedRevision" = "materialRevision" AND
        NULLIF(btrim("reviewReference"), '') IS NOT NULL
      ) IS TRUE AS has_independent_approval FROM public.community_initiatives
    ) SELECT
      COUNT(*) FILTER (WHERE "moderationStatus" IS NULL) AS "missingModerationState",
      COUNT(*) FILTER (WHERE status = 'ACTIVE' AND NOT has_independent_approval) AS "activeWithoutIndependentApproval",
      COUNT(*) FILTER (WHERE status = 'COMPLETED' AND NOT has_independent_approval) AS "completedWithoutIndependentApproval",
      COUNT(*) FILTER (WHERE status = 'COMPLETED' AND "moderationStatus" = 'REJECTED') AS "rejectedButCompleted",
      COUNT(*) FILTER (WHERE status = 'COMPLETED' AND
        ("startedAt" IS NULL OR "completedAt" IS NULL)) AS "completedWithoutLifecycleEvidence"
      FROM initiative_review`,
  },
  quarantine: {
    fields: [
      'users',
      'posts',
      'swaps',
      'ratings',
      'initiatives',
      'initiativeParticipants',
      'legacyLedgerRows',
      'legacyOfferPosts',
      'anonymousPostsMissingStructure',
    ],
    sql: `SELECT
      (SELECT COUNT(*) FROM public.users WHERE "recordContract" = 'QUARANTINED') AS "users",
      (SELECT COUNT(*) FROM public.posts WHERE "recordContract" = 'QUARANTINED') AS "posts",
      (SELECT COUNT(*) FROM public.swap_items WHERE "recordContract" = 'QUARANTINED') AS "swaps",
      (SELECT COUNT(*) FROM public.ratings WHERE "recordContract" = 'QUARANTINED') AS "ratings",
      (SELECT COUNT(*) FROM public.community_initiatives WHERE "recordContract" = 'QUARANTINED') AS "initiatives",
      (SELECT COUNT(*) FROM public.initiative_participants WHERE "recordContract" = 'QUARANTINED') AS "initiativeParticipants",
      (SELECT COUNT(*) FROM public.legacy_quarantine) AS "legacyLedgerRows",
      (SELECT COUNT(*) FROM public.posts WHERE type = 'OFFER') AS "legacyOfferPosts",
      (SELECT COUNT(*) FROM public.posts WHERE "isAnonymous" AND (
        "anonymousCategoryCode" IS NULL OR "anonymousNeedCode" IS NULL OR
        "anonymousQuantity" IS NULL)) AS "anonymousPostsMissingStructure"`,
  },
} as const;

export type PilotInventoryCounts = {
  [Category in keyof typeof COUNT_QUERIES]: Record<
    (typeof COUNT_QUERIES)[Category]['fields'][number],
    number
  >;
};

export interface PilotInventory {
  schemaVersion: '20261102120000_w02_expansion';
  readOnly: true;
  phoneCollisionHeuristic: 'ASCII_DIGITS_REVIEW_ONLY';
  defaultGeographyHeuristic: 'LEGACY_DEFAULT_MATCH_REVIEW_ONLY';
  counts: PilotInventoryCounts;
}

function safeCount(value: unknown): number {
  if (
    (typeof value !== 'number' &&
      typeof value !== 'bigint' &&
      typeof value !== 'string') ||
    (typeof value === 'string' && !/^(0|[1-9][0-9]*)$/.test(value))
  ) {
    throw new Error('W02_INVALID_AGGREGATE_COUNT');
  }
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error('W02_INVALID_AGGREGATE_COUNT');
  }
  return count;
}

/** Read expanded legacy and pilot rows in one fresh, consistent snapshot.
 * Counts can overlap; they are review indicators, not approved mappings or
 * verified-success metrics. No row identifiers or raw driver errors escape.
 */
export async function collectPilotInventory(
  client: PilotInventoryClient,
): Promise<PilotInventory> {
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const counts: Record<string, Record<string, number>> = {};
    for (const [category, { fields, sql }] of Object.entries(COUNT_QUERIES)) {
      const { rows } = await client.query(sql);
      if (rows.length !== 1 || !rows[0]) {
        throw new Error('W02_INVALID_AGGREGATE_RESULT');
      }
      // Select only known count fields, never arbitrary driver-returned keys.
      const categoryCounts: Record<string, number> = {};
      for (const field of fields) {
        categoryCounts[field] = safeCount(rows[0][field]);
      }
      counts[category] = categoryCounts;
    }
    await client.query('COMMIT');
    return {
      schemaVersion: '20261102120000_w02_expansion',
      readOnly: true,
      phoneCollisionHeuristic: 'ASCII_DIGITS_REVIEW_ONLY',
      defaultGeographyHeuristic: 'LEGACY_DEFAULT_MATCH_REVIEW_ONLY',
      counts: counts as PilotInventoryCounts,
    };
  } catch {
    try {
      await client.query('ROLLBACK');
    } catch {
      // A broken connection must not expose a secondary raw driver error.
    }
    throw new Error('W02_PILOT_INVENTORY_FAILED');
  }
}

/** Shared CLI boundary. No dotenv, ambient URL override, or write mode. */
export async function runOwnedPilotReport(
  report: (client: PilotInventoryClient) => Promise<unknown>,
): Promise<void> {
  try {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length === 1 && args[0] !== '--dry-run')) {
      throw new Error('W02_UNSUPPORTED_REPORT_MODE');
    }
    const proof = assertOwnedMigrationTarget();
    // Deliberately load the driver only AFTER the owned-target check.
    const { Client } = await import('pg');
    const client = new Client({
      host: '127.0.0.1',
      port: proof.port,
      user: proof.username,
      password: proof.password,
      database: proof.database,
      ssl: false,
      application_name: 'haretna-w02-read-only-report',
      connectionTimeoutMillis: 5000,
      statement_timeout: 30000,
    });
    let connectionFailed = false;
    client.on('error', () => {
      connectionFailed = true;
    });
    let result: unknown;
    try {
      await client.connect();
      result = await report(client);
    } finally {
      await client.end();
    }
    if (connectionFailed) throw new Error('W02_REPORT_CONNECTION_FAILED');
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch {
    process.stderr.write('W02_READ_ONLY_REPORT_FAILED\n');
    process.exitCode = 1;
  }
}

if (require.main === module) {
  void runOwnedPilotReport(collectPilotInventory);
}
