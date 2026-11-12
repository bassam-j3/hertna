import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

/**
 * وسطية تحليل الكوكيز (CookiesMiddleware)
 *
 * تحليل هيدر Cookie إلى req.cookies دون أي تبعيات خارجية، ومُسجَّلة
 * كوسيطية عالمية في AppModule لضمان السلوك نفسه في الإقلاع الحقيقي وفي
 * حصة الاختبار المملوكة.
 */
@Injectable()
export class CookiesMiddleware implements NestMiddleware {
  use(request: Request, _response: Response, next: NextFunction): void {
    const existing = request as Request & { cookies?: Record<string, string> };
    if (!existing.cookies) {
      const header = request.headers.cookie;
      const cookies: Record<string, string> = {};
      if (typeof header === 'string') {
        for (const part of header.split(';')) {
          const index = part.indexOf('=');
          if (index < 0) continue;
          const key = part.slice(0, index).trim();
          const value = part.slice(index + 1).trim();
          if (key.length > 0) {
            try {
              cookies[key] = decodeURIComponent(value);
            } catch {
              cookies[key] = value;
            }
          }
        }
      }
      existing.cookies = cookies;
    }
    next();
  }
}
