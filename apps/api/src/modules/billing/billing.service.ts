import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BillingInterval, PlanTier, Role, SubscriptionStatus, UserStatus } from '@prisma/client';
import Stripe from 'stripe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { BILLABLE_SEAT_ROLES, PLANS, priceKey, seatPriceCents } from './plans';

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  private readonly stripe?: Stripe;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {
    const secretKey = this.config.get<string>('stripe.secretKey');
    if (secretKey) {
      this.stripe = new Stripe(secretKey, { apiVersion: '2024-06-20' });
    } else {
      this.logger.warn('STRIPE_SECRET_KEY not set — billing runs in local simulation mode');
    }
  }

  /** Active users occupying a paid seat; clients on the portal are never charged. */
  async billableSeats(tenantId: string): Promise<number> {
    return this.prisma.user.count({
      where: {
        tenantId,
        status: UserStatus.ACTIVE,
        role: { in: BILLABLE_SEAT_ROLES as unknown as Role[] },
      },
    });
  }

  private async chargeableSeats(
    tenantId: string,
    tier: Exclude<PlanTier, 'TRIAL'>,
  ): Promise<number> {
    const used = await this.billableSeats(tenantId);
    return Math.max(used, PLANS[tier].minSeats, 1);
  }

  plans() {
    return {
      plans: Object.values(PLANS),
      pricingModel: 'per-active-user-per-month' as const,
      trialDays: this.config.get<number>('trialDays') ?? 14,
      stripeEnabled: Boolean(this.stripe),
    };
  }

  async subscription(tenantId: string) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      include: {
        _count: { select: { users: true, cases: true } },
        invoices: { orderBy: { createdAt: 'desc' }, take: 12 },
      },
    });
    const definition = tenant.plan === PlanTier.TRIAL ? null : PLANS[tenant.plan];
    const billableSeats = await this.billableSeats(tenantId);
    const perSeat = definition ? seatPriceCents(definition, tenant.billingInterval) : 0;
    return {
      pricingModel: 'per-active-user-per-month' as const,
      billableSeats,
      perSeatCents: perSeat,
      recurringTotalCents: perSeat * Math.max(billableSeats, definition?.minSeats ?? 1),
      plan: tenant.plan,
      planName: definition?.name ?? 'Free trial',
      billingInterval: tenant.billingInterval,
      status: tenant.subscriptionStatus,
      trialEndsAt: tenant.trialEndsAt,
      seats: tenant.seats,
      seatsUsed: tenant._count.users,
      caseLimit: definition?.caseLimit ?? 25,
      casesUsed: tenant._count.cases,
      features: definition?.features ?? ['All features, 25 cases, 14 days'],
      invoices: tenant.invoices,
      stripeEnabled: Boolean(this.stripe),
    };
  }

  /** Creates a Stripe Checkout session, or activates the plan directly in simulation mode. */
  async startCheckout(
    tenantId: string,
    tier: Exclude<PlanTier, 'TRIAL'>,
    interval: BillingInterval,
    email: string,
  ) {
    const plan = PLANS[tier];
    if (!plan) {
      throw new BadRequestException('Unknown plan');
    }
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });

    const quantity = await this.chargeableSeats(tenantId, tier);
    const amountCents = seatPriceCents(plan, interval) * quantity;

    if (!this.stripe) {
      await this.applyPlan(tenantId, tier, interval, SubscriptionStatus.ACTIVE);
      await this.prisma.invoice.create({
        data: {
          tenantId,
          amountDueCents: amountCents,
          amountPaidCents: amountCents,
          status: 'paid',
          periodStart: new Date(),
          periodEnd: new Date(
            Date.now() + (interval === BillingInterval.MONTHLY ? 30 : 365) * 86_400_000,
          ),
        },
      });
      return {
        simulated: true as const,
        plan: tier,
        interval,
        seats: quantity,
        amountCents,
        checkoutUrl: null,
      };
    }

    const priceId =
      this.config.get<Record<string, string | undefined>>('stripe.prices')?.[
        priceKey(tier, interval)
      ];
    if (!priceId) {
      throw new BadRequestException(`No Stripe price configured for ${priceKey(tier, interval)}`);
    }

    const customerId =
      tenant.stripeCustomerId ??
      (
        await this.stripe.customers.create({
          email,
          name: tenant.name,
          metadata: { tenantId },
        })
      ).id;
    if (!tenant.stripeCustomerId) {
      await this.prisma.tenant.update({
        where: { id: tenantId },
        data: { stripeCustomerId: customerId },
      });
    }

    const webOrigin = this.config.get<string>('webOrigin');
    const session = await this.stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: priceId, quantity }],
      subscription_data: {
        trial_period_days:
          tenant.subscriptionStatus === SubscriptionStatus.TRIALING
            ? (this.config.get<number>('trialDays') ?? 14)
            : undefined,
        metadata: { tenantId, tier, interval },
      },
      success_url: `${webOrigin}/settings/billing?checkout=success`,
      cancel_url: `${webOrigin}/settings/billing?checkout=cancelled`,
      metadata: { tenantId, tier, interval, seats: String(quantity) },
    });
    return {
      simulated: false as const,
      checkoutUrl: session.url,
      sessionId: session.id,
      seats: quantity,
    };
  }

  /**
   * Keeps the Stripe subscription quantity aligned with the number of active
   * users, so adding or deactivating staff changes the bill on the next cycle.
   */
  async syncSeats(tenantId: string) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    if (tenant.plan === PlanTier.TRIAL) {
      const seats = await this.billableSeats(tenantId);
      await this.prisma.tenant.update({ where: { id: tenantId }, data: { billedSeats: seats } });
      return { seats, synced: false as const, reason: 'Trial plans are not billed' };
    }
    const seats = await this.chargeableSeats(tenantId, tenant.plan);
    await this.prisma.tenant.update({ where: { id: tenantId }, data: { billedSeats: seats } });

    if (!this.stripe || !tenant.stripeSubscription) {
      return {
        seats,
        synced: false as const,
        reason: 'Stripe is not configured for this environment',
      };
    }
    const subscription = await this.stripe.subscriptions.retrieve(tenant.stripeSubscription);
    const item = subscription.items.data[0];
    if (!item) {
      return { seats, synced: false as const, reason: 'Subscription has no billable item' };
    }
    await this.stripe.subscriptionItems.update(item.id, { quantity: seats });
    await this.audit.record({
      action: 'BILLING_SEATS_SYNCED',
      tenantId,
      entityType: 'tenant',
      entityId: tenantId,
      metadata: { seats },
    });
    return { seats, synced: true as const };
  }

  async billingPortal(tenantId: string) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    if (!this.stripe || !tenant.stripeCustomerId) {
      return { url: null, reason: 'Stripe is not configured for this environment' };
    }
    const session = await this.stripe.billingPortal.sessions.create({
      customer: tenant.stripeCustomerId,
      return_url: `${this.config.get<string>('webOrigin')}/settings/billing`,
    });
    return { url: session.url };
  }

  async cancel(tenantId: string) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    if (this.stripe && tenant.stripeSubscription) {
      await this.stripe.subscriptions.cancel(tenant.stripeSubscription);
    }
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { subscriptionStatus: SubscriptionStatus.CANCELED },
    });
    await this.audit.record({
      action: 'BILLING_CANCELED',
      tenantId,
      entityType: 'tenant',
      entityId: tenantId,
    });
    return { status: SubscriptionStatus.CANCELED };
  }

  /** Verifies and applies a Stripe webhook. */
  async handleWebhook(rawBody: Buffer, signature: string) {
    const webhookSecret = this.config.get<string>('stripe.webhookSecret');
    if (!this.stripe || !webhookSecret) {
      throw new BadRequestException('Stripe webhooks are not configured');
    }
    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    } catch (error) {
      this.logger.warn(`Rejected Stripe webhook: ${(error as Error).message}`);
      throw new BadRequestException('Invalid Stripe signature');
    }

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const tenantId = session.metadata?.tenantId;
        const tier = session.metadata?.tier as Exclude<PlanTier, 'TRIAL'> | undefined;
        const interval = session.metadata?.interval as BillingInterval | undefined;
        if (tenantId && tier && interval) {
          await this.applyPlan(tenantId, tier, interval, SubscriptionStatus.ACTIVE, {
            stripeSubscription:
              typeof session.subscription === 'string' ? session.subscription : undefined,
          });
        }
        break;
      }
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        const tenantId = subscription.metadata?.tenantId;
        if (tenantId) {
          await this.prisma.tenant.update({
            where: { id: tenantId },
            data: { subscriptionStatus: this.mapStatus(subscription.status) },
          });
        }
        break;
      }
      case 'invoice.paid':
      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        const tenant = invoice.customer
          ? await this.prisma.tenant.findFirst({
              where: {
                stripeCustomerId:
                  typeof invoice.customer === 'string' ? invoice.customer : undefined,
              },
            })
          : null;
        if (tenant) {
          await this.prisma.invoice.upsert({
            where: { stripeInvoiceId: invoice.id },
            create: {
              tenantId: tenant.id,
              stripeInvoiceId: invoice.id,
              amountDueCents: invoice.amount_due,
              amountPaidCents: invoice.amount_paid,
              currency: invoice.currency.toUpperCase(),
              status: invoice.status ?? 'open',
              hostedInvoiceUrl: invoice.hosted_invoice_url ?? undefined,
              periodStart: invoice.period_start ? new Date(invoice.period_start * 1000) : undefined,
              periodEnd: invoice.period_end ? new Date(invoice.period_end * 1000) : undefined,
            },
            update: {
              amountPaidCents: invoice.amount_paid,
              status: invoice.status ?? 'open',
            },
          });
          if (event.type === 'invoice.payment_failed') {
            await this.prisma.tenant.update({
              where: { id: tenant.id },
              data: { subscriptionStatus: SubscriptionStatus.PAST_DUE },
            });
          }
        }
        break;
      }
      default:
        this.logger.debug(`Unhandled Stripe event ${event.type}`);
    }
    await this.audit.record({ action: 'BILLING_WEBHOOK', metadata: { type: event.type } });
    return { received: true as const };
  }

  private async applyPlan(
    tenantId: string,
    tier: Exclude<PlanTier, 'TRIAL'>,
    interval: BillingInterval,
    status: SubscriptionStatus,
    extra?: { stripeSubscription?: string },
  ) {
    const plan = PLANS[tier];
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        plan: tier,
        billingInterval: interval,
        subscriptionStatus: status,
        seats: plan.seats,
        billedSeats: await this.chargeableSeats(tenantId, tier),
        stripeSubscription: extra?.stripeSubscription,
      },
    });
    await this.audit.record({
      action: 'BILLING_PLAN_CHANGED',
      tenantId,
      entityType: 'tenant',
      entityId: tenantId,
      metadata: { tier, interval, status },
    });
  }

  private mapStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
    switch (status) {
      case 'active':
        return SubscriptionStatus.ACTIVE;
      case 'trialing':
        return SubscriptionStatus.TRIALING;
      case 'past_due':
      case 'unpaid':
        return SubscriptionStatus.PAST_DUE;
      default:
        return SubscriptionStatus.CANCELED;
    }
  }
}
