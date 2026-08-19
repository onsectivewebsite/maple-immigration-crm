import { BillingInterval, PlanTier } from '@prisma/client';

export interface PlanDefinition {
  tier: PlanTier;
  name: string;
  seats: number;
  /** Per active user per month; annual is billed as 10 months (2 free). */
  perSeatMonthlyCents: number;
  perSeatAnnualCents: number;
  minSeats: number;
  features: string[];
  caseLimit: number | null;
  aiCallsPerMonth: number | null;
}

export const PLANS: Record<Exclude<PlanTier, 'TRIAL'>, PlanDefinition> = {
  SOLO: {
    tier: PlanTier.SOLO,
    name: 'Solo Practitioner',
    seats: 2,
    perSeatMonthlyCents: 7900,
    perSeatAnnualCents: 79000,
    minSeats: 1,
    features: [
      '1–2 users',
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
    perSeatMonthlyCents: 5900,
    perSeatAnnualCents: 59000,
    minSeats: 3,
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
    perSeatMonthlyCents: 4900,
    perSeatAnnualCents: 49000,
    minSeats: 10,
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

export const seatPriceCents = (plan: PlanDefinition, interval: BillingInterval): number =>
  interval === BillingInterval.MONTHLY ? plan.perSeatMonthlyCents : plan.perSeatAnnualCents;

/** Roles that consume a paid seat — clients use the free portal. */
export const BILLABLE_SEAT_ROLES = [
  'FIRM_OWNER',
  'LAWYER',
  'CONSULTANT',
  'CASE_MANAGER',
  'FILING_MANAGER',
  'TELECALLER',
  'ASSISTANT',
] as const;
