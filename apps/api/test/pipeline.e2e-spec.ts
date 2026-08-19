import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'node:crypto';
import { PrismaClient, Role, UserStatus } from '@prisma/client';
import { hash } from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';

/**
 * Walks the firm's real operating pipeline end to end: public lead capture →
 * tele-caller ownership → consultation → retainer signature → case + filing
 * handoff, plus the tenant isolation guarantees that protect it.
 */
describe('lead-to-filing pipeline (e2e)', () => {
  const prisma = new PrismaClient();
  const suffix = Date.now().toString(36);
  const slug = `e2e-firm-${suffix}`;
  const ownerEmail = `owner-${suffix}@e2e.example`;
  // Generated per run so no credential is ever hardcoded in the repository;
  // the suffix only satisfies the complexity rules enforced on registration.
  const complexitySuffix = ['A', 'a', '1', '!'].join('');
  const password = `${randomBytes(12).toString('base64url')}${complexitySuffix}`;

  let app: INestApplication;
  let http: request.SuperTest<request.Test>;
  let accessToken: string;
  let tenantId: string;
  let telecallerId: string;
  let filingManagerId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
    http = request(app.getHttpServer()) as unknown as request.SuperTest<request.Test>;

    const registration = await http
      .post('/api/auth/register')
      .send({
        firmName: `E2E Immigration ${suffix}`,
        slug,
        email: ownerEmail,
        password,
        firstName: 'Owner',
        lastName: 'Test',
      })
      .expect(201);
    accessToken = registration.body.tokens.accessToken as string;
    tenantId = registration.body.user.tenantId as string;

    const passwordHash = await hash(password, 4);
    const telecaller = await prisma.user.create({
      data: {
        tenantId,
        email: `caller-${suffix}@e2e.example`,
        passwordHash,
        firstName: 'Aisha',
        lastName: 'Caller',
        role: Role.TELECALLER,
        status: UserStatus.ACTIVE,
      },
    });
    telecallerId = telecaller.id;
    const filingManager = await prisma.user.create({
      data: {
        tenantId,
        email: `filing-${suffix}@e2e.example`,
        passwordHash,
        firstName: 'Grace',
        lastName: 'Filer',
        role: Role.FILING_MANAGER,
        status: UserStatus.ACTIVE,
      },
    });
    filingManagerId = filingManager.id;
  });

  afterAll(async () => {
    await prisma.tenant.deleteMany({ where: { slug } });
    await prisma.$disconnect();
    await app.close();
  });

  const auth = () => ({ Authorization: `Bearer ${accessToken}` });

  let contactId: string;
  let leadNumber: string;

  it('captures a Meta lead through the public endpoint and generates a lead id', async () => {
    const response = await http
      .post(`/api/public/leads/${slug}`)
      .send({
        firstName: 'Rahul',
        lastName: 'Verma',
        email: `rahul-${suffix}@e2e.example`,
        phone: '+919812345670',
        leadSource: 'META_ADS',
        sourceDetail: 'meta-lead-ads',
        inquiry: 'Express Entry enquiry, 6 years experience, IELTS 8.0',
      })
      .expect(201);

    expect(response.body.duplicate).toBe(false);
    expect(response.body.leadNumber).toMatch(/^LEAD-\d{6}$/);
    contactId = response.body.contactId as string;
    leadNumber = response.body.leadNumber as string;
  });

  it('treats a repeat enquiry as a duplicate instead of a second lead', async () => {
    const response = await http
      .post(`/api/public/leads/${slug}`)
      .send({
        firstName: 'Rahul',
        lastName: 'Verma',
        email: `rahul-${suffix}@e2e.example`,
        leadSource: 'WHATSAPP',
      })
      .expect(201);

    expect(response.body.duplicate).toBe(true);
    expect(response.body.leadNumber).toBe(leadNumber);
  });

  it('locks tele-caller ownership once assigned', async () => {
    const contact = await prisma.contact.update({
      where: { id: contactId },
      data: { telecallerId: null, assignedAt: null },
    });
    expect(contact.telecallerId).toBeNull();

    await http
      .post(`/api/contacts/${contactId}/assign`)
      .set(auth())
      .send({ telecallerId })
      .expect(201);

    // Same owner is idempotent, a different owner is refused.
    await http
      .post(`/api/contacts/${contactId}/assign`)
      .set(auth())
      .send({ telecallerId })
      .expect(201);

    const other = await prisma.user.findFirstOrThrow({
      where: { tenantId, role: Role.FIRM_OWNER },
    });
    await http
      .post(`/api/contacts/${contactId}/assign`)
      .set(auth())
      .send({ telecallerId: other.id })
      .expect(409);

    await http
      .patch(`/api/contacts/${contactId}`)
      .set(auth())
      .send({ telecallerId: other.id })
      .expect(409);
  });

  it('logs a call outcome against the lead', async () => {
    await http
      .post('/api/calls/log')
      .set(auth())
      .send({
        contactId,
        outcome: 'CONSULTATION_BOOKED',
        durationSeconds: 240,
        notes: 'Wants to proceed',
      })
      .expect(201);

    const calls = await http.get(`/api/calls?contactId=${contactId}`).set(auth()).expect(200);
    expect(calls.body).toHaveLength(1);
    expect(calls.body[0].outcome).toBe('CONSULTATION_BOOKED');
  });

  it('books a paid consultation and records the payment', async () => {
    const startsAt = new Date(Date.now() + 86_400_000);
    const appointment = await http
      .post('/api/appointments')
      .set(auth())
      .send({
        title: 'Paid consultation — Rahul Verma',
        startsAt: startsAt.toISOString(),
        endsAt: new Date(startsAt.getTime() + 45 * 60_000).toISOString(),
        contactId,
        consultationType: 'PAID',
        feeCents: 20000,
      })
      .expect(201);

    expect(appointment.body.consultationType).toBe('PAID');
    expect(appointment.body.paymentStatus).toBe('PENDING');

    const paid = await http
      .post(`/api/appointments/${appointment.body.id}/mark-paid`)
      .set(auth())
      .send({ paymentReference: 'pi_e2e_test' })
      .expect(201);
    expect(paid.body.paymentStatus).toBe('PAID');
  });

  it('opens the case, checklist and filing handoff when the retainer is signed', async () => {
    const retainer = await http
      .post('/api/retainers')
      .set(auth())
      .send({ contactId, caseType: 'EXPRESS_ENTRY', feeCents: 550000 })
      .expect(201);

    await http.post(`/api/retainers/${retainer.body.id}/send`).set(auth()).expect(201);

    const token = retainer.body.signToken as string;
    const publicView = await http.get(`/api/retainers/public/${token}`).expect(200);
    expect(publicView.body.body).toContain('Express Entry');

    const signed = await http
      .post(`/api/retainers/public/${token}/sign`)
      .send({ signerName: 'Rahul Verma' })
      .expect(201);
    expect(signed.body.caseId).toBeTruthy();

    const contact = await prisma.contact.findUniqueOrThrow({ where: { id: contactId } });
    expect(contact.type).toBe('CLIENT');
    expect(contact.clientNumber).toMatch(/^CL-\d{6}$/);

    const immigrationCase = await prisma.case.findFirstOrThrow({
      where: { contactId },
      include: { requirements: true },
    });
    expect(immigrationCase.filingStage).toBe('DOCUMENT_COLLECTION');
    expect(immigrationCase.filingManagerId).toBe(filingManagerId);
    expect(immigrationCase.requirements.length).toBeGreaterThan(0);

    // Re-signing the same agreement is rejected.
    await http
      .post(`/api/retainers/public/${token}/sign`)
      .send({ signerName: 'Rahul Verma' })
      .expect(400);
  });

  it('bills only active staff seats, never the client portal login', async () => {
    const subscription = await http.get('/api/billing/subscription').set(auth()).expect(200);
    expect(subscription.body.pricingModel).toBe('per-active-user-per-month');
    expect(subscription.body.billableSeats).toBe(3);
  });

  it("keeps another firm out of this firm's records", async () => {
    const otherSlug = `e2e-other-${suffix}`;
    const other = await http
      .post('/api/auth/register')
      .send({
        firmName: `Other Firm ${suffix}`,
        slug: otherSlug,
        email: `other-${suffix}@e2e.example`,
        password,
        firstName: 'Other',
        lastName: 'Owner',
      })
      .expect(201);
    const otherToken = other.body.tokens.accessToken as string;

    await http
      .get(`/api/contacts/${contactId}`)
      .set({ Authorization: `Bearer ${otherToken}` })
      .expect(404);

    const list = await http
      .get('/api/contacts')
      .set({ Authorization: `Bearer ${otherToken}` })
      .expect(200);
    expect(list.body.items).toHaveLength(0);

    await prisma.tenant.deleteMany({ where: { slug: otherSlug } });
  });

  it('rejects unauthenticated access to firm data', async () => {
    await http.get('/api/contacts').expect(401);
  });
});
