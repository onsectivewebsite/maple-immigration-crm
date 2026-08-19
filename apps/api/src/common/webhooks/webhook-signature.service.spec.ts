import { createHmac } from 'crypto';
import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { WebhookSignatureService } from './webhook-signature.service';

const META_SECRET = 'meta-app-secret';
const TWILIO_TOKEN = 'twilio-auth-token';

function service(values: Record<string, string | undefined>) {
  const config = {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
  return new WebhookSignatureService(config);
}

function metaRequest(body: unknown, signature?: string): Request {
  const rawBody = Buffer.from(JSON.stringify(body));
  return {
    headers: signature ? { 'x-hub-signature-256': signature } : {},
    rawBody,
    body,
  } as unknown as Request;
}

function twilioRequest(params: Record<string, string>, signature?: string): Request {
  return {
    headers: signature ? { 'x-twilio-signature': signature } : {},
    body: params,
    originalUrl: '/api/calls/provider-status',
    protocol: 'https',
    get: () => 'crm.example.ca',
  } as unknown as Request;
}

function twilioSignature(url: string, params: Record<string, string>) {
  const payload = Object.keys(params)
    .sort()
    .reduce((acc, key) => `${acc}${key}${params[key]}`, url);
  return createHmac('sha1', TWILIO_TOKEN).update(payload, 'utf8').digest('base64');
}

describe('WebhookSignatureService', () => {
  describe('Meta lead-ads webhook', () => {
    const body = { object: 'page', entry: [] };

    it('accepts a body signed with the app secret', () => {
      const digest = createHmac('sha256', META_SECRET)
        .update(Buffer.from(JSON.stringify(body)))
        .digest('hex');

      expect(() =>
        service({ 'meta.appSecret': META_SECRET }).verifyMeta(
          metaRequest(body, `sha256=${digest}`),
        ),
      ).not.toThrow();
    });

    it('rejects a tampered body', () => {
      const digest = createHmac('sha256', META_SECRET)
        .update(Buffer.from(JSON.stringify({ object: 'other' })))
        .digest('hex');

      expect(() =>
        service({ 'meta.appSecret': META_SECRET }).verifyMeta(
          metaRequest(body, `sha256=${digest}`),
        ),
      ).toThrow(ForbiddenException);
    });

    it('rejects a missing signature header', () => {
      expect(() =>
        service({ 'meta.appSecret': META_SECRET }).verifyMeta(metaRequest(body)),
      ).toThrow(ForbiddenException);
    });

    it('allows unverified calls in development but not in production', () => {
      expect(() => service({}).verifyMeta(metaRequest(body))).not.toThrow();
      expect(() => service({ nodeEnv: 'production' }).verifyMeta(metaRequest(body))).toThrow(
        ForbiddenException,
      );
    });

    it('only completes the subscription handshake for the configured token', () => {
      const configured = service({ 'meta.verifyToken': 'shared-token' });

      expect(() => configured.verifyMetaSubscription('subscribe', 'shared-token')).not.toThrow();
      expect(() => configured.verifyMetaSubscription('subscribe', 'guess')).toThrow(
        ForbiddenException,
      );
      expect(() => configured.verifyMetaSubscription('unsubscribe', 'shared-token')).toThrow(
        ForbiddenException,
      );
      expect(() => service({}).verifyMetaSubscription('subscribe', 'shared-token')).toThrow(
        ForbiddenException,
      );
    });
  });

  describe('Twilio callbacks', () => {
    const params = { CallSid: 'CA123', CallStatus: 'completed', CallDuration: '42' };

    it('accepts a signature over the absolute URL and sorted parameters', () => {
      const signature = twilioSignature('https://crm.example.ca/api/calls/provider-status', params);

      expect(() =>
        service({ 'twilio.authToken': TWILIO_TOKEN }).verifyTwilio(
          twilioRequest(params, signature),
        ),
      ).not.toThrow();
    });

    it('prefers the configured public API URL when rebuilding the signed URL', () => {
      const signature = twilioSignature('https://api.maple.test/api/calls/provider-status', params);

      expect(() =>
        service({
          'twilio.authToken': TWILIO_TOKEN,
          publicApiUrl: 'https://api.maple.test/',
        }).verifyTwilio(twilioRequest(params, signature)),
      ).not.toThrow();
    });

    it('rejects altered parameters and missing signatures', () => {
      const signature = twilioSignature('https://crm.example.ca/api/calls/provider-status', params);
      const configured = service({ 'twilio.authToken': TWILIO_TOKEN });

      expect(() =>
        configured.verifyTwilio(twilioRequest({ ...params, CallDuration: '9999' }, signature)),
      ).toThrow(ForbiddenException);
      expect(() => configured.verifyTwilio(twilioRequest(params))).toThrow(ForbiddenException);
    });

    it('allows unverified callbacks in development but not in production', () => {
      expect(() => service({}).verifyTwilio(twilioRequest(params))).not.toThrow();
      expect(() => service({ nodeEnv: 'production' }).verifyTwilio(twilioRequest(params))).toThrow(
        ForbiddenException,
      );
    });
  });
});
