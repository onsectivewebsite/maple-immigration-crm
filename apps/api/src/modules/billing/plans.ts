import { BillingInterval, PlanTier } from '@prisma/client';

export interface PlanDefinition {
  tier: PlanTier;
  name: string;
  seats: number;
  monthlyCents: number;
  annualCents: number;
  features: string[];
  caseLimit: number | null;
  aiCallsPerMonth: number | null;
}

export const PLANS: Record<Exclude<PlanTier, 'TRIAL'>, PlanDefinition> = {
  SOLO: {
    tier: PlanTier.SOLO,
    name: 'Solo Practitioner',
    seats: 2,
    monthlyCents: 14900,
    annualCents: 149000,
    features: [
      'Up to 2 users',
      'Unlimited leads and clients',
      '150 active cases',
      'Workflow automation (5 workflows)',
      'AI intake, case and document assistants',
      'Client portal and document requests',
    ],
    caseLimit: 150,
    aiCallsPerMonth: 500,
  },
  FIRM: {
    tier: PlanTier.FIRM,
    name: 'Firm',
    seats: 10,
    monthlyCents: 39900,
    annualCents: 399000,
    features: [
      'Up to 10 users',
      'Unlimited active cases',
      'Unlimited workflows',
      'AI assistants with higher limits',
      'Team performance dashboards',
      'Audit log export',
      'Custom branding',
    ],
    caseLimit: null,
    aiCallsPerMonth: 5000,
  },
  ENTERPRISE: {
    tier: PlanTier.ENTERPRISE,
    name: 'Enterprise',
    seats: 50,
    monthlyCents: 99900,
    annualCents: 999000,
    features: [
      'Up to 50 users',
      'SSO / SAML (roadmap)',
      'Dedicated data residency review',
      'Custom retention policies',
      'Priority support with SLA',
      'Unlimited AI usage (fair use)',
    ],
    caseLimit: null,
    aiCallsPerMonth: null,
  },
};

export const priceKey = (tier: PlanTier, interval: BillingInterval) => `${tier}_${interval}`;
