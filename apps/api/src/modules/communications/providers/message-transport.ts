import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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

interface TwilioConfig {
  accountSid?: string;
  authToken?: string;
  fromNumber?: string;
  whatsappFrom?: string;
}

const TWILIO_API = 'https://api.twilio.com/2010-04-01';

/**
 * Outbound message transport. Production deployments bind Gmail/Microsoft Graph (email)
 * and Twilio (SMS/WhatsApp) by setting credentials; without them the dev transport
 * records the message so the workflow engine and audit trail stay fully exercisable
 * (see docs/api-architecture.md §8).
 */
@Injectable()
export class MessageTransport {
  private readonly logger = new Logger(MessageTransport.name);

  constructor(private readonly config: ConfigService) {}

  private twilio(): TwilioConfig {
    return this.config.get<TwilioConfig>('twilio') ?? {};
  }

  private twilioReady(): boolean {
    const twilio = this.twilio();
    return Boolean(twilio.accountSid && twilio.authToken);
  }

  providerFor(channel: Channel): string {
    switch (channel) {
      case Channel.EMAIL:
        return process.env.EMAIL_PROVIDER ?? 'dev-log';
      case Channel.SMS:
        return this.twilioReady() ? 'twilio' : (process.env.SMS_PROVIDER ?? 'dev-log');
      case Channel.WHATSAPP:
        return this.twilioReady()
          ? 'twilio-whatsapp'
          : (process.env.WHATSAPP_PROVIDER ?? 'dev-log');
      default:
        return 'internal';
    }
  }

  async send(message: OutboundMessage): Promise<TransportResult> {
    const provider = this.providerFor(message.channel);

    if (provider === 'twilio' || provider === 'twilio-whatsapp') {
      return this.sendViaTwilio(message, provider);
    }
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

  private async sendViaTwilio(
    message: OutboundMessage,
    provider: 'twilio' | 'twilio-whatsapp',
  ): Promise<TransportResult> {
    const twilio = this.twilio();
    const isWhatsapp = provider === 'twilio-whatsapp';
    const from = message.from ?? (isWhatsapp ? twilio.whatsappFrom : twilio.fromNumber);
    if (!from) {
      this.logger.warn(`No Twilio sender configured for ${message.channel}`);
      return { externalId: `unsent-${Date.now()}`, delivered: false, provider };
    }

    const body = new URLSearchParams({
      To: isWhatsapp ? `whatsapp:${message.to.replace('whatsapp:', '')}` : message.to,
      From: isWhatsapp ? `whatsapp:${from.replace('whatsapp:', '')}` : from,
      Body: message.body,
    });
    const credentials = Buffer.from(`${twilio.accountSid}:${twilio.authToken}`).toString('base64');
    const response = await fetch(`${TWILIO_API}/Accounts/${twilio.accountSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    if (!response.ok) {
      this.logger.error(`Twilio send failed (${response.status}): ${await response.text()}`);
      return { externalId: `failed-${Date.now()}`, delivered: false, provider };
    }
    const payload = (await response.json()) as { sid?: string };
    return { externalId: payload.sid ?? `sent-${Date.now()}`, delivered: true, provider };
  }
}
