import { createHmac, timingSafeEqual } from 'crypto';
import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

/**
 * Signature checks for the inbound provider webhooks (Meta lead ads, Twilio).
 *
 * Both providers sign their requests; without verification anyone who learns a
 * firm slug can inject leads or rewrite call records. Secrets are optional in
 * development so the simulated integrations keep working, but a production boot
 * refuses unsigned traffic rather than trusting it.
 */
@Injectable()
export class WebhookSignatureService {
  private readonly logger = new Logger(WebhookSignatureService.name);

  constructor(private readonly config: ConfigService) {}

  /** Meta signs the raw JSON body with the app secret (`X-Hub-Signature-256`). */
  verifyMeta(request: Request): void {
    const secret = this.config.get<string>('meta.appSecret');
    if (!secret) {
      this.assertUnverifiedAllowed('Meta', 'META_APP_SECRET');
      return;
    }

    const header = this.header(request, 'x-hub-signature-256');
    const rawBody = (request as Request & { rawBody?: Buffer }).rawBody;
    if (!header?.startsWith('sha256=') || !rawBody) {
      throw new ForbiddenException('Missing webhook signature');
    }

    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    this.assertEqual(expected, header.slice('sha256='.length));
  }

  /** Meta subscription handshake (`hub.verify_token` must match our own token). */
  verifyMetaSubscription(mode: string, token: string): void {
    const expected = this.config.get<string>('meta.verifyToken');
    if (!expected || mode !== 'subscribe' || token !== expected) {
      throw new ForbiddenException('Invalid verification token');
    }
  }

  /**
   * Twilio signs the absolute request URL plus its sorted form parameters with
   * the account auth token (`X-Twilio-Signature`).
   */
  verifyTwilio(request: Request): void {
    const authToken = this.config.get<string>('twilio.authToken');
    if (!authToken) {
      this.assertUnverifiedAllowed('Twilio', 'TWILIO_AUTH_TOKEN');
      return;
    }

    const header = this.header(request, 'x-twilio-signature');
    if (!header) {
      throw new ForbiddenException('Missing webhook signature');
    }

    const params = (request.body ?? {}) as Record<string, unknown>;
    const payload = Object.keys(params)
      .sort()
      .reduce((acc, key) => `${acc}${key}${String(params[key] ?? '')}`, this.absoluteUrl(request));

    const expected = createHmac('sha1', authToken).update(payload, 'utf8').digest('base64');
    this.assertEqual(expected, header);
  }

  private absoluteUrl(request: Request): string {
    const configured = this.config.get<string>('publicApiUrl');
    if (configured) {
      return `${configured.replace(/\/$/, '')}${request.originalUrl}`;
    }

    const proto = this.header(request, 'x-forwarded-proto') ?? request.protocol;
    const host = this.header(request, 'x-forwarded-host') ?? request.get('host') ?? '';
    return `${proto}://${host}${request.originalUrl}`;
  }

  private header(request: Request, name: string): string | undefined {
    const value = request.headers[name];
    return Array.isArray(value) ? value[0] : value;
  }

  private assertEqual(expected: string, received: string): void {
    const a = Buffer.from(expected);
    const b = Buffer.from(received);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new ForbiddenException('Invalid webhook signature');
    }
  }

  private assertUnverifiedAllowed(provider: string, variable: string): void {
    if (this.config.get<string>('nodeEnv') === 'production') {
      throw new ForbiddenException(`${provider} webhooks are not configured`);
    }
    this.logger.warn(`${provider} webhook accepted without verification; set ${variable}`);
  }
}
