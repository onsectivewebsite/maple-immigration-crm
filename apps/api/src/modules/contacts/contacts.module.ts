import { Module } from '@nestjs/common';
import { ContactsService } from './contacts.service';
import { ContactsController } from './contacts.controller';
import { PublicIntakeController } from './public-intake.controller';

@Module({
  providers: [ContactsService],
  controllers: [ContactsController, PublicIntakeController],
  exports: [ContactsService],
})
export class ContactsModule {}
