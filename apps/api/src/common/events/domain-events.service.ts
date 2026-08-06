import { Injectable, Logger } from '@nestjs/common';
import { TriggerType } from '@prisma/client';

export interface DomainEvent {
  tenantId: string;
  type: TriggerType;
  payload: Record<string, unknown>;
  actorId?: string | null;
}

type Handler = (event: DomainEvent) => Promise<void>;

/**
 * Minimal in-process event bus. Domain services publish; the workflow engine subscribes.
 * Kept deliberately dependency-free so modules never import each other in a cycle.
 * In production this is backed by a durable queue (see docs/api-architecture.md §7).
 */
@Injectable()
export class DomainEventsService {
  private readonly logger = new Logger(DomainEventsService.name);
  private readonly handlers: Handler[] = [];

  subscribe(handler: Handler): void {
    this.handlers.push(handler);
  }

  /** Fire-and-forget: a failing automation must never fail the user's request. */
  emit(event: DomainEvent): void {
    for (const handler of this.handlers) {
      handler(event).catch((error) =>
        this.logger.error(`Handler failed for ${event.type}`, error as Error),
      );
    }
  }

  /** Await all handlers — used by tests and by the scheduler. */
  async emitAndWait(event: DomainEvent): Promise<void> {
    await Promise.all(
      this.handlers.map((handler) =>
        handler(event).catch((error) => {
          this.logger.error(`Handler failed for ${event.type}`, error as Error);
        }),
      ),
    );
  }
}
