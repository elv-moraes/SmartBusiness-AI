import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Client } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import type { UserRole } from '../src/generated/prisma/enums';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  connectTestRuntime,
  createTenantFixtures,
  type TenantFixtures,
} from './support/tenant-fixtures';

describe('Live permissions across modules', () => {
  const password = randomUUID();
  const bearer = { type: 'bearer' } as const;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let db: Client;
  let jwt: JwtService;
  let hash: string;
  let tenants: TenantFixtures | undefined;
  let companyId: string, secondCompany: string, ownerId: string, owner: string;
  let categoryId: string, productId: string;

  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    db = await connectTestRuntime();
    hash = await argon2.hash(password, { type: argon2.argon2id });
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    jwt = app.get(JwtService);
    prisma = app.get(PrismaService);
  });

  async function member(role: UserRole) {
    const id = randomUUID(),
      email = id + '@example.test';
    await prisma.withCompanyContext(companyId, (tx) =>
      tx.user.create({
        data: {
          companyId,
          id,
          role,
          email,
          name: 'Operador',
          passwordHash: hash,
        },
        select: { id: true },
      }),
    );
    return { id, email, token: jwt.sign({ sub: id, companyId, role }) };
  }

  beforeEach(async () => {
    tenants = await createTenantFixtures();
    ({ a: companyId, b: secondCompany } = tenants);
    ({ id: ownerId, token: owner } = await member('OWNER'));
    categoryId = randomUUID();
    productId = randomUUID();
    await prisma.withCompanyContext(companyId, async (tx) => {
      await tx.category.create({
        data: { id: categoryId, companyId, name: 'Original' },
      });
      await tx.product.create({
        data: {
          id: productId,
          companyId,
          categoryId,
          name: 'Original',
          salePrice: '1.00',
        },
      });
    });
  });
  afterEach(async () => {
    await tenants?.cleanup();
    tenants = undefined;
  });
  afterAll(async () => {
    await app?.close();
    await db?.end();
  });

  async function login(email: string) {
    const r = await api()
      .post('/auth/login')
      .send({ email, password })
      .expect(201);
    return (r.body as { accessToken: string }).accessToken;
  }
  const change = (id: string, role: UserRole, token = owner) =>
    api()
      .patch('/users/' + id)
      .auth(token, bearer)
      .send({ role });
  const entry = (token: string, key: string) =>
    api()
      .post('/stock-movements')
      .auth(token, bearer)
      .set('Idempotency-Key', key)
      .send({ productId, type: 'ENTRY', quantity: 2 });

  const reads = () => [
    '/companies/me',
    '/categories',
    '/categories/' + categoryId,
    '/products',
    '/products/' + productId,
    '/stock-movements',
    '/stock-alerts',
    '/sales',
  ];

  async function checkAdministration(token: string, status: number) {
    await api().get('/users').auth(token, bearer).expect(status);
    await api()
      .get('/users/' + ownerId)
      .auth(token, bearer)
      .expect(status);
    await api()
      .post('/users')
      .auth(token, bearer)
      .send({ name: 'Teste', email: randomUUID() + '@example.test', password })
      .expect(status);
    await api()
      .patch('/users/' + ownerId)
      .auth(token, bearer)
      .send({ password })
      .expect(status);
    await api()
      .delete('/users/' + ownerId)
      .auth(token, bearer)
      .expect(status);
    await api()
      .patch('/companies/me')
      .auth(token, bearer)
      .send({ name: 'Outra' })
      .expect(status);
  }

  async function checkManagement(token: string, status: number) {
    await api()
      .post('/categories')
      .auth(token, bearer)
      .send({ name: 'Nova' })
      .expect(status);
    await api()
      .patch('/categories/' + categoryId)
      .auth(token, bearer)
      .send({ name: 'Outra' })
      .expect(status);
    await api()
      .delete('/categories/' + categoryId)
      .auth(token, bearer)
      .expect(status);
    await api()
      .post('/products')
      .auth(token, bearer)
      .send({ categoryId, name: 'Outro', salePrice: '2.00' })
      .expect(status);
    await api()
      .patch('/products/' + productId)
      .auth(token, bearer)
      .send({ name: 'Outro', version: 1 })
      .expect(status);
    await entry(token, randomUUID()).expect(status);
  }

  it('blocks a deactivated owner immediately on every authenticated route', async () => {
    const user = await member('OWNER');
    const token = await login(user.email);
    const movement = await entry(token, randomUUID()).expect(201);
    const sale = await api()
      .post('/sales')
      .auth(token, bearer)
      .set('Idempotency-Key', randomUUID())
      .send({ items: [{ productId, quantity: 1 }] })
      .expect(201);
    const path = '/sales/' + (sale.body as { id: string }).id;
    await api()
      .delete('/users/' + user.id)
      .auth(owner, bearer)
      .expect(200);
    for (const route of [
      ...reads(),
      '/stock-movements/' + (movement.body as { id: string }).id,
      path,
    ])
      await api().get(route).auth(token, bearer).expect(401);
    await checkAdministration(token, 401);
    await checkManagement(token, 401);
    await api()
      .post('/sales')
      .auth(token, bearer)
      .set('Idempotency-Key', randomUUID())
      .send({ items: [{ productId, quantity: 1 }] })
      .expect(401);
    await api()
      .post(path + '/cancel')
      .auth(token, bearer)
      .set('Idempotency-Key', randomUUID())
      .send({ returnedItems: [], reason: 'Teste' })
      .expect(401);
    await api().get('/users').auth(owner, bearer).expect(200);
    await api().get('/health').expect(200);
    await api().get('/').expect(200);
  });

  it('prevents self-reactivation and lets a different owner restore an inactive account', async () => {
    const user = await member('OWNER');
    const path = '/users/' + user.id;
    await api()
      .patch(path)
      .auth(user.token, bearer)
      .send({ isActive: false })
      .expect(200);
    await api()
      .patch(path)
      .auth(user.token, bearer)
      .send({ isActive: true })
      .expect(401);
    await api().get('/stock-alerts').auth(user.token, bearer).expect(401);

    await api()
      .patch(path)
      .auth(owner, bearer)
      .send({ isActive: true, role: 'EMPLOYEE' })
      .expect(200);
    await api().get('/users').auth(user.token, bearer).expect(403);
    const fresh = await login(user.email);
    await api().get('/stock-alerts').auth(fresh, bearer).expect(200);
  });

  it('stops administrative changes after demotion but preserves current manager permissions', async () => {
    const user = await member('OWNER');
    const token = await login(user.email);
    await change(user.id, 'MANAGER').expect(200);
    await checkAdministration(token, 403);
    await change(user.id, 'OWNER', token).expect(403);
    await entry(token, randomUUID()).expect(201);
    await api().get('/companies/me').auth(token, bearer).expect(200);
  });

  it('denies catalog changes, stock and replay to a former manager while retaining reads', async () => {
    const { id, token } = await member('MANAGER');
    const key = randomUUID();
    const movement = await entry(token, key).expect(201);
    await change(id, 'EMPLOYEE').expect(200);
    await checkManagement(token, 403);
    await entry(token, key).expect(403);
    for (const route of [
      ...reads(),
      '/stock-movements/' + (movement.body as { id: string }).id,
    ])
      await api().get(route).auth(token, bearer).expect(200);
    const result = await api()
      .get('/products/' + productId)
      .auth(owner, bearer)
      .expect(200);
    expect(result.body).toMatchObject({
      stockQuantity: 2,
      version: 1,
      name: 'Original',
    });
  });

  it('requires a fresh token after promotion', async () => {
    const { id, email, token } = await member('EMPLOYEE');
    await change(id, 'OWNER').expect(200);
    await api().get('/users').auth(token, bearer).expect(403);
    await entry(token, randomUUID()).expect(403);
    const fresh = await login(email);
    await api().get('/users').auth(fresh, bearer).expect(200);
    await entry(fresh, randomUUID()).expect(201);
  });

  it.each(['absent', 'other company'])(
    'rejects a signed identity with %s membership',
    async (mode) => {
      const token = jwt.sign({
        sub: mode === 'absent' ? randomUUID() : ownerId,
        companyId: mode === 'absent' ? companyId : secondCompany,
        role: 'OWNER',
      });
      for (const url of [...reads(), '/users'])
        await api().get(url).auth(token, bearer).expect(401);
      await change(ownerId, 'EMPLOYEE', token).expect(401);
      await api()
        .post('/categories')
        .auth(token, bearer)
        .send({ name: 'Teste' })
        .expect(401);
    },
  );

  it.each([
    ['deactivated', 401],
    ['demoted', 403],
  ] as const)(
    'rejects a %s owner without waiting on the target user lock',
    async (state, status) => {
      const former = await member('OWNER');
      if (state === 'demoted') {
        await change(former.id, 'MANAGER').expect(200);
      } else {
        await api()
          .delete('/users/' + former.id)
          .auth(owner, bearer)
          .expect(200);
      }

      await db.query('BEGIN');
      const context = jest.spyOn(prisma, 'withCompanyContext');
      try {
        await db.query("SELECT set_config('app.company_id',$1,true)", [
          companyId,
        ]);
        const locked = await db.query(
          'SELECT id FROM public.users WHERE id=$1 FOR UPDATE',
          [ownerId],
        );
        expect(locked.rowCount).toBe(1);
        // Bound lock waits in the test transaction, without a wall-clock assertion.
        context.mockImplementationOnce((company, run, options) =>
          prisma.withCompanyContext(
            company,
            async (tx) => {
              await tx.$executeRaw`SET LOCAL lock_timeout = '250ms'`;
              return run(tx);
            },
            options,
          ),
        );
        await change(ownerId, 'EMPLOYEE', former.token).expect(status);
      } finally {
        context.mockRestore();
        await db.query('ROLLBACK');
      }
    },
  );

  it('serializes simultaneous cross-demotions without deadlock or loss of both permissions', async () => {
    const other = await member('OWNER');
    const results = await Promise.all([
      change(other.id, 'EMPLOYEE'),
      change(ownerId, 'EMPLOYEE', other.token),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 403]);
    const roles = await prisma.withCompanyContext(companyId, (tx) =>
      tx.user.findMany({
        where: { companyId },
        select: { role: true },
        orderBy: { role: 'asc' },
      }),
    );
    expect(roles.map((r) => r.role).sort()).toEqual(['EMPLOYEE', 'OWNER']);
  });

  it('holds the actor lock through the stock write, releasing it after commit', async () => {
    const { id, token } = await member('MANAGER');
    const context = jest.spyOn(prisma, 'withCompanyContext');
    let checked = false;
    try {
      context.mockImplementationOnce((company, run, options) =>
        prisma.withCompanyContext(
          company,
          async (tx) => {
            const result = await run(tx);
            await db.query('BEGIN');
            try {
              await db.query("SELECT set_config('app.company_id',$1,true)", [
                company,
              ]);
              await expect(
                db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE NOWAIT', [
                  id,
                ]),
              ).rejects.toMatchObject({ code: '55P03' });
              checked = true;
            } finally {
              await db.query('ROLLBACK');
            }
            return result;
          },
          options,
        ),
      );
      await entry(token, randomUUID()).expect(201);
      expect(checked).toBe(true);
    } finally {
      context.mockRestore();
    }
    await change(id, 'EMPLOYEE').expect(200);
    await entry(token, randomUUID()).expect(403);
  });
});
