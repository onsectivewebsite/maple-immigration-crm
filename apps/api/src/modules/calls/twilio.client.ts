import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface PlacedCall {
  providerCallId?: string;
  status: string;
  simulated: boolean;
}

const TWILIO_API = 'https://api.twilio.com/2010-04-01';

/**
 * Minimal Twilio REST wrapper for click-to-call. Without credentials the CRM
 * still records the call attempt (`simulated`), so tele-callers can work in
 * demo/offline environments and the pipeline metrics stay intact.
 */
@Injectable()
export class TwilioClient {
  private readonly logger = new Logger(TwilioClient.name);

  constructor(private readonly config: ConfigService) {}

  get available(): boolean {
    const twilio = this.config.get<{ accountSid?: string; authToken?: string }>('twilio');
    return Boolean(twilio?.accountSid && twilio?.authToken);
  }

  /**
   * Dials the agent first and bridges to the lead once answered, so the call is
   * placed "from the CRM" without the agent revealing a personal number.
   */
  async dial(params: {
    agentNumber: string;
    leadNumber: string;
    from?: string;
  }): Promise<PlacedCall> {
    const twilio = this.config.get<{
      accountSid?: string;
      authToken?: string;
      fromNumber?: string;
      statusCallbackUrl?: string;
    }>('twilio');
    const from = params.from ?? twilio?.fromNumber;

    if (!this.available || !from) {
      this.logger.warn(`Twilio not configured — simulating call to ${params.leadNumber}`);
      return { status: 'simulated', simulated: true };
    }

    const twiml = `<Response><Say>Connecting you to your lead.</Say><Dial callerId="${from}">${params.leadNumber}</Dial></Response>`;
    const body = new URLSearchParams({
      To: params.agentNumber,
      From: from,
      Twiml: twiml,
    });
    if (twilio?.statusCallbackUrl) {
      body.set('StatusCallback', twilio.statusCallbackUrl);
      body.set('StatusCallbackEvent', 'completed');
    }

    const credentials = Buffer.from(`${twilio?.accountSid}:${twilio?.authToken}`).toString(
      'base64',
    );
    const response = await fetch(`${TWILIO_API}/Accounts/${twilio?.accountSid}/Calls.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });

    if (!response.ok) {
      const detail = await response.text();
      this.logger.error(`Twilio call failed (${response.status}): ${detail}`);
      return { status: 'failed', simulated: false };
    }
    const payload = (await response.json()) as { sid?: string; status?: string };
    return { providerCallId: payload.sid, status: payload.status ?? 'queued', simulated: false };
  }
}
