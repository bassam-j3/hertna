import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import type { Request } from 'express';
import * as crypto from 'crypto';

/**
 * حارس تزوير الطلبات عبر المواقع (CsrfGuard)
 *
 * - الطلبات المصادَقة بالكوكيز (الويب) فقط تخضع لهذا الحارس: بلا كوكيز أو
 *   بحامل Bearer وحده (الجوال) يمرّ بصمت — لا تزوير بلا نقلٍ محيطي.
 * - النقل المختلط (كوكيز + Bearer معاً) مرفوض دائماً.
 * - كل طلب كوكيز يطالب بأصل Origin مطابق حرفياً لقائمة المسموح؛ الأصل
 *   المفقود ليس استثناءً بل رفض — CORS آلية مشاركة، شرط CSRF هو الأصل.
 * - الطرق غير الآمنة تُطالب برأس X-CSRF-Token مطابقٍ جزئياً لكوكي
 *   csrf_token عبر مقارنة بصمات ثابتة الزمن.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly allowedOrigins: string[];

  constructor() {
    const raw =
      process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:5174';
    this.allowedOrigins = raw
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0);
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const cookies = (request.cookies ?? {}) as Record<string, string>;
    const hasCookie =
      typeof cookies.access_token === 'string' ||
      typeof cookies.refresh_token === 'string';
    const authorization = request.headers.authorization;
    const hasBearer =
      typeof authorization === 'string' && authorization.startsWith('Bearer ');

    if (hasCookie && hasBearer) {
      throw new ForbiddenException('AUTH_MIXED_TRANSPORT_REJECTED');
    }
    if (!hasCookie) {
      return true;
    }

    const origin = request.headers.origin;
    if (typeof origin !== 'string' || !this.allowedOrigins.includes(origin)) {
      throw new ForbiddenException('AUTH_ORIGIN_REQUIRED');
    }

    const method = request.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return true;
    }

    const headerToken = request.headers['x-csrf-token'];
    if (typeof headerToken !== 'string' || headerToken.length === 0) {
      throw new ForbiddenException('AUTH_CSRF_TOKEN_MISSING');
    }
    const cookieToken = cookies.csrf_token;
    if (typeof cookieToken !== 'string' || cookieToken.length === 0) {
      throw new ForbiddenException('AUTH_CSRF_TOKEN_MISSING');
    }

    const headerHash = crypto.createHash('sha256').update(headerToken).digest();
    const cookieHash = crypto.createHash('sha256').update(cookieToken).digest();
    if (
      headerHash.length !== cookieHash.length ||
      !crypto.timingSafeEqual(headerHash, cookieHash)
    ) {
      throw new ForbiddenException('AUTH_CSRF_TOKEN_MISMATCH');
    }
    return true;
  }

  static issueToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }
}
