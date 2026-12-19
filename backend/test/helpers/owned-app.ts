import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Server } from 'node:http';
import type { PrismaService } from '../../src/prisma/prisma.service';
import type { Clock } from '../../src/common/clock.service';
import { assertOwnedDatabase } from '../owned-db/guard.cjs';
import { installOwnedPools, closeOwnedPools } from '../owned-db/pools.cjs';
import { TestStorage } from './test-adapters';

export interface OwnedApp {
  app: INestApplication<Server>;
  prisma: PrismaService;
  storage: TestStorage;
  apiUrl: string;
  close(): Promise<void>;
}

export interface OwnedAppOptions {
  /** Replaces the global production clock for historical-time scenarios. */
  clock?: Clock;
}

export async function createOwnedApp(
  options: OwnedAppOptions = {},
): Promise<OwnedApp> {
  // Both the Jest preloader and this public setup seam re-prove ownership before
  // runtime application/Prisma imports. No ordinary .env is loaded in tests.
  assertOwnedDatabase();
  installOwnedPools();
  const { Test } = await import('@nestjs/testing');
  const { ValidationPipe, Logger } = await import('@nestjs/common');
  const { AppModule } = await import('../../src/app.module');
  const { PrismaService } = await import('../../src/prisma/prisma.service');
  const { AllExceptionsFilter } =
    await import('../../src/http-exception.filter');
  const { StorageService } =
    await import('../../src/upload/storage/storage.interface');
  const { LocalStorageService } =
    await import('../../src/upload/storage/local-storage.service');
  const { SupabaseStorageService } =
    await import('../../src/upload/storage/supabase-storage.service');
  const { applyHttpHardening } =
    await import('../../src/security/http-hardening');
  Logger.overrideLogger(false);
  const storage = new TestStorage();
  let app: INestApplication<Server> | undefined;
  let prisma: PrismaService | undefined;
  const close = async () => {
    try {
      await app?.close();
    } finally {
      try {
        await prisma?.$disconnect();
      } finally {
        await closeOwnedPools();
        storage.clear();
      }
    }
  };
  try {
    // Storage-only adapters; controllers, UploadService, validation, Prisma,
    // Passport, JwtAuthGuard, and current actor resolution remain real.
    const builder = Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StorageService)
      .useValue(storage)
      .overrideProvider(LocalStorageService)
      .useValue(storage)
      .overrideProvider(SupabaseStorageService)
      .useValue(storage);
    if (options.clock) {
      const { ClockService } = await import('../../src/common/clock.service');
      builder.overrideProvider(ClockService).useValue(options.clock);
    }
    const module = await builder.compile();
    const nestApp = module.createNestApplication<NestExpressApplication>({
      logger: false,
      bodyParser: false,
    });
    applyHttpHardening(nestApp);
    app = nestApp;
    const appPrisma = app.get(PrismaService);
    prisma = appPrisma;
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    app.setGlobalPrefix('api');
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    if (!address || typeof address === 'string')
      throw new Error('W00_API_BINDING_FAILED');
    return {
      app,
      prisma: appPrisma,
      storage,
      apiUrl: `http://127.0.0.1:${address.port}/api`,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
