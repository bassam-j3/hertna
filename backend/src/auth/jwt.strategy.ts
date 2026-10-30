import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import {
  isApprovedUserType,
  requireJwtSecret,
  type AuthenticatedActor,
} from './auth-policy';
import { CURRENT_ACTOR_SELECT } from '../common/projections/user.projections';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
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

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: CURRENT_ACTOR_SELECT,
    });
    if (
      !user ||
      user.status !== 'active' ||
      !isApprovedUserType(user.userType)
    ) {
      throw new UnauthorizedException('AUTH_ACCOUNT_UNAVAILABLE');
    }
    return {
      id: user.id,
      userId: user.id,
      userType: user.userType,
      status: 'active',
    };
  }
}
