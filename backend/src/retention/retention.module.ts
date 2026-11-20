import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { UploadModule } from '../upload/upload.module';
import { ClockModule } from '../common/clock.module';
import { RetentionService } from './retention.service';

@Module({
  imports: [PrismaModule, UploadModule, ClockModule],
  providers: [RetentionService],
  exports: [RetentionService],
})
export class RetentionModule {}
