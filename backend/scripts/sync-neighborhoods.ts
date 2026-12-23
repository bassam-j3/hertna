/**
 * Adds the four-city reference neighborhoods to a database in use and corrects
 * the names and centres of those already there. It never deletes or disables
 * anything and touches no account, request or exchange, so it can be repeated.
 *
 * Usage (from backend/):
 *   DATABASE_URL='<Neon direct connection string>' \
 *   npx ts-node scripts/sync-neighborhoods.ts
 */
import { config } from 'dotenv';
config({ quiet: true });

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { syncReferenceNeighborhoods } from '../src/neighborhoods/reference-neighborhoods';

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL_REQUIRED');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    const result = await syncReferenceNeighborhoods(prisma);
    process.stdout.write(
      `NEIGHBORHOODS_SYNCED created=${result.created} updated=${result.updated} unchanged=${result.unchanged}\n`,
    );
  } finally {
    await prisma.$disconnect();
    await pool.end().catch(() => undefined);
  }
}

main().catch((error: unknown) => {
  const lines = (error instanceof Error ? error.message : String(error))
    .split('\n')
    .map((part) => part.trim())
    .filter(Boolean);
  process.stderr.write(`${(lines.at(-1) ?? 'SYNC_FAILED').slice(0, 300)}\n`);
  process.exitCode = 1;
});
