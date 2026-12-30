import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AuthGuard } from '../auth/auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { StockAlertsController } from './stock-alerts.controller';
import { StockAlertsService } from './stock-alerts.service';

describe('Stock alerts authentication', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;
  const claims = {
    sub: randomUUID(),
    companyId: randomUUID(),
    role: 'EMPLOYEE',
  };
  const findAll = jest.fn().mockResolvedValue({ data: [] });

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: randomUUID() })],
      controllers: [StockAlertsController],
      providers: [
        AuthGuard,
        RolesGuard,
        { provide: StockAlertsService, useValue: { findAll } },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
    jwt = app.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    findAll.mockClear();
  });

  const get = (authorization: string) =>
    request(app.getHttpServer())
      .get('/stock-alerts')
      .set('Authorization', authorization);

  it.each([
    { label: 'missing company', change: { companyId: undefined } },
    { label: 'malformed company', change: { companyId: 'invalid' } },
    { label: 'null company', change: { companyId: null } },
    { label: 'missing subject', change: { sub: undefined } },
    { label: 'malformed subject', change: { sub: 'invalid' } },
    { label: 'missing role', change: { role: undefined } },
    { label: 'unknown role', change: { role: 'UNKNOWN' } },
  ])(
    'rejects a signed token with a $label before querying stock',
    async ({ change }) => {
      const token = jwt.sign({ ...claims, ...change }, { expiresIn: '15m' });
      await get('Bearer ' + token).expect(401);
      expect(findAll).not.toHaveBeenCalled();
    },
  );

  it('requires an expiration and rejects expired tokens', async () => {
    await get('Bearer ' + jwt.sign(claims)).expect(401);
    await get('Bearer ' + jwt.sign(claims, { expiresIn: -1 })).expect(401);
    expect(findAll).not.toHaveBeenCalled();
  });

  it('rejects extra credentials after the bearer token', async () => {
    const token = jwt.sign(claims, { expiresIn: '15m' });
    await get('Bearer ' + token + ' extra').expect(401);
    expect(findAll).not.toHaveBeenCalled();
  });

  it('accepts a case-insensitive Bearer scheme with multiple spaces', async () => {
    const token = jwt.sign(claims, { expiresIn: '15m' });
    await get('bearer  ' + token).expect(200);
    expect(findAll).toHaveBeenCalledWith(
      expect.objectContaining(claims),
      expect.any(Object),
    );
  });
});
