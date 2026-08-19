import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { authenticator } from 'otplib';
import request from 'supertest';
import { AppModule } from '../src/app.module';

/**
 * Covers the account-security surface a firm owner is contractually promised:
 * TOTP enrollment, the two-step login it forces, and refresh-token rotation.
 */
describe('authentication hardening (e2e)', () => {
  const prisma = new PrismaClient();
  const suffix = Date.now().toString(36);
  const slug = `mfa-firm-${suffix}`;
  const email = `owner-${suffix}@mfa.example`;
  const complexitySuffix = ['A', 'a', '1', '!'].join('');
  const password = `${randomBytes(12).toString('base64url')}${complexitySuffix}`;

  let app: INestApplication;
  let http: request.SuperTest<request.Test>;
  let accessToken: string;
  let refreshToken: string;
  let secret: string;

  const auth = () => ({ Authorization: `Bearer ${accessToken}` });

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
        firmName: `MFA Immigration ${suffix}`,
        slug,
        email,
        password,
        firstName: 'Owner',
        lastName: 'Mfa',
      })
      .expect(201);
    accessToken = registration.body.tokens.accessToken as string;
    refreshToken = registration.body.tokens.refreshToken as string;
  });

  afterAll(async () => {
    await prisma.tenant.deleteMany({ where: { slug } });
    await prisma.$disconnect();
    await app.close();
  });

  it('rejects a password that does not meet the complexity policy', async () => {
    await http
      .post('/api/auth/register')
      .send({
        firmName: 'Weak Firm',
        slug: `weak-${suffix}`,
        email: `weak-${suffix}@mfa.example`,
        password: 'password',
        firstName: 'Weak',
        lastName: 'Owner',
      })
      .expect(400);
  });

  it('enrolls TOTP and only enables it for a valid code', async () => {
    const enrollment = await http.post('/api/auth/mfa/enroll').set(auth()).expect(201);
    secret = enrollment.body.secret as string;
    expect(enrollment.body.otpauthUrl).toContain('otpauth://totp/');
    expect(enrollment.body.qrDataUrl).toMatch(/^data:image\/png;base64,/);

    await http.post('/api/auth/mfa/enable').set(auth()).send({ code: '000000' }).expect(401);
    await http
      .post('/api/auth/mfa/enable')
      .set(auth())
      .send({ code: authenticator.generate(secret) })
      .expect(201);

    const me = await http.get('/api/auth/me').set(auth()).expect(200);
    expect(me.body.mfaEnabled).toBe(true);
  });

  it('requires the second factor before issuing tokens', async () => {
    const login = await http.post('/api/auth/login').send({ email, password }).expect(201);
    expect(login.body).toMatchObject({
      mfaRequired: true,
      challengeToken: expect.any(String),
    });
    expect(login.body.tokens).toBeUndefined();

    const challengeToken = login.body.challengeToken as string;
    await http.post('/api/auth/mfa/verify').send({ challengeToken, code: '000000' }).expect(401);

    const verified = await http
      .post('/api/auth/mfa/verify')
      .send({ challengeToken, code: authenticator.generate(secret) })
      .expect(201);
    expect(verified.body).toMatchObject({
      mfaRequired: false,
      tokens: { accessToken: expect.any(String), refreshToken: expect.any(String) },
    });
    accessToken = verified.body.tokens.accessToken as string;
    refreshToken = verified.body.tokens.refreshToken as string;
  });

  it('rotates refresh tokens and refuses a replayed one', async () => {
    // `/auth/refresh` returns the pair flat (the web client reads it directly),
    // unlike login which nests it under `tokens`.
    const rotated = await http.post('/api/auth/refresh').send({ refreshToken }).expect(201);
    expect(rotated.body).toMatchObject({
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      expiresIn: expect.any(Number),
    });
    expect(rotated.body.refreshToken).not.toBe(refreshToken);

    await http.post('/api/auth/refresh').send({ refreshToken }).expect(401);

    accessToken = rotated.body.accessToken as string;
    await http.get('/api/auth/me').set(auth()).expect(200);
  });

  it('logs the user back out of a rotated session', async () => {
    const login = await http.post('/api/auth/login').send({ email, password }).expect(201);
    const verified = await http
      .post('/api/auth/mfa/verify')
      .send({
        challengeToken: login.body.challengeToken,
        code: authenticator.generate(secret),
      })
      .expect(201);

    await http
      .post('/api/auth/logout')
      .send({ refreshToken: verified.body.tokens.refreshToken })
      .expect(201);
    await http
      .post('/api/auth/refresh')
      .send({ refreshToken: verified.body.tokens.refreshToken })
      .expect(401);
  });

  it('disables MFA and returns to single-factor login', async () => {
    await http.post('/api/auth/mfa/disable').set(auth()).expect(201);

    const login = await http.post('/api/auth/login').send({ email, password }).expect(201);
    expect(login.body.mfaRequired).toBe(false);
    expect(login.body.tokens.accessToken).toBeTruthy();
  });
});
