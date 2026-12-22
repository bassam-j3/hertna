---
status: accepted
---

# All files live in private R2 buckets, are read only through the API, and storage fails closed

Supabase is removed. Public and private files go to two Cloudflare R2 buckets (`haretna-public`, `haretna-private`), both with public access disabled, and every read goes through the API (`GET /api/media/:id`, dispute evidence endpoints) so authorization and `Cache-Control: no-store` on evidence stay enforced. We rejected presigned URLs and `r2.dev` public URLs because they bypass the API's per-request authorization and can be cached outside our control. Production has no local fallback: Render's free tier has no persistent disk, and a fallback write there would be lost while reporting success (PILOT_SPEC §8 forbids false success).

## Consequences

- A purge counts as done only after `DeleteObject` succeeds and `HeadObject` returns 404 for every variant; otherwise it stays `PENDING`. R2's delete succeeds even for missing keys, so the 404 check is what makes deletion receipts trustworthy.
- `StorageProvider` gains `S3` in an additive migration (`w14_s3_provider`); R2 objects are never recorded as `SUPABASE`.
- `LocalStorageService` remains for development and CI only; the R2 adapter is tested in CI against MinIO.
