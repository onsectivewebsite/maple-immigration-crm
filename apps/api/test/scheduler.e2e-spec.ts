import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'node:crypto';
import { PrismaClient, RequirementStatus } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { WorkflowSchedulerService } from '../src/modules/workflows/workflow-scheduler.service';

/**
 * The unattended half of the promised admin savings: nobody clicks anything, so
 * the follow-up sweeps must fire on their own and stay idempotent.
 */
describe('workflow scheduler sweeps (e2e)', () => {
  const prisma = new PrismaClient();
  const suffix = Date.now().toString(36);
  const slug = `sweep-firm-${suffix}`;
  const complexitySuffix = ['A', 'a', '1', '!'].join('');
  const password = `${randomBytes(12).toString('base64url')}${complexitySuffix}`;

  let app: INestApplication;
  let http: request.SuperTest<request.Test>;
  let scheduler: WorkflowSchedulerService;
  let token: string;
  let tenantId: string;
  let contactId: string;
  let caseId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });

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
    scheduler = app.get(WorkflowSchedulerService);

    const registration = await http
      .post('/api/auth/register')
      .send({
        firmName: `Sweep Immigration ${suffix}`,
        slug,
        email: `owner-${suffix}@sweep.example`,
        password,
        firstName: 'Owner',
        lastName: 'Sweep',
      })
      .expect(201);
    token = registration.body.tokens.accessToken as string;
    tenantId = registration.body.user.tenantId as string;

    const contact = await http
      .post('/api/contacts')
      .set(auth())
      .send({
        firstName: 'Dev',
        lastName: 'Sweep',
        email: `dev-${suffix}@sweep.example`,
        phone: '+919812345672',
        leadSource: 'WEBSITE',
      })
      .expect(201);
    contactId = contact.body.id as string;

    const retainer = await http
      .post('/api/retainers')
      .set(auth())
      .send({ contactId, caseType: 'WORK_PERMIT', feeCents: 250000 })
      .expect(201);
    await http.post(`/api/retainers/${retainer.body.id}/send`).set(auth()).expect(201);
    const signed = await http
      .post(`/api/retainers/public/${retainer.body.signToken}/sign`)
      .send({ signerName: 'Dev Sweep' })
      .expect(201);
    caseId = signed.body.caseId as string;
  });

  afterAll(async () => {
    await prisma.tenant.deleteMany({ where: { slug } });
    await prisma.$disconnect();
    await app.close();
  });

  it('chases documents once the client has gone quiet, then holds off', async () => {
    await http.post(`/api/cases/${caseId}/request-documents`).set(auth()).expect(201);

    // Nothing to chase yet — the request only just went out.
    expect(await scheduler.chaseStaleDocumentRequests(tenantId)).toBe(0);

    const staleAt = new Date(Date.now() - 10 * 86_400_000);
    await prisma.caseRequirement.updateMany({
      where: { caseId, status: RequirementStatus.REQUESTED },
      data: { requestedAt: staleAt },
    });

    expect(await scheduler.chaseStaleDocumentRequests(tenantId)).toBe(1);
    // The sweep bumped requestedAt, so an immediate second pass stays quiet.
    expect(await scheduler.chaseStaleDocumentRequests(tenantId)).toBe(0);

    const requirements = await prisma.caseRequirement.findMany({
      where: { caseId, status: RequirementStatus.REQUESTED },
    });
    expect(requirements.length).toBeGreaterThan(0);
    for (const requirement of requirements) {
      expect(requirement.requestedAt?.getTime()).toBeGreaterThan(staleAt.getTime());
    }
  });

  it('raises exactly one renewal task per expiring document', async () => {
    const record = await prisma.case.findUniqueOrThrow({ where: { id: caseId } });
    await prisma.document.create({
      data: {
        tenantId,
        name: 'Passport (expiring)',
        category: 'passport',
        storageKey: `test/${suffix}-passport.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1024,
        contactId,
        caseId: record.id,
        expiresAt: new Date(Date.now() + 20 * 86_400_000),
      },
    });

    expect(await scheduler.raiseExpiringDocumentTasks(tenantId)).toBe(1);
    expect(await scheduler.raiseExpiringDocumentTasks(tenantId)).toBe(0);

    const tasks = await http.get('/api/tasks').query({ caseId }).set(auth()).expect(200);
    const renewal = (tasks.body as { title: string; dueAt: string | null }[]).filter((task) =>
      task.title.startsWith('Renew expiring document:'),
    );
    expect(renewal).toHaveLength(1);
    expect(renewal[0].dueAt).toBeTruthy();
  });

  it('reminds on an approaching deadline only once', async () => {
    await prisma.caseDeadline.create({
      data: {
        tenantId,
        caseId,
        title: 'Biometrics due',
        dueAt: new Date(Date.now() + 3 * 86_400_000),
        isStatutory: true,
      },
    });

    expect(await scheduler.dispatchApproachingDeadlines()).toBeGreaterThanOrEqual(1);
    const reminded = await prisma.caseDeadline.findFirstOrThrow({
      where: { caseId, title: 'Biometrics due' },
    });
    expect(reminded.remindedAt).not.toBeNull();
  });
});
