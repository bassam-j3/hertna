import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Runs the full JWT strategy (session validity, admission wall, cookie or
 * bearer) when credentials are present, but never rejects: a missing,
 * invalid, expired or revoked credential simply yields an anonymous request.
 * Routes using it must authorize private resources on `req.user` themselves.
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser>(err: unknown, user: TUser | false): TUser | undefined {
    if (err || !user) return undefined;
    return user;
  }
}
