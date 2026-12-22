import "dotenv/config";
import { defineConfig, env } from "prisma/config";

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
    url: process.env.DIRECT_DATABASE_URL?.trim() || env("DATABASE_URL"),
  },
});
