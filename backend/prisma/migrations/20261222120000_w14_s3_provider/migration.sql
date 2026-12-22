-- W14 (ADR-0003): additive only. Records objects stored in Cloudflare R2
-- (S3 API). Existing SUPABASE/LOCAL values are kept for history.
ALTER TYPE "StorageProvider" ADD VALUE IF NOT EXISTS 'S3';
