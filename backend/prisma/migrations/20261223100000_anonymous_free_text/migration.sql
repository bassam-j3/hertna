-- A42: an anonymous request may carry its author's own title and description.
-- Two anonymous shapes are valid: the original structured one (controlled codes,
-- empty text) and the free-text one (no codes, a non-blank title). Neither may
-- hold a photo, tags, a location string or coordinates. Every other clause is
-- copied from 20261102120000_w02_expansion. This only relaxes the check, so
-- every existing row stays valid.
BEGIN;
ALTER TABLE "posts" DROP CONSTRAINT "w02_post_pilot_contract";
ALTER TABLE "posts" ADD CONSTRAINT "w02_post_pilot_contract" CHECK ("recordContract" <> 'PILOT' OR (
  "neighborhoodId" IS NOT NULL AND "availability" IS NOT NULL AND ("version" > 0) IS TRUE AND
  ("availability" <> 'ARCHIVED' OR "archivedAt" IS NOT NULL) AND
  ("availability" <> 'MATCHED' OR "matchedSwapId" IS NOT NULL) AND
  (NOT "isAnonymous" OR (
    (("anonymousCategoryCode" IS NOT NULL AND "anonymousNeedCode" IS NOT NULL AND ("anonymousQuantity" > 0) IS TRUE AND
      "title" = '' AND "description" = '') OR
     ("anonymousCategoryCode" IS NULL AND "anonymousNeedCode" IS NULL AND "anonymousQuantity" IS NULL AND
      length(btrim("title")) > 0)) AND
    "location" = '' AND "image" IS NULL AND cardinality("tags") = 0 AND "lat" IS NULL AND "lng" IS NULL))
) IS TRUE);
COMMIT;
