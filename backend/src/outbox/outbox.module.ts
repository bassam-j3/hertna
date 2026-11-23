import { Module } from '@nestjs/common';
import { OutboxService } from './outbox.service';
import { OutboxDeliveryService } from './outbox-delivery.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  providers: [OutboxService, OutboxDeliveryService],
  exports: [OutboxService, OutboxDeliveryService],
})
export class OutboxModule {}
