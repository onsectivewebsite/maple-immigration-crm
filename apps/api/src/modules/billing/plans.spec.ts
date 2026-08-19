import { BillingInterval, PlanTier } from '@prisma/client';
import { BILLABLE_SEAT_ROLES, PLANS, seatPriceCents } from './plans';

describe('per-seat plans', () => {
  it('charges annual as ten months of the monthly seat price', () => {
    for (const tier of [PlanTier.SOLO, PlanTier.FIRM, PlanTier.ENTERPRISE]) {
      const plan = PLANS[tier];
      expect(plan.perSeatAnnualCents).toBe(plan.perSeatMonthlyCents * 10);
      expect(seatPriceCents(plan, BillingInterval.MONTHLY)).toBe(plan.perSeatMonthlyCents);
      expect(seatPriceCents(plan, BillingInterval.ANNUAL)).toBe(plan.perSeatAnnualCents);
    }
  });

  it('never bills the client role as a seat', () => {
    expect(BILLABLE_SEAT_ROLES).not.toContain('CLIENT');
    expect(BILLABLE_SEAT_ROLES).toContain('TELECALLER');
    expect(BILLABLE_SEAT_ROLES).toContain('FILING_MANAGER');
  });

  it('keeps a solo firm at a single minimum seat', () => {
    expect(PLANS[PlanTier.SOLO].minSeats).toBe(1);
  });
});
