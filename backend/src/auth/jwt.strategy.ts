import { Injectable, UnauthorizedException, Optional } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { SessionsService } from './sessions.service';
import {
  isApprovedUserType,
  legacyTransportAllowed,
  requireJwtSecret,
  type AuthenticatedActor,
} from './auth-policy';
import { CURRENT_ACTOR_SELECT } from '../common/projections/user.projections';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
    @Optional() private readonly sessions?: SessionsService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (request: { cookies?: Record<string, string> }) =>
          request?.cookies?.access_token ?? null,
      ]),
      ignoreExpiration: false,
      secretOrKey: requireJwtSecret(config.get<unknown>('JWT_SECRET')),
    });
  }

  async validate(payload: unknown): Promise<AuthenticatedActor> {
    if (
      !payload ||
      typeof payload !== 'object' ||
      !('sub' in payload) ||
      typeof payload.sub !== 'string' ||
      payload.sub.trim().length === 0
    ) {
      throw new UnauthorizedException('AUTH_INVALID_TOKEN');
    }
    // حزمة الحامل تسند معرّفات حرفية فقط: sub وsid وav بلا بيانات خاصة.
    const record = payload as { sub: string; sid?: unknown; av?: unknown };
    const userId = record.sub;
    const sessionId = typeof record.sid === 'string' ? record.sid : undefined;
    const authVersionAtSigning = typeof record.av === 'number' ? record.av : 0;

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: CURRENT_ACTOR_SELECT,
    });
    if (
      !user ||
      user.status !== 'active' ||
      !isApprovedUserType(user.userType)
    ) {
      throw new UnauthorizedException('AUTH_ACCOUNT_UNAVAILABLE');
    }

    if (
      typeof sessionId !== 'string' &&
      !legacyTransportAllowed(user.recordContract)
    ) {
      // ADR-0001: no session-less bypass of the admission wall.
      throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
    }

    if (typeof sessionId === 'string') {
      // جيل الجلسات: الشفرة الحاملة مرتبطة بجلسة حية بمُصدر حرفي.
      if (!this.sessions) {
        // بلا خدمة جلسات (بناء يدوي معزول): فشل مغلق لا ترقية صامتة.
        throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
      }
      const sessionOk = await this.sessions.validateSession(
        sessionId,
        authVersionAtSigning,
      );
      if (!sessionOk) {
        throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
      }
      // جدار الالتحاق (PILOT_SPEC §21): يُطبَّق على حامل الجلسة (PILOT)
      // فقط — الشفرات التراثية (بلا sid) تبقى في مسار الجذر legacy.
      if (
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
        user.authVersion <= 0 ||
        user.authVersion !== authVersionAtSigning
      ) {
        throw new UnauthorizedException('AUTH_ACCOUNT_UNAVAILABLE');
      }
    }

    return {
      id: user.id,
      userId: user.id,
      userType: user.userType,
      status: 'active',
      sessionId,
      recordContract: user.recordContract,
      role: user.role,
      accountStatus: user.accountStatus,
      verificationStatus: user.verificationStatus,
    };
  }
}
