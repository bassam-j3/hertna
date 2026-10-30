import { defineConfig } from 'prisma/config';
import { assertOwnedDatabase } from './owned-db/guard.cjs';

// No dotenv import and no seed/reset/shadow database. This is the sole config
// used by the owned runner; paths are relative to this file.
assertOwnedDatabase();

export default defineConfig({
  schema: '../prisma/schema.prisma',
  migrations: { path: '../prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL! },
});
