/**
 * Demo seed: one firm with two offices, a full staff roster (owner, lawyer,
 * tele-callers, filing manager), leads from every channel at different funnel
 * stages, an open case with checklist and deadlines, and the stock automations.
 *
 * Safe to re-run: every write is keyed by a natural unique constraint.
 */
import {
  AppointmentStatus,
  CaseStatus,
  CaseType,
  Channel,
  ConsultationType,
  ContactStatus,
  ContactType,
  Direction,
  FilingStage,
  LeadSource,
  MessageStatus,
  PaymentStatus,
  PlanTier,
  Priority,
  PrismaClient,
  Role,
  SubscriptionStatus,
  TaskStatus,
  UserStatus,
} from '@prisma/client';
import { hash } from 'bcryptjs';
import { CASE_TEMPLATES } from '../src/modules/cases/checklist-templates';
import { WORKFLOW_TEMPLATES } from '../src/modules/workflows/workflow-templates';

const prisma = new PrismaClient();
const DEMO_PASSWORD = process.env.SEED_PASSWORD ?? 'MapleDemo!2024';

/**
 * Sets a tenant counter to the highest number already present on contacts so
 * `NumberingService` continues the sequence instead of restarting from 1.
 */
async function syncCounter(
  tenantId: string,
  counter: 'lead' | 'client',
  field: 'leadNumber' | 'clientNumber',
  prefix: string,
) {
  const contacts = await prisma.contact.findMany({
    where: { tenantId, [field]: { startsWith: prefix } },
    select: { [field]: true },
  });
  const highest = contacts.reduce((max, row) => {
    const value = Number.parseInt(String(row[field as keyof typeof row]).slice(prefix.length), 10);
    return Number.isFinite(value) && value > max ? value : max;
  }, 0);
  if (highest === 0) return;
  await prisma.tenantCounter.upsert({
    where: { tenantId_name: { tenantId, name: counter } },
    create: { tenantId, name: counter, value: highest },
    update: { value: highest },
  });
}

