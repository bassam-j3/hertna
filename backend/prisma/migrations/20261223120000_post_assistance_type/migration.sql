-- A46: the requester states which help they need when creating the request, and
-- the exchange terms inherit it. Additive and nullable: requests written before
-- this column keep NULL ("not stated"), so nothing is claimed on their behalf.
ALTER TABLE "posts" ADD COLUMN "assistanceType" "AssistanceKind";
