import { Module } from '@nestjs/common';
import { SwapsService } from './swaps.service';
import { SwapsController } from './swaps.controller';
import { ConsentsService } from './consents.service';
import { OutboxModule } from '../outbox/outbox.module';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule, OutboxModule],
  controllers: [SwapsController],
  providers: [SwapsService, ConsentsService],
  exports: [SwapsService, ConsentsService],
})
export class SwapsModule {}
