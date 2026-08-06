import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { ActivityService } from './activity.service';

@Global()
@Module({
  providers: [AuditService, ActivityService],
  exports: [AuditService, ActivityService],
})
export class AuditModule {}
