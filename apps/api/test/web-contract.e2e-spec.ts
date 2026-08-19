import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'node:crypto';
import { PrismaClient, Role, UserStatus } from '@prisma/client';
import { hash } from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';

/**
 * Guards the response shapes `apps/web` reads. Every field asserted here is one
 * a page destructures directly, so a rename on either side fails the build
 * instead of blanking or crashing a screen at runtime (how the first round of
 * browser testing found seven separate defects).
 */
describe('web/API response contracts (e2e)', () => {
  const prisma = new PrismaClient();
  const suffix = Date.now().toString(36);
  const slug = `contract-firm-${suffix}`;
  const complexitySuffix = ['A', 'a', '1', '!'].join('');
  const password = `${randomBytes(12).toString('base64url')}${complexitySuffix}`;

  let app: INestApplication;
  let http: request.SuperTest<request.Test>;
  let ownerToken: string;
  let telecallerToken: string;
  let tenantId: string;
  let telecallerId: string;
  let filingManagerId: string;
  let contactId: string;
  let caseId: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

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
        firmName: `Contract Immigration ${suffix}`,
        slug,
        email: `owner-${suffix}@contract.example`,
        password,
        firstName: 'Owner',
        lastName: 'Contract',
      })
      .expect(201);
    ownerToken = registration.body.tokens.accessToken as string;
    tenantId = registration.body.user.tenantId as string;

    const passwordHash = await hash(password, 4);
    const telecallerEmail = `caller-${suffix}@contract.example`;
    const telecaller = await prisma.user.create({
      data: {
        tenantId,
        email: telecallerEmail,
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
        email: `filing-${suffix}@contract.example`,
        passwordHash,
        firstName: 'Grace',
        lastName: 'Filer',
        role: Role.FILING_MANAGER,
        status: UserStatus.ACTIVE,
      },
    });
    filingManagerId = filingManager.id;

    const login = await http
      .post('/api/auth/login')
      .send({ email: telecallerEmail, password })
      .expect(201);
    telecallerToken = login.body.tokens.accessToken as string;

    const contact = await http
      .post('/api/contacts')
      .set(auth(ownerToken))
      .send({
        firstName: 'Priya',
        lastName: 'Sharma',
        email: `priya-${suffix}@contract.example`,
        phone: '+919812345671',
        leadSource: 'REFERRAL',
        telecallerId,
      })
      .expect(201);
    contactId = contact.body.id as string;

    const retainer = await http
      .post('/api/retainers')
      .set(auth(ownerToken))
      .send({ contactId, caseType: 'FAMILY_SPONSORSHIP', feeCents: 400000 })
      .expect(201);
    await http.post(`/api/retainers/${retainer.body.id}/send`).set(auth(ownerToken)).expect(201);
    const signed = await http
      .post(`/api/retainers/public/${retainer.body.signToken}/sign`)
      .send({ signerName: 'Priya Sharma' })
      .expect(201);
    caseId = signed.body.caseId as string;
  });

  afterAll(async () => {
    await prisma.tenant.deleteMany({ where: { slug } });
    await prisma.$disconnect();
    await app.close();
  });

  it('returns the nested token pair the auth provider stores', async () => {
    const response = await http
      .post('/api/auth/login')
      .send({ email: `owner-${suffix}@contract.example`, password })
      .expect(201);

    expect(response.body).toMatchObject({
      mfaRequired: false,
      tokens: {
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
        expiresIn: expect.any(Number),
      },
      user: { id: expect.any(String), role: 'FIRM_OWNER', tenantId },
    });
  });

  it('serves the firm profile the settings page loads from /tenant', async () => {
    const response = await http.get('/api/tenant').set(auth(ownerToken)).expect(200);

    expect(response.body).toMatchObject({
      id: tenantId,
      name: expect.any(String),
      slug,
      soloPractitioner: expect.any(Boolean),
      consultationFeeCents: expect.any(Number),
      primaryColor: expect.any(String),
      plan: expect.any(String),
      billedSeats: expect.any(Number),
    });
    expect(response.body).toHaveProperty('twilioNumber');
    expect(response.body).toHaveProperty('whatsappNumber');
  });

  it('includes the assigned tele-caller and office on a lead record', async () => {
    const response = await http.get(`/api/contacts/${contactId}`).set(auth(ownerToken)).expect(200);

    expect(response.body).toMatchObject({
      leadNumber: expect.stringMatching(/^LEAD-\d{6}$/),
      clientNumber: expect.stringMatching(/^CL-\d{6}$/),
      telecaller: { id: telecallerId, firstName: 'Aisha', lastName: 'Caller' },
    });
    expect(response.body).toHaveProperty('office');
  });

  it('includes the filing manager and requirements on a case record', async () => {
    const response = await http.get(`/api/cases/${caseId}`).set(auth(ownerToken)).expect(200);

    expect(response.body).toMatchObject({
      fileNumber: expect.any(String),
      filingStage: 'DOCUMENT_COLLECTION',
      filingManager: { id: filingManagerId, firstName: 'Grace' },
    });
    expect(Array.isArray(response.body.requirements)).toBe(true);
  });

  it('reports call volume as an object, not a bare grouping', async () => {
    await http
      .post('/api/calls/log')
      .set(auth(ownerToken))
      .send({ contactId, outcome: 'CONNECTED', durationSeconds: 120 })
      .expect(201);

    const response = await http.get('/api/calls/stats').set(auth(ownerToken)).expect(200);

    expect(response.body).toMatchObject({
      totalCalls: expect.any(Number),
      connected: expect.any(Number),
      byOutcome: expect.any(Array),
      byAgent: expect.any(Array),
    });
    expect(response.body.byAgent[0]).toMatchObject({
      id: expect.any(String),
      name: expect.any(String),
      calls: expect.any(Number),
      talkTimeSeconds: expect.any(Number),
    });
  });

  it('prices seats and returns invoices with amountDueCents', async () => {
    const response = await http.get('/api/billing/subscription').set(auth(ownerToken)).expect(200);

    expect(response.body).toMatchObject({
      pricingModel: 'per-active-user-per-month',
      billableSeats: expect.any(Number),
      perSeatCents: expect.any(Number),
      recurringTotalCents: expect.any(Number),
      invoices: expect.any(Array),
    });
    for (const invoice of response.body.invoices) {
      expect(invoice).toMatchObject({
        id: expect.any(String),
        amountDueCents: expect.any(Number),
        amountPaidCents: expect.any(Number),
        currency: expect.any(String),
        status: expect.any(String),
      });
    }
  });

  it('lets a tele-caller load their own dashboard', async () => {
    const response = await http.get('/api/dashboard/me').set(auth(telecallerToken)).expect(200);
    expect(response.body).toBeDefined();
  });

  it('returns a ready-to-share invite url for staff and portal invitations', async () => {
    const staff = await http
      .post('/api/users/invite')
      .set(auth(ownerToken))
      .send({
        email: `invited-${suffix}@contract.example`,
        firstName: 'Ivy',
        lastName: 'Invited',
        role: 'TELECALLER',
      })
      .expect(201);
    expect(staff.body.inviteUrl).toContain(staff.body.inviteToken);

    const portal = await http
      .post(`/api/contacts/${contactId}/portal-invite`)
      .set(auth(ownerToken))
      .send({})
      .expect(201);
    expect(portal.body.inviteUrl).toContain(portal.body.inviteToken);

    // The client then activates the login and sees their outstanding documents.
    const clientPassword = `${randomBytes(12).toString('base64url')}${complexitySuffix}`;
    await http
      .post('/api/users/accept-invite')
      .send({ token: portal.body.inviteToken, password: clientPassword })
      .expect(201);
    const clientLogin = await http
      .post('/api/auth/login')
      .send({ email: portal.body.email, password: clientPassword })
      .expect(201);
    const clientToken = clientLogin.body.tokens.accessToken as string;

    const overview = await http.get('/api/portal/overview').set(auth(clientToken)).expect(200);
    expect(overview.body.client).toMatchObject({
      firstName: 'Priya',
      lastName: 'Sharma',
      clientNumber: expect.stringMatching(/^CL-\d{6}$/),
    });
    expect(overview.body.firm).toMatchObject({ name: expect.any(String) });
    expect(overview.body.cases[0]).toMatchObject({
      id: caseId,
      fileNumber: expect.any(String),
      status: expect.any(String),
      filingStage: expect.any(String),
      outstandingRequirements: expect.any(Array),
    });
  });
});
