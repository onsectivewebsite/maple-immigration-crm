import { Module } from '@nestjs/common';
import { PortalService } from './portal.service';
import { PortalController } from './portal.controller';
import { DocumentsModule } from '../documents/documents.module';
import { CommunicationsModule } from '../communications/communications.module';

@Module({
  imports: [DocumentsModule, CommunicationsModule],
  providers: [PortalService],
  controllers: [PortalController],
})
export class PortalModule {}
