/**
 * Controlled Super Admin bootstrap for the Haretna pilot.
 *
 * Safety properties:
 *  - refuses to run without PILOT_BOOTSTRAP_CONFIRM=YES;
 *  - never accepts a password from argv or the repository;
 *  - reads the password from a protected file or piped stdin only;
 *  - refuses to overwrite an existing non-super-admin account;
 *  - refuses to create a second Super Admin without an explicit rotate flag;
 *  - records a redacted audit event and prints no credential or full phone.
 *
 * Usage (from backend/):
 *   PILOT_BOOTSTRAP_CONFIRM=YES \
 *   PILOT_SUPER_ADMIN_PHONE=+963XXXXXXXXX \
 *   PILOT_SUPER_ADMIN_PASSWORD_FILE=/run/secrets/pilot_super_admin_password \
 *   npx ts-node scripts/pilot-bootstrap-super-admin.ts
 */
import { config } from 'dotenv';
config({ quiet: true });

import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';

const DAY_MS = 24 * 60 * 60 * 1000;
const BCRYPT_ROUNDS = 12;

function fail(code: string): never {
  throw new Error(code);
}

function normalizePhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let text = value.trim();
  const arabic = '٠١٢٣٤٥٦٧٨٩';
  const persian = '۰۱۲۳۴۵۶۷۸۹';
  text = text.replace(/[٠-٩]/g, (d) => String(arabic.indexOf(d)));
  text = text.replace(/[۰-۹]/g, (d) => String(persian.indexOf(d)));
  text = text.replace(/[\s\-().]/g, '');
  if (text.startsWith('00')) text = '+' + text.slice(2);
  if (!text.startsWith('+') && /^\d{8,15}$/.test(text)) text = '+' + text;
  return /^\+[1-9]\d{7,14}$/.test(text) ? text : null;
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

async function readPassword(): Promise<string> {
  const file = process.env.PILOT_SUPER_ADMIN_PASSWORD_FILE;
  if (file) {
    return (await fs.readFile(file, 'utf8')).trim();
  }
  if (process.stdin.isTTY) {
    fail('PILOT_SUPER_ADMIN_PASSWORD_FILE_REQUIRED');
  }
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8').trim();
}

async function main(): Promise<void> {
  if (process.env.PILOT_BOOTSTRAP_CONFIRM !== 'YES') {
    fail('PILOT_BOOTSTRAP_CONFIRM_REQUIRED');
  }
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.PILOT_BOOTSTRAP_ALLOW_PRODUCTION !== 'YES'
  ) {
    fail('PILOT_BOOTSTRAP_PRODUCTION_FLAG_REQUIRED');
  }

  const phone = normalizePhone(process.env.PILOT_SUPER_ADMIN_PHONE);
  if (!phone) fail('PILOT_SUPER_ADMIN_PHONE_INVALID');

  const password = await readPassword();
  if (password.length < 12) fail('PILOT_SUPER_ADMIN_PASSWORD_TOO_SHORT');
  if (password.length > 200) fail('PILOT_SUPER_ADMIN_PASSWORD_TOO_LONG');

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) fail('DATABASE_URL_REQUIRED');

  const pool = new Pool({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    const rotate = process.env.PILOT_BOOTSTRAP_ROTATE === 'YES';
    const existingByPhone = await prisma.user.findFirst({
      where: { OR: [{ phone }, { normalizedPhone: phone }] },
      select: { id: true, role: true, userType: true },
    });

    if (
      existingByPhone &&
      existingByPhone.role !== 'super_admin' &&
      existingByPhone.userType !== 'super_admin'
    ) {
      fail('PILOT_BOOTSTRAP_EXISTING_ACCOUNT_REFUSED');
    }

    const existingSuperAdmins = await prisma.user.count({
      where: { OR: [{ role: 'super_admin' }, { userType: 'super_admin' }] },
    });
    if (existingSuperAdmins > 0 && !rotate) {
      fail('PILOT_BOOTSTRAP_SUPER_ADMIN_ALREADY_EXISTS');
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const now = new Date();

    const user = await prisma.user.upsert({
      where: { phone },
      update: {
        passwordHash,
        normalizedPhone: phone,
        role: 'super_admin',
        userType: 'super_admin',
        accountStatus: 'ACTIVE',
        status: 'active',
        admission: 'ADMITTED',
        admittedAt: now,
        phoneVerifiedAt: now,
        recordContract: 'PILOT',
        authVersion: { increment: 1 },
        identityVersion: { increment: 1 },
        phoneVersion: { increment: 1 },
      },
      create: {
        phone,
        normalizedPhone: phone,
        passwordHash,
        name: 'Pilot Super Admin',
        role: 'super_admin',
        userType: 'super_admin',
        accountStatus: 'ACTIVE',
        status: 'active',
        admission: 'ADMITTED',
        admittedAt: now,
        phoneVerifiedAt: now,
        recordContract: 'PILOT',
        authVersion: 1,
        identityVersion: 1,
        phoneVersion: 1,
      },
      select: { id: true },
    });

    await prisma.auditEvent.create({
      data: {
        // The operator is the actor, not the account being created. Keep the
        // actor redacted instead of claiming the new admin acted on itself.
        actorId: null,
        actorReferenceHash: sha256('system:pilot-bootstrap'),
        purpose: 'ADMINISTRATION',
        subjectType: 'User',
        subjectReferenceHash: sha256(user.id),
        resultCode: 'SUPER_ADMIN_BOOTSTRAPPED',
        safeMetadata: {
          channel: 'offline-bootstrap',
          rotated: Boolean(existingByPhone),
        },
        retainUntil: new Date(now.getTime() + 180 * DAY_MS),
      },
    });

    const masked = `${phone.slice(0, 3)}***${phone.slice(-2)}`;
    process.stdout.write(
      `SUPER_ADMIN_BOOTSTRAPPED id=${user.id} phone=${masked}\n`,
    );
  } finally {
    await prisma.$disconnect();
    await pool.end().catch(() => undefined);
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : '';
  const code = /^[A-Z0-9_]+$/.test(message) ? message : 'BOOTSTRAP_FAILED';
  process.stderr.write(`${code}\n`);
  process.exitCode = 1;
});
