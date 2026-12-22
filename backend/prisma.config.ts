import "dotenv/config";
import { defineConfig, env } from "prisma/config";

/**
 * Production migrations must use the direct (unpooled) Neon endpoint; a
 * silent fallback to the pooled URL would run DDL through PgBouncer.
 */
function migrationUrl(): string {
  const direct = process.env.DIRECT_DATABASE_URL?.trim();
  if (direct) return direct;
  if (process.env.NODE_ENV === "production") {
    throw new Error("DIRECT_DATABASE_URL_REQUIRED_IN_PRODUCTION");
  }
  return env("DATABASE_URL");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    // W14 demo seed: manual, laptop-only, triple-guarded (see seed.ts).
    seed: 'ts-node seed.ts',
  },
  datasource: {
    // Migrations (DDL, roles, SECURITY DEFINER functions) must not run through
    // PgBouncer: use Neon's direct endpoint when provided. Runtime uses the
    // pooled DATABASE_URL (src/prisma/prisma.service.ts).
    url: migrationUrl(),
  },
});
