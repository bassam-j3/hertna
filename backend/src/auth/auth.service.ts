import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { isApprovedUserType, legacyTransportAllowed } from './auth-policy';
import {
  OWNER_PROFILE_SELECT,
  ownerProfile,
} from '../common/projections/user.projections';
import { normalizePhone } from '../common/phone';
import { SessionsService } from './sessions.service';

/**
 * حامل الهوية المطلبية (Client Transport)
 *
 * - PRE_AUTH: نقل الجذر التراثي الصريح (رمز بلا جلسة، 15 دقيقة) — هو
 *   المسموح الوحيد بقيود W00/W01: مسار الثقة الجذر ومسار هاتف المالك فقط.
 * - WEB_COOKIE: نقل كوكيز الويب الآمن (جلسة مطلقة 7 أيام، كوكيز HttpOnly).
 * - MOBILE_BEARER: نقل حامل الجوال (جلسة مطلقة 30 يوماً، رمز تحديث متجدد).
 */
export type AuthTransport = 'LEGACY' | 'WEB_COOKIE' | 'MOBILE_BEARER';

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  refreshGeneration: number;
  sessionId: string;
  user: ReturnType<typeof ownerProfile>;
}

/**
 * قراءة فئة العميل من الهيدر الصريح. كل شيء غير صريح يرتد تلقاياً إلى
 * النقل التراثي: لا تخمين، وصمت الأداة لا يرتقي إلى ويب.
 */
export function resolveTransport(
  headers: Record<string, unknown>,
): AuthTransport {
  const value = headers['x-client-class'];
  if (value === 'web') return 'WEB_COOKIE';
  if (value === 'mobile') return 'MOBILE_BEARER';
  return 'LEGACY';
}

@Injectable()
/**
 * خدمة المصادقة (Auth Service)
 *
 * تدير عمليات التسجيل، تسجيل الدخول، إنشاء رموز الوصول قصيرة الأجل
 * وتشفير كلمات المرور. النقل التراثي يعيد شكل العقد الأصلي تماماً؛
 * الويب والجوال يدخلان جهاز الجلسات المطلقة.
 */
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly sessions: SessionsService,
  ) {}

  register(dto: RegisterDto): never {
    void dto;
    throw new BadRequestException('AUTH_REGISTRATION_UNAVAILABLE');
  }

  async login(dto: LoginDto, transport: AuthTransport) {
    // The number may be typed the local way (09…); accounts store +963….
    const phones = [dto.phone, normalizePhone(dto.phone)].filter(
      (value): value is string => typeof value === 'string',
    );
    const user = await this.prisma.user.findFirst({
      where: { phone: { in: phones } },
      select: {
        ...OWNER_PROFILE_SELECT,
        passwordHash: true,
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
      !isApprovedUserType(user.userType)
    ) {
      throw new UnauthorizedException('AUTH_INVALID_CREDENTIALS');
    }

    const isMatch = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('AUTH_INVALID_CREDENTIALS');
    }

    if (transport === 'LEGACY') {
      if (!legacyTransportAllowed(user.recordContract)) {
        // ADR-0001: PILOT accounts (and every account in production) must
        // use an explicit web/mobile client class and a real session.
        throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
      }
      return {
        token: this.legacyToken(user.id),
        user: ownerProfile(user),
      };
    }

    if (user.recordContract !== 'PILOT' || user.legacyFrozen) {
      // الجلسة المطلقة لسلالة التحديث حصراً لحساب الالتحاق الطيار الحالي.
      throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
    }

    // Admission wall: account status, admission, canonical neighborhood,
    // and role (PILOT_SPEC section 21) -- no session for unadmitted/blocked.
    if (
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
      throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
    }

    const session = await this.sessions.createSession(
      user.id,
      user.authVersion ?? 1,
      transport === 'WEB_COOKIE' ? 'WEB_COOKIE' : 'MOBILE_BEARER',
    );
    return { session, user: ownerProfile(user) };
  }

  async rotateRefresh(refreshToken: string) {
    const issued = await this.sessions.rotateRefresh(refreshToken);
    const profile = await this.prisma.user.findUnique({
      where: { id: issued.userId },
      select: OWNER_PROFILE_SELECT,
    });
    if (!profile) {
      throw new UnauthorizedException('AUTH_ACCOUNT_UNAVAILABLE');
    }
    return {
      session: {
        accessToken: issued.accessToken,
        refreshToken: issued.refreshToken,
        refreshGeneration: issued.refreshGeneration,
        sessionId: issued.sessionId,
        familyId: issued.familyId,
        absoluteExpiresAt: issued.absoluteExpiresAt,
      },
      user: ownerProfile(profile),
    };
  }

  /**
   * الخروج برمز وصول: تحقق محلي من الحامل (بلا جلسة: لا شيء يُبطَل)
   * ثم إبطال العائلة إن كان الرمز حاملاً لجلسة.
   */
  async logoutByAccess(accessToken: string): Promise<void> {
    const verified = this.sessions.verifySessionAccessToken(accessToken);
    if (verified) {
      await this.sessions.logoutCurrent(verified.sessionId);
    }
  }

  /** الخروج بسلالة التحديث: يعمل حتى بعد انتهاء كوكي الوصول. */
  async logoutByRefresh(refreshToken: string): Promise<boolean> {
    return this.sessions.revokeByRefresh(refreshToken);
  }

  async logoutAll(userId: string): Promise<{ revokedFamilies: number }> {
    const count = await this.sessions.logoutAll(userId);
    return { revokedFamilies: count };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        ...OWNER_PROFILE_SELECT,
        role: true,
        accountStatus: true,
        admission: true,
        neighborhoodId: true,
        committeeAssignments: {
          where: { revokedAt: null },
          select: { neighborhoodId: true, grantPurpose: true, grantedAt: true },
        },
        _count: {
          select: { posts: true, givenRatings: true, receivedRatings: true },
        },
      },
    });

    if (
      !user ||
      user.status !== 'active' ||
      !isApprovedUserType(user.userType)
    ) {
      throw new UnauthorizedException('AUTH_ACCOUNT_UNAVAILABLE');
    }

    const assignments = user.committeeAssignments ?? [];
    return {
      ...ownerProfile(user),
      role: user.role,
      accountStatus: user.accountStatus,
      admission: user.admission,
      neighborhoodId: user.neighborhoodId,
      capabilities: {
        role: user.role,
        isSuperAdmin: user.role === 'super_admin',
        isCommittee: user.role === 'committee',
        committeeNeighborhoodIds: assignments.map((a) => a.neighborhoodId),
      },
      committeeAssignments: assignments,
      _count: user._count,
    };
  }

  /**
   * الرمز التراثي: هوية فقط، 15 دقيقة، بلا جلسة. هذا هو مسار الجذر
   * الوحيد المصرّح به في قاعدة W00/W01 ولا يوسَّع من دون وعي W05.
   */
  legacyTokenFor(userId: string): string {
    return this.jwtService.sign({ sub: userId });
  }

  private legacyToken(userId: string): string {
    return this.legacyTokenFor(userId);
  }
}
