const { assertOwnedDatabase } = require('./guard.cjs');
const { installOwnedPools, closeOwnedPools } = require('./pools.cjs');
assertOwnedDatabase();
installOwnedPools();
console.log = () => {};
console.info = () => {};
console.warn = () => {};
console.error = () => {};
require('ts-node/register/transpile-only');

if (process.argv[3] === 'blank') process.env.JWT_SECRET = '   ';
else delete process.env.JWT_SECRET;

async function main() {
  let app;
  let prisma;
  try {
    const { Logger } = require('@nestjs/common');
    Logger.overrideLogger(false);
    if (process.argv[2] === 'strategy') {
      const { PrismaService } = require('../../src/prisma/prisma.service.ts');
      const { ConfigService } = require('@nestjs/config');
      const { JwtStrategy } = require('../../src/auth/jwt.strategy.ts');
      prisma = new PrismaService();
      new JwtStrategy(prisma, new ConfigService());
    } else {
      const { NestFactory } = require('@nestjs/core');
      const { AppModule } = require('../../src/app.module.ts');
      const { PrismaService } = require('../../src/prisma/prisma.service.ts');
      app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
      prisma = app.get(PrismaService);
      await app.init();
    }
    process.exitCode = 2; // Unsafe: missing/blank signing config was accepted.
  } catch (error) {
    // Only the explicit configuration refusal counts, not unrelated startup errors.
    process.exitCode = error?.code === 'JWT_SECRET_REQUIRED' ||
      error?.message === 'JWT_SECRET_REQUIRED' ? 0 : 3;
  } finally {
    try { await app?.close(); await prisma?.$disconnect(); }
    finally { await closeOwnedPools(); }
  }
}
void main();
