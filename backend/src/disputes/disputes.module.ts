import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { RetentionModule } from '../retention/retention.module';
import { UploadModule } from '../upload/upload.module';
import { OutboxModule } from '../outbox/outbox.module';
import { ClockModule } from '../common/clock.module';
import { DisputesService } from './disputes.service';
import { DisputesController } from './disputes.controller';
import { DisputesAdminController } from './disputes-admin.controller';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    RetentionModule,
    UploadModule,
    OutboxModule,
    ClockModule,
  ],
  providers: [DisputesService],
  controllers: [DisputesController, DisputesAdminController],
  exports: [DisputesService],
})
export class DisputesModule {}
