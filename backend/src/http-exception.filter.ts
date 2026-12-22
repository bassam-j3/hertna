import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { safeErrorDetail } from './common/error-detail';

const SAFE_CODES = new Set([
  'AUTH_INVALID_TOKEN',
  'AUTH_ACCOUNT_UNAVAILABLE',
  'AUTH_INVALID_CREDENTIALS',
  'AUTH_ROLE_NOT_SELECTABLE',
  'AUTH_REGISTRATION_UNAVAILABLE',
  'AUTH_SESSION_UNAVAILABLE',
  'AUTH_CLIENT_CLASS_REQUIRED',
  'AUTH_MIXED_TRANSPORT_REJECTED',
  'AUTH_ORIGIN_REQUIRED',
  'AUTH_CSRF_TOKEN_MISSING',
  'AUTH_CSRF_TOKEN_MISMATCH',
  'ADMIN_FORBIDDEN',
  'ADMIN_TARGET_FORBIDDEN',
  'ADMIN_RESOURCE_UNAVAILABLE',
  'PROFILE_PHONE_CHANGE_UNAVAILABLE',
  'POST_ANONYMOUS_UNAVAILABLE',
  'POST_DISTANCE_UNAVAILABLE',
  'POST_ORIGIN_UNAVAILABLE',
  'POST_FILTER_UNAVAILABLE',
  'POST_RESOURCE_UNAVAILABLE',
  'POST_NEIGHBORHOOD_UNAVAILABLE',
  'SWAP_RESOURCE_UNAVAILABLE',
  'SWAP_STATUS_CHANGE_UNAVAILABLE',
  'RATING_RESOURCE_UNAVAILABLE',
  'INITIATIVE_CURATION_UNAVAILABLE',
  'INITIATIVE_PUBLICATION_UNAVAILABLE',
  'INITIATIVE_JOIN_UNAVAILABLE',
]);

function defaultCode(status: number): string {
  switch (status) {
    case 400:
      return 'REQUEST_INVALID';
    case 401:
      return 'AUTH_REQUIRED';
    case 403:
      return 'ACCESS_DENIED';
    case 404:
      return 'RESOURCE_UNAVAILABLE';
    case 409:
      return 'RESOURCE_CONFLICT';
    case 413:
      return 'UPLOAD_TOO_LARGE';
    case 429:
      return 'RATE_LIMITED';
    case 500:
      return 'INTERNAL_ERROR';
    default:
      return 'REQUEST_REJECTED';
  }
}

function safeClientErrorStatus(exception: unknown): number | null {
  if (!exception || typeof exception !== 'object') return null;
  const record = exception as { status?: unknown; statusCode?: unknown };
  for (const candidate of [record.status, record.statusCode]) {
    if (
      typeof candidate === 'number' &&
      Number.isInteger(candidate) &&
      candidate >= 400 &&
      candidate < 500
    ) {
      return candidate;
    }
  }
  return null;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : (safeClientErrorStatus(exception) ??
          HttpStatus.INTERNAL_SERVER_ERROR);

    const result =
      exception instanceof HttpException ? exception.getResponse() : undefined;
    const candidate =
      typeof result === 'string'
        ? result
        : result && 'message' in result
          ? result.message
          : undefined;
    const code =
      typeof candidate === 'string' && SAFE_CODES.has(candidate)
        ? candidate
        : defaultCode(status);

    const detail = status < 500 ? safeErrorDetail(result) : undefined;

    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      // No raw exception, validation input, query string, headers or ID path.
      code,
      message: code,
      ...(detail ? { detail } : {}),
    });
  }
}
