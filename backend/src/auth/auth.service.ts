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

@Injectable()
/**
 * خدمة المصادقة (Auth Service)
 *
 * تدير عمليات التسجيل، تسجيل الدخول، إنشاء رموز التوثيق (JWT Tokens)
 * وتشفير كلمات المرور (Hashing).
 */
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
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

    const token = this.jwtService.sign({ sub: user.id });
    return { token, user: ownerProfile(user) };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { phone: dto.phone },
      select: { ...OWNER_PROFILE_SELECT, passwordHash: true },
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

    const token = this.jwtService.sign({ sub: user.id });
    return { token, user: ownerProfile(user) };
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
}
