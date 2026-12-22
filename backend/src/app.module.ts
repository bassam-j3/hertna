import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { CookiesMiddleware } from './auth/cookies.middleware';
import { CsrfGuard } from './auth/csrf.guard';
import {
  SecurityThrottlerGuard,
  THROTTLE_GLOBAL_LIMIT,
  THROTTLE_TTL_MS,
} from './security/rate-limit';

import { AuthModule } from './auth/auth.module';
import { PostsModule } from './posts/posts.module';
import { NeighborhoodsModule } from './neighborhoods/neighborhoods.module';
import { SwapsModule } from './swaps/swaps.module';
import { InitiativesModule } from './initiatives/initiatives.module';
import { RatingsModule } from './ratings/ratings.module';
import { NotificationsModule } from './notifications/notifications.module';
import { UsersModule } from './users/users.module';
import { AdminModule } from './admin/admin.module';
import { TicketsModule } from './tickets/tickets.module';
import { UploadModule } from './upload/upload.module';
import { AuditModule } from './audit/audit.module';
import { RetentionModule } from './retention/retention.module';
import { DisputesModule } from './disputes/disputes.module';
import { ClockModule } from './common/clock.module';

import { JobsModule } from './jobs/jobs.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: process.env.NODE_ENV === 'test',
    }),
    ThrottlerModule.forRoot({
      throttlers: [
        {
          name: 'default',
          ttl: THROTTLE_TTL_MS,
          limit: THROTTLE_GLOBAL_LIMIT,
        },
      ],
    }),
    PrismaModule,
    AuthModule,
    PostsModule,
    NeighborhoodsModule,
    SwapsModule,
    InitiativesModule,
    RatingsModule,
    NotificationsModule,
    UsersModule,
    AdminModule,
    TicketsModule,
    UploadModule,
    AuditModule,
    RetentionModule,
    DisputesModule,
    ClockModule,
    JobsModule,
    HealthModule,
  ],
  controllers: [],
  providers: [
    {
      // حارس CSRF عامًا: كل طلب غير آمن بحامل كوكيز — بما فيه مسارات
      // المصادقة نفسها — يمرَّ عبر فحص الأصل الحرفي ومطابقة الرمز.
      provide: APP_GUARD,
      useClass: CsrfGuard,
    },
    {
      // W13: global brute-force/abuse limiter. The guard enforces fail-closed
      // production behaviour and skips only the default test baseline.
      provide: APP_GUARD,
      useClass: SecurityThrottlerGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // تحليل الكوكيز قبل كل شيء: حارس CSRF والاستراتيجية يعتمدان عليه.
    consumer.apply(CookiesMiddleware).forRoutes('*');
  }
}
