import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { databasePoolMax, transactionOptions } from './database-options';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    // Runtime uses DATABASE_URL (Neon: the pooled `-pooler` endpoint). All
    // work runs in transactions without session state, which PgBouncer's
    // transaction mode supports. Keep the client pool small on the free tier.
    const connectionString = process.env.DATABASE_URL;
    const pool = new Pool({ connectionString, max: databasePoolMax() });
    const adapter = new PrismaPg(pool);
    // Neon cold wake can exceed Prisma's default maxWait (2s) / timeout (5s);
    // overridable with DATABASE_TX_MAX_WAIT_MS / DATABASE_TX_TIMEOUT_MS.
    super({ adapter, transactionOptions: transactionOptions() });
  }

  async onModuleInit() {
    await this.$connect();
  }
}
