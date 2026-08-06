export interface AppConfig {
  nodeEnv: string;
  port: number;
  webOrigin: string;
  jwt: {
    secret: string;
    accessTtl: string;
    refreshTtlDays: number;
  };
  encryptionKey: string;
  storage: {
    endpoint?: string;
    region: string;
    bucket: string;
    accessKeyId?: string;
    secretAccessKey?: string;
    forcePathStyle: boolean;
  };
  anthropic: {
    apiKey?: string;
    model: string;
  };
  stripe: {
    secretKey?: string;
    webhookSecret?: string;
    prices: Record<string, string | undefined>;
  };
  twilio: {
    accountSid?: string;
    authToken?: string;
    fromNumber?: string;
    whatsappFrom?: string;
    /// Public base URL Twilio calls back with call status updates.
    statusCallbackUrl?: string;
  };
  trialDays: number;
  /// Per-user-per-month list price in cents, used for seat-based invoices.
  seatPriceCents: number;
}

export const configuration = (): AppConfig => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),
  webOrigin: process.env.WEB_ORIGIN ?? 'http://localhost:3000',
  jwt: {
    secret: process.env.JWT_SECRET ?? 'dev-jwt-secret-change-me',
    accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
    refreshTtlDays: Number(process.env.JWT_REFRESH_TTL_DAYS ?? 30),
  },
  encryptionKey:
    process.env.ENCRYPTION_KEY ??
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  storage: {
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? 'ca-central-1',
    bucket: process.env.S3_BUCKET ?? 'maple-documents',
    accessKeyId: process.env.S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
  },
  anthropic: {
    apiKey: process.env.ANTHROPIC_API_KEY,
    model: process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-20250514',
  },
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY,
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
    prices: {
      SOLO_MONTHLY: process.env.STRIPE_PRICE_SOLO_MONTHLY,
      SOLO_ANNUAL: process.env.STRIPE_PRICE_SOLO_ANNUAL,
      FIRM_MONTHLY: process.env.STRIPE_PRICE_FIRM_MONTHLY,
      FIRM_ANNUAL: process.env.STRIPE_PRICE_FIRM_ANNUAL,
      ENTERPRISE_MONTHLY: process.env.STRIPE_PRICE_ENTERPRISE_MONTHLY,
      ENTERPRISE_ANNUAL: process.env.STRIPE_PRICE_ENTERPRISE_ANNUAL,
    },
  },
  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID,
    authToken: process.env.TWILIO_AUTH_TOKEN,
    fromNumber: process.env.TWILIO_FROM_NUMBER,
    whatsappFrom: process.env.TWILIO_WHATSAPP_FROM,
    statusCallbackUrl: process.env.TWILIO_STATUS_CALLBACK_URL,
  },
  trialDays: Number(process.env.TRIAL_DAYS ?? 14),
  seatPriceCents: Number(process.env.SEAT_PRICE_CENTS ?? 4900),
});
