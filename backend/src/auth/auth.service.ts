import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { isApprovedUserType } from './auth-policy';
import {
  OWNER_PROFILE_SELECT,
  ownerProfile,
} from '../common/projections/user.projections';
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

  async register(dto: RegisterDto) {
    if (dto.userType !== undefined && dto.userType !== 'user') {
      throw new BadRequestException('AUTH_ROLE_NOT_SELECTABLE');
    }
    const existingUser = await this.prisma.user.findUnique({
      where: { phone: dto.phone },
      select: { id: true },
    });

    if (existingUser) {
      throw new ConflictException('AUTH_REGISTRATION_UNAVAILABLE');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(dto.password, salt);

    const user = await this.prisma.user.create({
      data: {
        phone: dto.phone,
        passwordHash,
        name: dto.name,
        city: dto.city,
        neighborhood: dto.neighborhood,
        lat: dto.lat,
        lng: dto.lng,
        userType: 'user',
        isVerified: false,
        trustPoints: 0,
        helpsGiven: 0,
      },
      select: OWNER_PROFILE_SELECT,
    });

    // التسجيل يبقى بالعقد التراثي حرفياً: صف مستخدم بلا ربط حي، والإلحاق
    // الطيار (PILOT) حقّي يمنحه سلسلة إثبات W02 لا تسجيل النفس؛ جلسات
    // الويب والجوال تحتاج صف PILOT مُلحقاً بحيّ canonical.
    const token = this.legacyToken(user.id);
    return { user: ownerProfile(user), token };
  }

  async login(dto: LoginDto, transport: AuthTransport) {
    const user = await this.prisma.user.findUnique({
      where: { phone: dto.phone },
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

    return { ...ownerProfile(user), _count: user._count };
  }

  /**
   * الرمز التراثي: هوية فقط، 15 دقيقة، بلا جلسة. هذا هو مسار الجذر
   * الوحيد المصرّح به في قاعدة W00/W01 ولا يوسَّع من دون وعي W05.
   */
  private legacyToken(userId: string): string {
    return this.jwtService.sign({ sub: userId });
  }
}
