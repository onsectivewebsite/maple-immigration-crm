import { Global, Module } from '@nestjs/common';
import { WebhookSignatureService } from './webhook-signature.service';

@Global()
@Module({
  providers: [WebhookSignatureService],
  exports: [WebhookSignatureService],
})
export class WebhooksModule {}
