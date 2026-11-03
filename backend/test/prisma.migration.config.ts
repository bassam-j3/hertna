import { defineConfig } from 'prisma/config';
import { assertOwnedMigrationTargets } from './owned-db/migration-guard.cjs';

// Create-only alone needs a shadow. Both disposable containers are re-proven
// while loading this explicit config; never use ordinary dotenv or an implicit
// database created with a discovered user's privileges.
assertOwnedMigrationTargets();

export default defineConfig({
  schema: '../prisma/schema.prisma',
  migrations: { path: '../prisma/migrations' },
  datasource: {
    url: process.env.DATABASE_URL!,
    shadowDatabaseUrl: process.env.HARETNA_W02_SHADOW_URL!,
  },
});
