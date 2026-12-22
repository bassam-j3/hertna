import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { PrismaModule } from '../prisma/prisma.module';
import { OutboxModule } from '../outbox/outbox.module';
import { DisputesModule } from '../disputes/disputes.module';
import { RetentionModule } from '../retention/retention.module';
import { JobsService } from './jobs.service';
import { OutboxKickInterceptor } from './outbox-kick.interceptor';

@Module({
  imports: [PrismaModule, OutboxModule, DisputesModule, RetentionModule],
  providers: [
    JobsService,
    // Immediate notification delivery after successful mutations.
    { provide: APP_INTERCEPTOR, useClass: OutboxKickInterceptor },
  ],
  exports: [JobsService],
})
export class JobsModule {}
