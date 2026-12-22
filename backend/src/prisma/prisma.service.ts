import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    // Runtime uses DATABASE_URL (Neon: the pooled `-pooler` endpoint). All
    // work runs in transactions without session state, which PgBouncer's
    // transaction mode supports. Keep the client pool small on the free tier.
    const connectionString = process.env.DATABASE_URL;
    const parsedMax = Number(process.env.DATABASE_POOL_MAX ?? 5);
    const max = Number.isInteger(parsedMax) && parsedMax > 0 ? parsedMax : 5;
    const pool = new Pool({ connectionString, max });
    const adapter = new PrismaPg(pool);
    super({ adapter });
  }

  async onModuleInit() {
    await this.$connect();
  }
}
