import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

export const ACCESS_TTL_MS = 15 * 60 * 1000;
export const WEB_ABSOLUTE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MOBILE_ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * خدمة الجلسات (Sessions Service)
 *
 * تدير جلسات الأجهزة المطلقة: رموز وصول قصيرة الأجل (15 دقيقة)، وجلسات
 * ويب مطلقة 7 أيام / جلسات تطبيق مطلقة 30 يوماً، وسلالة رموز التحديث
 * المتجددة المُجزأة (hashed rotating refresh lineage) مع الإبطال الذري
 * لعائلة الجلسة عند أي إعادة استخدام.
 */
@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private secret(): string {
    const value = this.config.get<unknown>('JWT_SECRET');
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new Error('JWT_SECRET_REQUIRED');
    }
    return value;
  }

  private refreshHash(secret: string): string {
    return crypto.createHash('sha256').update(secret).digest('hex');
  }

  private signAccessToken(
    userId: string,
    sessionId: string,
    authVersion: number,
  ): string {
    // حامل الهوية فقط: معرّفات بلا بيانات خاصة، ومدة 15 دقيقة.
    const header = Buffer.from(
      JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
    ).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: userId,
        sid: sessionId,
        av: authVersion,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor((Date.now() + ACCESS_TTL_MS) / 1000),
      }),
    ).toString('base64url');
    const signature = crypto
      .createHmac('sha256', this.secret())
      .update(`${header}.${payload}`)
      .digest('base64url');
    return `${header}.${payload}.${signature}`;
  }

  verifySessionAccessToken(
    token: string,
  ): { userId: string; sessionId: string; authVersion: number } | null {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, payload, signature] = parts;
    const expected = crypto
      .createHmac('sha256', this.secret())
      .update(`${header}.${payload}`)
      .digest('base64url');
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    let decoded: unknown;
    try {
      decoded = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as Record<string, unknown>;
    } catch {
      return null;
    }
    const record = decoded as {
      sub?: unknown;
      sid?: unknown;
      exp?: unknown;
      av?: unknown;
    };
    if (typeof record.sub !== 'string' || typeof record.sid !== 'string') {
      return null;
    }
    if (typeof record.exp !== 'number' || record.exp * 1000 < Date.now()) {
      return null;
    }
    return {
      userId: record.sub,
      sessionId: record.sid,
      authVersion: typeof record.av === 'number' ? record.av : 0,
    };
  }

  static refreshSecret(): string {
    return crypto.randomBytes(48).toString('base64url');
  }

  static parseRefreshToken(
    token: string,
  ): { sessionId: string; generation: number; secret: string } | null {
    const segments = token.split('.');
    if (segments.length !== 3) return null;
    const [sessionId, generationText, secret] = segments;
    const generation = Number(generationText);
    if (
      sessionId.length === 0 ||
      secret.length === 0 ||
      !Number.isInteger(generation) ||
      generation < 0
    ) {
      return null;
    }
    return { sessionId, generation, secret };
  }

  async createSession(
    userId: string,
    authVersion: number,
    transport: 'WEB_COOKIE' | 'MOBILE_BEARER',
  ): Promise<IssuedSession> {
    const isWeb = transport === 'WEB_COOKIE';
    const absoluteExpiresAt = new Date(
      Date.now() + (isWeb ? WEB_ABSOLUTE_TTL_MS : MOBILE_ABSOLUTE_TTL_MS),
    );
    // مرساة CSRF للجلسة يصدرها الخادم وتُخزَّن مجزأةً (64 hex حرفياً
    // في قيد W02)، والكوكي المقروء يحمل الرمز نفسه للعميل.
    const csrfToken = isWeb
      ? crypto.randomBytes(32).toString('base64url')
      : null;

    const session = await this.prisma.authSession.create({
      data: {
        userId,
        transport,
        clientClass: isWeb ? 'WEB' : 'MOBILE',
        authVersion,
        absoluteExpiresAt,
        csrfTokenHash: csrfToken === null ? null : this.refreshHash(csrfToken),
      },
    });

    const refreshSecret = SessionsService.refreshSecret();
    await this.prisma.refreshCredential.create({
      data: {
        sessionId: session.id,
        secretHash: this.refreshHash(refreshSecret),
        // الجيل الصفرى هي البذور: بلا أب، وما بعدها تُسقَط من أبيها
        // حصراً حسب قيد w02_refresh_hash_generation.
        generation: 0,
        expiresAt: absoluteExpiresAt,
      },
    });

    return {
      accessToken: this.signAccessToken(userId, session.id, authVersion),
      refreshToken: `${session.id}.0.${refreshSecret}`,
      refreshGeneration: 0,
      sessionId: session.id,
      familyId: session.familyId,
      absoluteExpiresAt,
      csrfToken,
    };
  }

  async rotateRefresh(
    refreshToken: string,
  ): Promise<IssuedSession & { userId: string }> {
    const parsed = SessionsService.parseRefreshToken(refreshToken);
    if (!parsed) {
      throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
    }

    const secretHash = this.refreshHash(parsed.secret);
    const found = await this.prisma.refreshCredential.findUnique({
      where: { secretHash },
    });
    if (
      !found ||
      found.sessionId !== parsed.sessionId ||
      found.generation !== parsed.generation
    ) {
      // نَقلُ سِجِلٍّ مجهول: لا يمكن تحديد العائلة، فلا يوجد ما يُبطَل.
      throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
    }

    const session = await this.prisma.authSession.findUnique({
      where: { id: found.sessionId },
    });
    if (session?.revokedAt) {
      throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
    }
    if (found.revokedAt) {
      throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
    }
    if (found.consumedAt) {
      // إعادة استخدام سِجِلٍ مستهلَك: خطف السلالة. إبطال العائلة ذرياً.
      if (session) {
        await this.revokeFamily(session.familyId, 'W03_REFRESH_REUSE_DETECTED');
      }
      throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
    }
    if (!session) {
      throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
    }
    if (session.absoluteExpiresAt.getTime() < Date.now()) {
      await this.revokeFamily(session.familyId, 'W03_SESSION_ABSOLUTE_EXPIRED');
      throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
    }
    if (found.expiresAt.getTime() < Date.now()) {
      await this.revokeFamily(
        session.familyId,
        'W03_REFRESH_GENERATION_EXPIRED',
      );
      throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
    }

    // المستخدم الحالي مسيطر: الشفرة تُقبل فقط مع حساب نشط current معتمد.
    const user = await this.prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        status: true,
        userType: true,
        authVersion: true,
        recordContract: true,
        legacyFrozen: true,
        accountStatus: true,
        admission: true,
        neighborhoodId: true,
        role: true,
      },
    });
    if (
      !user ||
      user.status !== 'active' ||
      (user.userType !== 'user' &&
        user.userType !== 'committee' &&
        user.userType !== 'super_admin') ||
      user.recordContract !== 'PILOT' ||
      user.legacyFrozen ||
      user.accountStatus !== 'ACTIVE' ||
      user.admission === null ||
      user.admission === 'REVOKED' ||
      user.neighborhoodId === null ||
      (user.role !== 'user' &&
        user.role !== 'committee' &&
        user.role !== 'super_admin') ||
      typeof user.authVersion !== 'number' ||
      user.authVersion <= 0
    ) {
      await this.revokeFamily(session.familyId, 'W03_ACCOUNT_UNAVAILABLE');
      throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
    }

    const nextGeneration = parsed.generation + 1;
    const nextSecret = SessionsService.refreshSecret();
    const nextExpiresAt = session.absoluteExpiresAt;

    const issuedGeneration = await this.prisma.$transaction(async (tx) => {
      // استهلاك ذري: عدّاد التحديث يضمن خروج عدّاء واحد فقط من الشوط.
      const consumed = await tx.refreshCredential.updateMany({
        where: {
          id: found.id,
          consumedAt: null,
          revokedAt: null,
        },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) {
        // خسر السباق: الآخر دار. إنها إعادة استخدام. The family is revoked
        // AFTER this transaction ends: revoking on another connection while
        // this transaction still holds the row lock it took while waiting
        // for the winner would deadlock until the transaction timeout.
        return null;
      }
      const generated = await tx.refreshCredential.create({
        data: {
          sessionId: session.id,
          secretHash: this.refreshHash(nextSecret),
          generation: nextGeneration,
          parentId: found.id,
          expiresAt: nextExpiresAt,
        },
      });
      await tx.authSession.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date() },
      });
      return generated.generation;
    });
    if (issuedGeneration === null) {
      await this.revokeFamily(session.familyId, 'W03_REFRESH_RACE_LOST');
      throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
    }

    return {
      accessToken: this.signAccessToken(
        session.userId,
        session.id,
        session.authVersion,
      ),
      refreshToken: `${session.id}.${issuedGeneration}.${nextSecret}`,
      refreshGeneration: issuedGeneration,
      sessionId: session.id,
      familyId: session.familyId,
      absoluteExpiresAt: nextExpiresAt,
      // تجديد العائلة لا يعيد إصدار مرساة CSRF؛ كوكي الجلسة الحقي يظل
      // صالحاً لمرساة الجلسة المخزنة كما هي.
      csrfToken: null,
      userId: session.userId,
    };
  }

  async revokeFamily(familyId: string, reason: string): Promise<void> {
    const sessions = await this.prisma.authSession.findMany({
      where: { familyId },
      select: { id: true },
    });
    await this.prisma.$transaction([
      this.prisma.authSession.updateMany({
        where: { familyId, revokedAt: null },
        data: { revokedAt: new Date(), revocationReason: reason },
      }),
      this.prisma.refreshCredential.updateMany({
        where: {
          sessionId: { in: sessions.map((s) => s.id) },
          revokedAt: null,
        },
        data: { revokedAt: new Date(), revocationReason: reason },
      }),
    ]);
  }

  async logoutCurrent(
    sessionId: string,
    reason = 'W03_LOGOUT_CURRENT',
  ): Promise<void> {
    const session = await this.prisma.authSession.findUnique({
      where: { id: sessionId },
      select: { familyId: true },
    });
    if (!session) return;
    await this.revokeFamily(session.familyId, reason);
  }

  /**
   * إبطال بسلالة التحديث حصراً: الخروج من جهاز لا يزال يملك كوكي التحديث
   * حتى لو انتهت صلاحية كوكي الوصول (15 دقيقة). السجل يُتحقق منه
   * ويُبطَل كعائلة كاملة؛ السجل المجهول أو المستهلَك أو المُبطل لا
   * يفتح باباً — يمر الخروج بلا إبطال (لا يُخترق جدار بأي حال).
   */
  async revokeByRefresh(refreshToken: string): Promise<boolean> {
    const parsed = SessionsService.parseRefreshToken(refreshToken);
    if (!parsed) return false;
    const found = await this.prisma.refreshCredential.findUnique({
      where: { secretHash: this.refreshHash(parsed.secret) },
    });
    if (
      !found ||
      found.sessionId !== parsed.sessionId ||
      found.generation !== parsed.generation ||
      found.consumedAt ||
      found.revokedAt
    ) {
      return false;
    }
    const session = await this.prisma.authSession.findUnique({
      where: { id: found.sessionId },
    });
    if (
      !session ||
      session.revokedAt ||
      session.absoluteExpiresAt.getTime() < Date.now()
    ) {
      return false;
    }
    await this.revokeFamily(session.familyId, 'W03_LOGOUT_CURRENT');
    return true;
  }

  async logoutAll(userId: string, reason = 'W03_LOGOUT_ALL'): Promise<number> {
    const sessions = await this.prisma.authSession.findMany({
      where: { userId, revokedAt: null },
      select: { familyId: true },
    });
    const familyIds = [...new Set(sessions.map((s) => s.familyId))];
    for (const familyId of familyIds) {
      await this.revokeFamily(familyId, reason);
    }
    return familyIds.length;
  }

  async validateSession(
    sessionId: string,
    authVersion: number,
  ): Promise<boolean> {
    const session = await this.prisma.authSession.findUnique({
      where: { id: sessionId },
    });
    if (!session || session.revokedAt) return false;
    if (session.absoluteExpiresAt.getTime() < Date.now()) {
      await this.revokeFamily(session.familyId, 'W03_SESSION_ABSOLUTE_EXPIRED');
      return false;
    }
    if (session.authVersion !== authVersion) return false;
    return true;
  }
}

export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  refreshGeneration: number;
  sessionId: string;
  familyId: string;
  absoluteExpiresAt: Date;
  /** يُصدر للويب حصراً ويُخزن مجزآت في الجلسة؛ للجوال قيمته null. */
  csrfToken: string | null;
}
