import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { CookiesMiddleware } from './auth/cookies.middleware';
import { CsrfGuard } from './auth/csrf.guard';

import { AuthModule } from './auth/auth.module';
import { PostsModule } from './posts/posts.module';
import { NeighborhoodsModule } from './neighborhoods/neighborhoods.module';
import { SwapsModule } from './swaps/swaps.module';
import { InitiativesModule } from './initiatives/initiatives.module';
import { RatingsModule } from './ratings/ratings.module';
import { AlertsModule } from './alerts/alerts.module';
import { NotificationsModule } from './notifications/notifications.module';
import { UsersModule } from './users/users.module';
import { AdminModule } from './admin/admin.module';
import { TicketsModule } from './tickets/tickets.module';
import { UploadModule } from './upload/upload.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: process.env.NODE_ENV === 'test',
    }),
    PrismaModule,
    AuthModule,
    PostsModule,
    NeighborhoodsModule,
    SwapsModule,
    InitiativesModule,
    RatingsModule,
    AlertsModule,
    NotificationsModule,
    UsersModule,
    AdminModule,
    TicketsModule,
    UploadModule,
  ],
  controllers: [],
  providers: [
    {
      // حارس CSRF عامًا: كل طلب غير آمن بحامل كوكيز — بما فيه مسارات
      // المصادقة نفسها — يمرَّ عبر فحص الأصل الحرفي ومطابقة الرمز.
      provide: APP_GUARD,
      useClass: CsrfGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // تحليل الكوكيز قبل كل شيء: حارس CSRF والاستراتيجية يعتمدان عليه.
    consumer.apply(CookiesMiddleware).forRoutes('*');
  }
}
