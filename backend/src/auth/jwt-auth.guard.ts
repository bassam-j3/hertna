import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { withDetail } from '../common/error-detail';
import { ALLOW_UNVERIFIED } from './allow-unverified';
import type { AuthenticatedActor } from './auth-policy';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Authenticates the request, then applies A49: an account that is not
 * verified may read, but every changing route refuses it unless the route
 * says otherwise with `@AllowUnverified()`. New routes are covered by default.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const allowed = (await super.canActivate(context)) as boolean;
    if (!allowed) return false;
    const request = context
      .switchToHttp()
      .getRequest<{ method: string; user: AuthenticatedActor }>();
    if (
      request.user.verificationStatus !== 'VERIFIED' &&
      !SAFE_METHODS.has(request.method.toUpperCase()) &&
      Reflect.getMetadata(ALLOW_UNVERIFIED, context.getHandler()) !== true
    ) {
      throw new ForbiddenException(
        withDetail('ACCESS_DENIED', 'ACCOUNT_PENDING_VERIFICATION'),
      );
    }
    return true;
  }

  handleRequest<TUser>(err: unknown, user: TUser | false): TUser {
    if (err || !user) {
      throw err instanceof Error ? err : new UnauthorizedException();
    }
    return user;
  }
}
