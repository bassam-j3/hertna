import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from './jwt.strategy';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { requireJwtSecret } from './auth-policy';
import { SessionsService } from './sessions.service';
import { CsrfGuard } from './csrf.guard';
import { AuditModule } from '../audit/audit.module';
import { CredentialsService } from './credentials.service';

@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        // رمية الوصول 15 دقيقة: الشفرة التراثية والشفرات الحاملة للجلسة.
        secret: requireJwtSecret(config.get<unknown>('JWT_SECRET')),
        signOptions: { expiresIn: '15m' },
      }),
    }),
    AuditModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    SessionsService,
    CsrfGuard,
    CredentialsService,
  ],
  exports: [AuthService, SessionsService, CsrfGuard, CredentialsService],
})
export class AuthModule {}
