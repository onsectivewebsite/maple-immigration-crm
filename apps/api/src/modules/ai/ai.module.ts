import { Module } from '@nestjs/common';
import { AiService } from './ai.service';
import { AiController } from './ai.controller';
import { ClaudeClient } from './claude.client';

@Module({
  providers: [AiService, ClaudeClient],
  controllers: [AiController],
  exports: [AiService],
})
export class AiModule {}
