import { Module } from '@nestjs/common';
import { WorkflowsService } from './workflows.service';
import { WorkflowsController } from './workflows.controller';
import { WorkflowEngineService } from './workflow-engine.service';
import { WorkflowSchedulerService } from './workflow-scheduler.service';
import { CommunicationsModule } from '../communications/communications.module';
import { CasesModule } from '../cases/cases.module';
import { TasksModule } from '../tasks/tasks.module';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [CommunicationsModule, CasesModule, TasksModule, AiModule],
  providers: [WorkflowsService, WorkflowEngineService, WorkflowSchedulerService],
  controllers: [WorkflowsController],
  exports: [WorkflowsService, WorkflowEngineService],
})
export class WorkflowsModule {}
