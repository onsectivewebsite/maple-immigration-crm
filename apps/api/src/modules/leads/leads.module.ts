import { Module } from '@nestjs/common';
import { LeadIngestController } from './lead-ingest.controller';
import { LeadIngestService } from './lead-ingest.service';
import { ContactsModule } from '../contacts/contacts.module';
import { CommunicationsModule } from '../communications/communications.module';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [ContactsModule, CommunicationsModule, AiModule],
  controllers: [LeadIngestController],
  providers: [LeadIngestService],
})
export class LeadsModule {}
