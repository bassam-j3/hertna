/**
 * Adds the four-city reference neighborhoods to a database in use and corrects
 * the names and centres of those already there. It never deletes or disables
 * anything and touches no account, request or exchange, so it can be repeated.
 *
 * Usage (from backend/):
 *   DIRECT_DATABASE_URL='<Neon direct connection string>' npm run sync:neighborhoods
 *
 * A URL set in the shell always wins over the ones in backend/.env, and the
 * target host is printed before anything is written.
 */
import { config } from 'dotenv';
const fromEnvironment = () =>
  process.env.DIRECT_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();
const shellUrl = fromEnvironment();
config({ quiet: true });

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { syncReferenceNeighborhoods } from '../src/neighborhoods/reference-neighborhoods';

async function main() {
  const connectionString = shellUrl || fromEnvironment();
  if (!connectionString) throw new Error('DATABASE_URL_REQUIRED');
  const { hostname, pathname } = new URL(connectionString);
  process.stdout.write(`TARGET ${hostname}${pathname}\n`);
  const pool = new Pool({ connectionString, max: 1 });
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
