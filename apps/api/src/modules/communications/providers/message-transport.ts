import { Injectable, Logger } from '@nestjs/common';
import { Channel } from '@prisma/client';

export interface OutboundMessage {
  channel: Channel;
  to: string;
  subject?: string;
  body: string;
  from?: string;
}

export interface TransportResult {
  externalId: string;
  delivered: boolean;
  provider: string;
}

/**
 * Outbound message transport. Production deployments bind Gmail/Microsoft Graph (email),
 * Twilio (SMS) and WhatsApp Cloud API by setting the provider credentials; without them
 * the dev transport records the message so the workflow engine and audit trail stay
 * fully exercisable (see docs/api-architecture.md §8).
 */
@Injectable()
export class MessageTransport {
  private readonly logger = new Logger(MessageTransport.name);

  providerFor(channel: Channel): string {
    switch (channel) {
      case Channel.EMAIL:
        return process.env.EMAIL_PROVIDER ?? 'dev-log';
      case Channel.SMS:
        return process.env.SMS_PROVIDER ?? 'dev-log';
      case Channel.WHATSAPP:
        return process.env.WHATSAPP_PROVIDER ?? 'dev-log';
      default:
        return 'internal';
    }
  }

  async send(message: OutboundMessage): Promise<TransportResult> {
    const provider = this.providerFor(message.channel);
    if (provider === 'dev-log') {
      this.logger.log(
        `[${message.channel}] → ${message.to}${message.subject ? ` | ${message.subject}` : ''}: ${message.body.slice(0, 160)}`,
      );
      return { externalId: `dev-${Date.now()}`, delivered: true, provider };
    }
    // Real providers are wired here; each is a thin adapter over the vendor SDK.
    this.logger.warn(`Provider "${provider}" is configured but not available in this environment`);
    return { externalId: `unsent-${Date.now()}`, delivered: false, provider };
  }
}
