import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { OutboxModule } from '../outbox/outbox.module';
import { DisputesModule } from '../disputes/disputes.module';
import { RetentionModule } from '../retention/retention.module';
import { JobsService } from './jobs.service';

@Module({
  imports: [PrismaModule, OutboxModule, DisputesModule, RetentionModule],
  providers: [JobsService],
  exports: [JobsService],
})
export class JobsModule {}