async function main() {
  const passwordHash = await hash(DEMO_PASSWORD, 12);

  const tenant = await prisma.tenant.upsert({
    where: { slug: 'maple-law' },
    update: {},
    create: {
      name: 'Maple Immigration Law',
      slug: 'maple-law',
      plan: PlanTier.FIRM,
      subscriptionStatus: SubscriptionStatus.ACTIVE,
      seats: 10,
      billedSeats: 5,
      consultationFeeCents: 20000,
      twilioNumber: '+16475550100',
      whatsappNumber: '+16475550100',
      primaryColor: '#B91C1C',
    },
  });

  const toronto = await prisma.office.upsert({
    where: { tenantId_name: { tenantId: tenant.id, name: 'Toronto (head office)' } },
    update: {},
    create: {
      tenantId: tenant.id,
      name: 'Toronto (head office)',
      city: 'Toronto',
      province: 'ON',
      addressLine: '199 Bay Street, Suite 4000',
      postalCode: 'M5L 1A9',
      phone: '+16475550100',
      isPrimary: true,
    },
  });
  const surrey = await prisma.office.upsert({
    where: { tenantId_name: { tenantId: tenant.id, name: 'Surrey' } },
    update: {},
    create: {
      tenantId: tenant.id,
      name: 'Surrey',
      city: 'Surrey',
      province: 'BC',
      addressLine: '10362 King George Blvd',
      postalCode: 'V3T 2W5',
      phone: '+16045550111',
    },
  });

  const staff = [
    {
      email: 'owner@maplelaw.example',
      firstName: 'Priya',
      lastName: 'Sharma',
      role: Role.FIRM_OWNER,
      title: 'Managing Lawyer',
      officeId: toronto.id,
      callerId: '+16475550101',
    },
    {
      email: 'lawyer@maplelaw.example',
      firstName: 'Daniel',
      lastName: 'Okafor',
      role: Role.LAWYER,
      title: 'Immigration Lawyer',
      officeId: toronto.id,
      callerId: '+16475550102',
    },
    {
      email: 'telecaller1@maplelaw.example',
      firstName: 'Aisha',
      lastName: 'Khan',
      role: Role.TELECALLER,
      title: 'Intake Advisor',
      officeId: toronto.id,
      callerId: '+16475550103',
    },
    {
      email: 'telecaller2@maplelaw.example',
      firstName: 'Marco',
      lastName: 'Silva',
      role: Role.TELECALLER,
      title: 'Intake Advisor',
      officeId: surrey.id,
      callerId: '+16045550112',
    },
    {
      email: 'filing@maplelaw.example',
      firstName: 'Grace',
      lastName: 'Lam',
      role: Role.FILING_MANAGER,
      title: 'Filing Manager',
      officeId: toronto.id,
      callerId: '+16475550104',
    },
  ];

  const users = new Map<Role | string, { id: string }>();
  for (const member of staff) {
    const user = await prisma.user.upsert({
      where: { tenantId_email: { tenantId: tenant.id, email: member.email } },
      update: { officeId: member.officeId, callerId: member.callerId },
      create: {
        tenantId: tenant.id,
        passwordHash,
        status: UserStatus.ACTIVE,
        ...member,
      },
    });
    users.set(member.email, user);
  }
  const owner = users.get('owner@maplelaw.example')!;
  const lawyer = users.get('lawyer@maplelaw.example')!;
  const telecallerA = users.get('telecaller1@maplelaw.example')!;
  const telecallerB = users.get('telecaller2@maplelaw.example')!;
  const filingManager = users.get('filing@maplelaw.example')!;

  // Automations shipped with every firm.
  for (const template of WORKFLOW_TEMPLATES) {
    await prisma.workflow.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name: template.name } },
      update: {},
      create: {
        tenantId: tenant.id,
        name: template.name,
        description: template.description,
        triggerType: template.triggerType,
        graph: template.graph as object,
        enabled: true,
        createdById: owner.id,
      },
    });
  }

  let leadCounter = 0;
  let clientCounter = 0;
  const nextLeadNumber = () => `LEAD-${String(++leadCounter).padStart(6, '0')}`;
  const nextClientNumber = () => `CL-${String(++clientCounter).padStart(6, '0')}`;

  const leads = [
    {
      email: 'rahul.verma@example.com',
      firstName: 'Rahul',
      lastName: 'Verma',
      phone: '+919812345670',
      leadSource: LeadSource.META_ADS,
      status: ContactStatus.NEW,
      telecallerId: telecallerA.id,
      officeId: toronto.id,
      countryOfCitizenship: 'India',
      inquiry: 'Software engineer with 6 years experience, IELTS 8.0, looking at Express Entry.',
      score: 82,
    },
    {
      email: 'maria.santos@example.com',
      firstName: 'Maria',
      lastName: 'Santos',
      phone: '+5511998877665',
      leadSource: LeadSource.WHATSAPP,
      status: ContactStatus.CONTACTED,
      telecallerId: telecallerA.id,
      officeId: toronto.id,
      countryOfCitizenship: 'Brazil',
      inquiry: 'Spousal sponsorship — husband is a Canadian citizen living in Toronto.',
      score: 74,
    },
    {
      email: 'chen.wei@example.com',
      firstName: 'Wei',
      lastName: 'Chen',
      phone: '+8613800138000',
      leadSource: LeadSource.WALK_IN,
      status: ContactStatus.CONSULTATION_BOOKED,
      telecallerId: telecallerB.id,
      officeId: surrey.id,
      countryOfCitizenship: 'China',
      inquiry: 'Study permit refused once, wants to reapply for a masters programme in BC.',
      score: 61,
    },
    {
      email: 'amara.obi@example.com',
      firstName: 'Amara',
      lastName: 'Obi',
      phone: '+2348012345678',
      leadSource: LeadSource.REFERRAL,
      status: ContactStatus.RETAINER_SENT,
      telecallerId: telecallerB.id,
      officeId: surrey.id,
      countryOfCitizenship: 'Nigeria',
      inquiry: 'Employer in Alberta wants to hire me — need a closed work permit and LMIA advice.',
      score: 88,
    },
  ];

  for (const lead of leads) {
    const { inquiry, ...rest } = lead;
    const existing = await prisma.contact.findFirst({
      where: { tenantId: tenant.id, email: lead.email },
    });
    if (existing) {
      continue;
    }
    await prisma.contact.create({
      data: {
        tenantId: tenant.id,
        leadNumber: nextLeadNumber(),
        type: ContactType.LEAD,
        consentToContact: true,
        ownerId: lawyer.id,
        assignedAt: new Date(),
        intakeAnswers: { inquiry },
        lastActivityAt: new Date(),
        ...rest,
      },
    });
  }

  const bookedLead = await prisma.contact.findFirst({
    where: { tenantId: tenant.id, email: 'chen.wei@example.com' },
  });
  if (bookedLead) {
    const startsAt = new Date(Date.now() + 2 * 86_400_000);
    const existing = await prisma.appointment.findFirst({
      where: { tenantId: tenant.id, contactId: bookedLead.id },
    });
    if (!existing) {
      await prisma.appointment.create({
        data: {
          tenantId: tenant.id,
          title: 'Paid consultation — study permit refusal',
          startsAt,
          endsAt: new Date(startsAt.getTime() + 45 * 60_000),
          status: AppointmentStatus.SCHEDULED,
          consultationType: ConsultationType.PAID,
          feeCents: 20000,
          paymentStatus: PaymentStatus.PAID,
          paymentRef: 'demo_pi_001',
          hostId: lawyer.id,
          contactId: bookedLead.id,
          meetingUrl: 'https://meet.jit.si/maple-demo-consult',
        },
      });
    }
    await prisma.callLog.create({
      data: {
        tenantId: tenant.id,
        contactId: bookedLead.id,
        userId: telecallerB.id,
        direction: Direction.OUTBOUND,
        fromNumber: '+16045550112',
        toNumber: bookedLead.phone ?? '+8613800138000',
        status: 'completed',
        outcome: 'CONSULTATION_BOOKED',
        durationSeconds: 412,
        notes: 'Explained refusal grounds, booked a paid consultation with Daniel.',
      },
    });
  }

  // A converted client with an open case in document collection.
  const client =
    (await prisma.contact.findFirst({
      where: { tenantId: tenant.id, email: 'sofia.rossi@example.com' },
    })) ??
    (await prisma.contact.create({
      data: {
        tenantId: tenant.id,
        leadNumber: nextLeadNumber(),
        clientNumber: nextClientNumber(),
        type: ContactType.CLIENT,
        status: ContactStatus.ACTIVE,
        firstName: 'Sofia',
        lastName: 'Rossi',
        email: 'sofia.rossi@example.com',
        phone: '+390612345678',
        leadSource: LeadSource.WEBSITE,
        countryOfCitizenship: 'Italy',
        countryOfResidence: 'Italy',
        consentToContact: true,
        ownerId: lawyer.id,
        telecallerId: telecallerA.id,
        officeId: toronto.id,
        assignedAt: new Date(),
        score: 91,
        lastActivityAt: new Date(),
      },
    }));

  const existingCase = await prisma.case.findFirst({
    where: { tenantId: tenant.id, contactId: client.id },
  });
  const immigrationCase =
    existingCase ??
    (await prisma.case.create({
      data: {
        tenantId: tenant.id,
        fileNumber: 'MIL-2024-0001',
        caseType: CaseType.EXPRESS_ENTRY,
        status: CaseStatus.DOCUMENT_COLLECTION,
        filingStage: FilingStage.DOCUMENT_COLLECTION,
        priority: Priority.HIGH,
        summary: 'CRS 482. Awaiting ECA and police certificates before profile submission.',
        contactId: client.id,
        assignedToId: lawyer.id,
        filingManagerId: filingManager.id,
        officeId: toronto.id,
        feeQuotedCents: 550000,
      },
    }));

  for (const item of CASE_TEMPLATES[CaseType.EXPRESS_ENTRY].requirements) {
    const existing = await prisma.caseRequirement.findFirst({
      where: { caseId: immigrationCase.id, name: item.name },
    });
    if (existing) {
      continue;
    }
    await prisma.caseRequirement.create({
      data: {
        tenantId: tenant.id,
        caseId: immigrationCase.id,
        name: item.name,
        description: item.description,
        required: item.required,
        dueAt: item.dueInDays ? new Date(Date.now() + item.dueInDays * 86_400_000) : undefined,
      },
    });
  }

  const taskTitle = 'Chase ECA report from WES';
  const existingTask = await prisma.task.findFirst({
    where: { tenantId: tenant.id, title: taskTitle },
  });
  if (!existingTask) {
    await prisma.task.create({
      data: {
        tenantId: tenant.id,
        title: taskTitle,
        description: 'Client uploaded transcripts; ECA still outstanding. Follow up weekly.',
        status: TaskStatus.TODO,
        priority: Priority.HIGH,
        dueAt: new Date(Date.now() + 3 * 86_400_000),
        assignedToId: filingManager.id,
        caseId: immigrationCase.id,
        contactId: client.id,
      },
    });
  }

  const existingDeadline = await prisma.caseDeadline.findFirst({
    where: { caseId: immigrationCase.id },
  });
  if (!existingDeadline) {
    await prisma.caseDeadline.create({
      data: {
        tenantId: tenant.id,
        caseId: immigrationCase.id,
        title: 'Express Entry profile expiry',
        dueAt: new Date(Date.now() + 21 * 86_400_000),
        isStatutory: true,
        description: 'Profile must be refreshed or submitted before expiry.',
      },
    });
  }

  const existingMessage = await prisma.communication.findFirst({
    where: { tenantId: tenant.id, contactId: client.id },
  });
  if (!existingMessage) {
    await prisma.communication.create({
      data: {
        tenantId: tenant.id,
        channel: Channel.PORTAL,
        direction: Direction.INBOUND,
        status: MessageStatus.DELIVERED,
        body: 'I uploaded my passport and transcripts. WES says the ECA will be ready next week.',
        contactId: client.id,
        caseId: immigrationCase.id,
        sentAt: new Date(),
      },
    });
  }

  // Advance the tenant counters past the seeded numbers so the first lead or
  // client created through the API cannot collide with seeded rows.
  await syncCounter(tenant.id, 'lead', 'leadNumber', 'LEAD-');
  await syncCounter(tenant.id, 'client', 'clientNumber', 'CL-');

  console.log(`Seeded ${tenant.name}`);
  console.log(`  Sign in: owner@maplelaw.example / ${DEMO_PASSWORD}`);
  console.log('  Also: lawyer@, telecaller1@, telecaller2@, filing@maplelaw.example');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
