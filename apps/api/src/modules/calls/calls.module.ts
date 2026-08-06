import { Module } from '@nestjs/common';
import { CallsController } from './calls.controller';
import { CallsService } from './calls.service';
import { TwilioClient } from './twilio.client';

@Module({
  controllers: [CallsController],
  providers: [CallsService, TwilioClient],
  exports: [CallsService],
})
export class CallsModule {}
