import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { requireJwtSecret } from '../auth/auth-policy';
import { UploadService } from './upload.service';
import { UploadController } from './upload.controller';
import { StorageService } from './storage/storage.interface';
import { LocalStorageService } from './storage/local-storage.service';
import { S3StorageService } from './storage/s3-storage.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    ConfigModule,
    AuthModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: requireJwtSecret(config.get<unknown>('JWT_SECRET')),
        signOptions: { expiresIn: '15m' },
      }),
    }),
  ],
  controllers: [UploadController],
  providers: [
    LocalStorageService,
    S3StorageService,
    {
      // ADR-0003: R2 only when configured, local only otherwise; never a
      // fallback chain. Production refuses to start without R2.
      provide: StorageService,
      useFactory: (local: LocalStorageService, s3: S3StorageService) => {
        if (s3.isConfigured()) return s3;
        if (process.env.NODE_ENV === 'production') {
          throw new Error('S3_STORAGE_REQUIRED_IN_PRODUCTION');
        }
        return local;
      },
      inject: [LocalStorageService, S3StorageService],
    },
    UploadService,
  ],
  exports: [UploadService],
})
export class UploadModule {}
