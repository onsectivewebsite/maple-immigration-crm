import { Module } from '@nestjs/common';
import { RetainersController } from './retainers.controller';
import { RetainersService } from './retainers.service';
import { CasesModule } from '../cases/cases.module';
import { CommunicationsModule } from '../communications/communications.module';

@Module({
  imports: [CasesModule, CommunicationsModule],
  controllers: [RetainersController],
  providers: [RetainersService],
  exports: [RetainersService],
})
export class RetainersModule {}
