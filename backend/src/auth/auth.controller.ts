import {
  Controller,
  Get,
  Post,
  Body,
  Req,
  Res,
  Request,
  UseGuards,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import type { Request as ExpressRequest, Response } from 'express';
import { AuthService, AuthTransport, resolveTransport } from './auth.service';
import { SessionsService, ACCESS_TTL_MS } from './sessions.service';
import { CredentialsService } from './credentials.service';
import { RegistrationsService } from './registrations.service';
import { AllowUnverified } from './allow-unverified';
import { CsrfGuard } from './csrf.guard';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './jwt-auth.guard';
import type { AuthenticatedRequest } from './auth-policy';
import { Throttle } from '@nestjs/throttler';
import {
  THROTTLE_AUTH_LIMIT,
  THROTTLE_REFRESH_LIMIT,
  THROTTLE_TTL_MS,
} from '../security/rate-limit';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessions: SessionsService,
    private readonly credentials: CredentialsService,
    private readonly registrations: RegistrationsService,
  ) {}

  // التسجيل (تفعيل مرتبط بدعوة): لا تسجيل مفتوح.
  @Post('register')
  @Throttle({
    default: { limit: THROTTLE_AUTH_LIMIT, ttl: THROTTLE_TTL_MS },
  })
  async register(
    @Req() request: ExpressRequest,
    @Body() body: Record<string, unknown>,
    @Res({ passthrough: true }) response: Response,
  ) {
    const transport = resolveTransport(request.headers);
    if (transport === 'LEGACY') {
      // ADR-0001: activation always creates a PILOT account, which never
      // receives a session-less token. Refuse before consuming the invite.
      throw new BadRequestException('AUTH_CLIENT_CLASS_REQUIRED');
    }
    const result = await this.credentials.activateAdmission(body);
    const user = result.user;
    const authVersion = result.authVersion;
    const session = await this.sessions.createSession(
      user.id,
      authVersion,
      transport === 'WEB_COOKIE' ? 'WEB_COOKIE' : 'MOBILE_BEARER',
    );
    if (transport === 'MOBILE_BEARER') {
      return {
        token: session.accessToken,
        refreshToken: session.refreshToken,
        sessionId: session.sessionId,
        user,
      };
    }
    this.setSessionCookies(response, session, transport);
    return { user, sessionId: session.sessionId };
  }

  /** Neighborhood names for the sign-up form, which has no session yet. */
  @Get('signup/neighborhoods')
  signupNeighborhoods() {
    return this.registrations.neighborhoods();
  }

  /**
   * A49: open self-registration. The account can read at once; it can act
   * only after the neighborhood committee verifies it.
   */
  @Post('signup')
  @Throttle({
    default: { limit: THROTTLE_AUTH_LIMIT, ttl: THROTTLE_TTL_MS },
  })
  async signup(
    @Req() request: ExpressRequest,
    @Body() body: Record<string, unknown>,
    @Res({ passthrough: true }) response: Response,
  ) {
    const transport = resolveTransport(request.headers);
    if (transport === 'LEGACY') {
      // ADR-0001: a PILOT account never receives a session-less token.
      throw new BadRequestException('AUTH_CLIENT_CLASS_REQUIRED');
    }
    const { user, authVersion } = await this.registrations.signup(body);
    const session = await this.sessions.createSession(
      user.id,
      authVersion,
      transport,
    );
    const result = {
      user,
      verificationStatus: user.verificationStatus,
      sessionId: session.sessionId,
    };
    if (transport === 'MOBILE_BEARER') {
      return {
        token: session.accessToken,
        refreshToken: session.refreshToken,
        ...result,
      };
    }
    this.setSessionCookies(response, session, transport);
    return result;
  }

  @Post('login')
  @Throttle({
    default: { limit: THROTTLE_AUTH_LIMIT, ttl: THROTTLE_TTL_MS },
  })
  async login(
    @Req() request: ExpressRequest,
    @Body() loginDto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const transport = resolveTransport(request.headers);
    const result = await this.authService.login(loginDto, transport);
    if (transport === 'LEGACY' || !result.session) {
      return result;
    }
    if (transport === 'MOBILE_BEARER') {
      return {
        token: result.session.accessToken,
        refreshToken: result.session.refreshToken,
        sessionId: result.session.sessionId,
        user: result.user,
      };
    }
    this.setSessionCookies(response, result.session, transport);
    return { user: result.user, sessionId: result.session.sessionId };
  }

  /**
   * تجديد رمز الوصول من سلالة التحديث: كوكيز مسار /auth للويب، أو
   * جسم الطلب للجوال. إعادة الاستخدام تُبطِل العائلة كاملة.
   */
  @Post('refresh')
  @Throttle({
    default: { limit: THROTTLE_REFRESH_LIMIT, ttl: THROTTLE_TTL_MS },
  })
  async refresh(
    @Req() request: ExpressRequest,
    @Body() body: { refreshToken?: unknown },
    @Res({ passthrough: true }) response: Response,
  ) {
    // عبوة الكوكيز مفحوصة النوع صراحةً: أعمدة express.cookies unknown
    // لا any — بلا ثغرة زلقان "مفاجئين".
    const cookies = resolveCookieBag(request);
    const cookieRefresh = cookies.refresh_token;
    const bodyRefresh =
      typeof body?.refreshToken === 'string' ? body.refreshToken : null;
    if (cookieRefresh !== undefined && bodyRefresh !== null) {
      throw new ForbiddenException('AUTH_MIXED_TRANSPORT_REJECTED');
    }
    const refreshToken = cookieRefresh ?? bodyRefresh;
    if (typeof refreshToken !== 'string' || refreshToken.length === 0) {
      throw new UnauthorizedException('AUTH_SESSION_UNAVAILABLE');
    }

    const result = await this.authService.rotateRefresh(refreshToken);
    if (cookieRefresh !== undefined) {
      this.setSessionCookies(response, result.session, 'WEB_COOKIE');
      return { user: result.user, sessionId: result.session.sessionId };
    }
    return {
      token: result.session.accessToken,
      refreshToken: result.session.refreshToken,
      sessionId: result.session.sessionId,
      user: result.user,
    };
  }

  /**
   * الخروج: يعمل برمز الوصول أو كوكي الوصول أو حامل Bearer، وبكوكي
   * التحديث وحده أيضاً (بعد انتهاء _ACCESS 15 دقيقة) — لأن الجلسة
   * المطلقة 7 أيام لا يموت خروجها بإنتهاء الوصول. بلا رمز ولا كوكي:
   * إخلاء محلي بلا إبطال، ولا باب مفتوح.
   */
  @Post('logout')
  async logout(
    @Req() request: ExpressRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const cookies = resolveCookieBag(request);
    const refreshCookie = cookies.refresh_token;
    const accessCookie = cookies.access_token;
    const authorization = request.headers.authorization;
    const bearer =
      typeof authorization === 'string' && authorization.startsWith('Bearer ')
        ? authorization.slice('Bearer '.length)
        : null;

    if (typeof refreshCookie === 'string' && refreshCookie.length > 0) {
      await this.authService.logoutByRefresh(refreshCookie);
    } else if (typeof accessCookie === 'string' && accessCookie.length > 0) {
      await this.authService.logoutByAccess(accessCookie);
    } else if (typeof bearer === 'string' && bearer.length > 0) {
      await this.authService.logoutByAccess(bearer);
    }
    this.clearSessionCookies(response);
    return { loggedOut: true };
  }

  @UseGuards(JwtAuthGuard)
  @AllowUnverified()
  @Post('logout-all')
  async logoutAll(@Request() request: AuthenticatedRequest) {
    return this.authService.logoutAll(request.user.userId);
  }

  /**
   * ما قبل المصادقة: رمز CSRF في كوكي مقروء قبل أول طلب غير آمن. مع
   * جلسة قائمة (كوكي وصول أو تحديث) فالمصافحة تُعيد المرساة القائمة
   * بلا استبدال — لا يُخلق رمز منقطع عن مرساة الجلسة المخزنة.
   */
  @Get('csrf')
  issueCsrfToken(
    @Req() request: ExpressRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const cookies = resolveCookieBag(request);
    const hasSession =
      typeof cookies.access_token === 'string' ||
      typeof cookies.refresh_token === 'string';
    const existing = cookies.csrf_token;
    if (hasSession && typeof existing === 'string' && existing.length > 0) {
      return { csrfToken: existing };
    }
    const token = CsrfGuard.issueToken();
    response.cookie('csrf_token', token, cookieOptions(false));
    return { csrfToken: token };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  getProfile(@Request() request: AuthenticatedRequest) {
    return this.authService.getProfile(request.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('sessions')
  listSessions(@Request() request: AuthenticatedRequest) {
    return this.credentials.listSessions(
      request.user.userId,
      request.user.sessionId,
    );
  }

  @Post('recovery/request')
  @Throttle({
    default: { limit: THROTTLE_AUTH_LIMIT, ttl: THROTTLE_TTL_MS },
  })
  requestRecovery(@Body() body: Record<string, unknown>) {
    return this.credentials.requestRecovery(body);
  }

  /** A signed-in resident's own request: honest outcome plus a reference. */
  @UseGuards(JwtAuthGuard)
  @Post('recovery/request/mine')
  @Throttle({
    default: { limit: THROTTLE_AUTH_LIMIT, ttl: THROTTLE_TTL_MS },
  })
  requestOwnRecovery(
    @Request() request: AuthenticatedRequest,
    @Body() body: Record<string, unknown>,
  ) {
    return this.credentials.requestOwnRecovery(request.user, body);
  }

  @Post('credentials/setup')
  @Throttle({
    default: { limit: THROTTLE_AUTH_LIMIT, ttl: THROTTLE_TTL_MS },
  })
  setupCredentials(@Body() body: Record<string, unknown>) {
    return this.credentials.consumeRecoverySetup(body);
  }

  @Post('phone-change/complete')
  @Throttle({
    default: { limit: THROTTLE_AUTH_LIMIT, ttl: THROTTLE_TTL_MS },
  })
  completePhoneChange(@Body() body: Record<string, unknown>) {
    return this.credentials.phoneChangeComplete(body);
  }

  private setSessionCookies(
    response: Response,
    session: {
      accessToken: string;
      refreshToken: string;
      absoluteExpiresAt: Date;
      csrfToken?: string | null;
    },
    transport: AuthTransport,
  ) {
    response.cookie(
      'access_token',
      session.accessToken,
      cookieOptions(true, ACCESS_TTL_MS),
    );
    if (typeof session.csrfToken === 'string') {
      // كوكي CSRF مقروء مربوط بمرساة الجلسة المجزأة: يعيش عمر الجلسة
      // المطلق (7 أيام) لا 15 دقيقة — التجديد لا يُعيد إصداره لأن
      // قيد W02 يمنع تدوير المرساة بعد الإدراج.
      response.cookie('csrf_token', session.csrfToken, {
        ...cookieOptions(false),
        expires: session.absoluteExpiresAt,
      });
    }
    if (transport === 'WEB_COOKIE') {
      response.cookie('refresh_token', session.refreshToken, {
        ...cookieOptions(true),
        path: '/api/auth',
        expires: session.absoluteExpiresAt,
      });
    }
  }

  private clearSessionCookies(response: Response) {
    response.clearCookie('access_token', cookieOptions(true));
    response.clearCookie('csrf_token', cookieOptions(false));
    response.clearCookie('refresh_token', {
      ...cookieOptions(true),
      path: '/api/auth',
    });
  }
}

function cookieOptions(httpOnly: boolean, maxAge?: number) {
  // Production bootstrap requires COOKIE_SECURE=true. Other environments
  // default to plaintext cookies for local HTTP development and tests.
  const configuredSecure = process.env.COOKIE_SECURE;
  const secure =
    configuredSecure === undefined
      ? process.env.NODE_ENV === 'production'
      : configuredSecure === 'true';
  return {
    httpOnly,
    sameSite: 'strict' as const,
    secure,
    path: '/',
    ...(maxAge !== undefined ? { maxAge } : {}),
  };
}

type CookieBag = Partial<Record<string, string>>;

function resolveCookieBag(request: ExpressRequest): CookieBag {
  const bag = (request as unknown as { cookies?: CookieBag }).cookies;
  return typeof bag === 'object' && bag !== null ? bag : {};
}
