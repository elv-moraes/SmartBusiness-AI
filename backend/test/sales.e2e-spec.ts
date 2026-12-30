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
import { StockMovementsService } from '../src/stock-movements/stock-movements.service';
import {
  connectTestRuntime,
  createTenantFixtures,
  type TenantFixtures,
} from './support/tenant-fixtures';

type Receipt = {
  id: string;
  createdAt: string;
  total: string;
  items: {
    productId: string;
    movementId: string;
    returnMovementId: string | null;
    returnedQuantity: number;
  }[];
};
const line = (productId: string, quantity = 1) => ({ productId, quantity });

describe('Product sales with real inventory and RLS', () => {
  const password = randomUUID();
  let hash: string;
  let sql: Client;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let stock: StockMovementsService;
  let tenants: TenantFixtures | undefined;
  let a: string, b: string, p: string, q: string, foreign: string;
  let owner: string,
    employee: string,
    manager: string,
    other: string,
    actor: string,
    managerId: string;

  beforeAll(async () => {
    sql = await connectTestRuntime();
    hash = await argon2.hash(password, { type: argon2.argon2id });
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);
    stock = app.get(StockMovementsService);
    expect(await prisma.$queryRaw`SELECT current_user`).toEqual([
      { current_user: 'smartbusiness_app' },
    ]);
  });
  beforeEach(async () => {
    tenants = await createTenantFixtures();
    ({ a, b } = tenants);
    [p, q] = [randomUUID(), randomUUID()].sort();
    foreign = randomUUID();
    actor = randomUUID();
    managerId = randomUUID();
    const jwt = app.get(JwtService);
    const token = (companyId: string, role: UserRole, sub: string) =>
      jwt.sign({ companyId, role, sub });
    owner = token(a, 'OWNER', actor);
    manager = token(a, 'MANAGER', managerId);
    const employeeId = randomUUID(),
      otherId = randomUUID();
    employee = token(a, 'EMPLOYEE', employeeId);
    other = token(b, 'OWNER', otherId);
    for (const [companyId, ids] of [
      [a, [p, q]],
      [b, [foreign]],
    ] as const) {
      await prisma.withCompanyContext(companyId, async (tx) => {
        const members: [string, UserRole][] =
          companyId === a
            ? [
                [actor, 'OWNER'],
                [managerId, 'MANAGER'],
                [employeeId, 'EMPLOYEE'],
              ]
            : [[otherId, 'OWNER']];
        await tx.user.createMany({
          data: members.map(([id, role]) => ({
            companyId,
            id,
            role,
            name: 'Teste',
            email: id + '@example.test',
            passwordHash: hash,
          })),
        });
        const category = await tx.category.create({
          data: { companyId, name: 'Produtos' },
        });
        await tx.product.createMany({
          data: ids.map((id) => ({
            id,
            companyId,
            categoryId: category.id,
            name: id === q ? 'Suco' : 'Pão',
            salePrice: id === q ? '1.05' : '0.10',
            minimumStock: 5,
          })),
        });
      });
      for (const productId of ids)
        await stock.create(
          { companyId, sub: companyId === a ? actor : otherId, role: 'OWNER' },
          randomUUID(),
          {
            type: 'ENTRY',
            quantity: 10,
            productId,
          },
        );
    }
  });
  afterEach(async () => {
    await tenants?.cleanup();
    tenants = undefined;
  });
  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await sql?.end();
    }
  });
  const api = () => request(app.getHttpServer());
  const post = (
    items: Record<string, unknown>[] = [line(p, 2)],
    key: string = randomUUID(),
    token = owner,
    more: Record<string, unknown> = {},
  ) =>
    api()
      .post('/sales')
      .auth(token, { type: 'bearer' })
      .set('Idempotency-Key', key)
      .send({ items, ...more });
  const get = (id: string, token = owner) =>
    api()
      .get('/sales/' + id)
      .auth(token, { type: 'bearer' });
  const list = (token = owner) =>
    api().get('/sales').auth(token, { type: 'bearer' });
  const cancel = (
    id: string,
    returnedItems = [line(p, 2)],
    key: string = randomUUID(),
    token = owner,
    reason = '  Pedido incorreto  ',
  ) =>
    api()
      .post('/sales/' + id + '/cancel')
      .auth(token, { type: 'bearer' })
      .set('Idempotency-Key', key)
      .send({ reason, returnedItems });
  const state = (companyId = a) =>
    prisma.withCompanyContext(companyId, async (tx) => ({
      products: await tx.product.findMany({
        where: { companyId },
        orderBy: { id: 'asc' },
      }),
      sales: await tx.sale.count({ where: { companyId } }),
      items: await tx.saleItem.count({ where: { companyId } }),
      cancellations: await tx.saleCancellation.count({ where: { companyId } }),
      movements: await tx.stockMovement.findMany({
        where: { companyId, saleId: { not: null } },
        orderBy: { id: 'asc' },
      }),
    }));
  async function inTenant(companyId: string, check: () => Promise<unknown>) {
    await sql.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    try {
      await sql.query("SELECT set_config('app.company_id',$1,true)", [
        companyId,
      ]);
      return await check();
    } finally {
      await sql.query('ROLLBACK');
    }
  }

  it('saves server prices and author, debits each product and exposes linked movements', async () => {
    const result = (
      await post([line(q, 2), line(p, 3)], 'ticket', manager, {
        discount: '0.05',
      }).expect(201)
    ).body as Receipt;
    expect(result).toMatchObject({
      createdByUserId: managerId,
      status: 'COMPLETED',
      subtotal: '2.40',
      discount: '0.05',
      total: '2.35',
      cancellation: null,
      items: [
        {
          productId: p,
          productName: 'Pão',
          quantity: 3,
          unitPrice: '0.10',
          lineTotal: '0.30',
        },
        { productId: q, quantity: 2, unitPrice: '1.05', lineTotal: '2.10' },
      ],
    });
    expect(result).not.toHaveProperty('idempotencyKey');
    const after = await state();
    expect(after.products).toMatchObject([
      { stockQuantity: 7, version: 1 },
      { stockQuantity: 8, version: 1 },
    ]);
    expect(after.movements).toHaveLength(2);
    for (const item of result.items) {
      expect(
        after.movements.find((m) => m.id === item.movementId),
      ).toMatchObject({
        companyId: a,
        productId: item.productId,
        saleId: result.id,
        createdByUserId: managerId,
        type: 'SALE',
        previousQuantity: 10,
        newQuantity: item.productId === p ? 7 : 8,
      });
    }
    await api()
      .get('/stock-movements')
      .auth(employee, { type: 'bearer' })
      .query({ type: 'SALE' })
      .expect(200)
      .expect((r) =>
        expect(r.body as unknown).toMatchObject({ meta: { total: 2 } }),
      );
    await get(result.id, employee)
      .expect(200)
      .expect((r) => expect(r.body as unknown).toEqual(result));
  });
  it('keeps original price, name, author and receipt through edits, deactivation and replay', async () => {
    const first = await post([line(p, 2), line(q)], 'key', owner, {
      discount: '0.1',
    }).expect(201);
    const id = (first.body as Receipt).id;
    await prisma.withCompanyContext(a, (tx) =>
      tx.product.updateMany({
        where: { companyId: a, id: p },
        data: { name: 'Outro', salePrice: '99.00', isActive: false },
      }),
    );
    const replay = await post(
      [line(q), line(p.toUpperCase(), 2)],
      'key',
      manager,
      { discount: '0.10' },
    ).expect(201);
    expect(replay.body as unknown).toEqual(first.body as unknown);
    await get(id)
      .expect(200)
      .expect((r) => expect(r.body as unknown).toEqual(first.body as unknown));
    await post([line(p, 2), line(q)], 'key').expect(409);
    await post([line(p, 2), line(q, 2)], 'key', owner, {
      discount: '0.1',
    }).expect(409);
    await post().expect(409);
    expect((await state()).sales).toBe(1);
    await cancel(id).expect(201);
    expect((await state()).products[0].stockQuantity).toBe(10);
  });
  it('rejects an invalid cart or protected fields before any persisted effect', async () => {
    const before = await state();
    for (const fields of [
      { companyId: b },
      { createdByUserId: actor },
      { discount: 1 },
      { discount: '0.21' },
      { stockQuantity: 1 },
      { serviceId: q },
    ])
      await post(undefined, randomUUID(), owner, fields).expect(400);
    await post([line(p), line(p.toUpperCase())]).expect(400);
    await post([{ ...line(p), unitPrice: '0.01' }]).expect(400);
    await post([line(p), line(foreign)]).expect(404);
    await post([line(randomUUID())]).expect(404);
    expect(await state()).toEqual(before);
  });
  it('requires auth, privileges and keys, and has no update/delete routes', async () => {
    await api()
      .post('/sales')
      .send({ items: [line(p)] })
      .expect(401);
    await api().get('/sales').expect(401);
    await api()
      .post('/sales')
      .auth(owner, { type: 'bearer' })
      .send({ items: [line(p)] })
      .expect(400);
    await post(undefined, 'bad key').expect(400);
    await post(undefined, 'valid', employee).expect(403);
    const { id } = (await post().expect(201)).body as Receipt;
    await list(employee).expect(200);
    await cancel(id, [], 'valid', employee).expect(403);
    await api()
      .post('/sales/' + id + '/cancel')
      .auth(owner, { type: 'bearer' })
      .send({ reason: 'Teste', returnedItems: [] })
      .expect(400);
    await get('bad').expect(400);
    await api()
      .patch('/sales/' + id)
      .auth(owner, { type: 'bearer' })
      .expect(404);
    await api()
      .delete('/sales/' + id)
      .auth(owner, { type: 'bearer' })
      .expect(404);
  });
  async function loginManager() {
    const login = await api()
      .post('/auth/login')
      .send({ email: managerId + '@example.test', password })
      .expect(201);
    return (login.body as { accessToken: string }).accessToken;
  }

  it('rechecks a demoted manager before sale, replay or cancellation', async () => {
    const token = await loginManager();
    const { id } = (await post(undefined, 'original', token).expect(201))
      .body as Receipt;
    const before = await state();
    await api()
      .patch('/users/' + managerId)
      .auth(owner, { type: 'bearer' })
      .send({ role: 'EMPLOYEE' })
      .expect(200);
    await get(id, token).expect(200);
    await post(undefined, 'another', token).expect(403);
    await post(undefined, 'original', token).expect(403);
    await cancel(id, [], 'undo', token).expect(403);
    expect(await state()).toEqual(before);
  });

  it('denies all sales routes to an inactive account with an unexpired token', async () => {
    const token = await loginManager();
    const { id } = (await post(undefined, 'original', token).expect(201))
      .body as Receipt;
    const before = await state();
    await api()
      .delete('/users/' + managerId)
      .auth(owner, { type: 'bearer' })
      .expect(200);
    await list(token).expect(401);
    await get(id, token).expect(401);
    await post(undefined, 'new', token).expect(401);
    await cancel(id, [], 'undo', token).expect(401);
    expect(await state()).toEqual(before);
  });

  it('checks that the actor belongs to the company in the token', async () => {
    const token = app
      .get(JwtService)
      .sign({ sub: actor, companyId: b, role: 'OWNER' });
    await post([line(foreign)], 'example', token).expect(401);
    await list(token).expect(401);
    expect((await state(b)).sales).toBe(0);
  });

  it('isolates detail, listing, cancel and command keys between companies', async () => {
    const { id } = (await post(undefined, 'same').expect(201)).body as Receipt;
    await get(id, other).expect(404);
    await cancel(id, [], 'cancel', other).expect(404);
    await list(other)
      .expect(200)
      .expect((r) => expect(r.body as unknown).toMatchObject({ data: [] }));
    const second = (await post([line(foreign)], 'same', other).expect(201))
      .body as Receipt;
    await cancel(second.id, [], 'cancel', other).expect(201);
    await cancel(id, [], 'cancel').expect(201);
    expect((await state(b)).sales).toBe(1);
    expect((await state()).sales).toBe(1);
  });
  it('rolls back earlier debits, receipt and key when the last line fails', async () => {
    const before = await state();
    await post([line(p, 4), line(q, 11)], 'retry').expect(409);
    expect(await state()).toEqual(before);
    await stock.create(
      { companyId: a, sub: actor, role: 'OWNER' },
      randomUUID(),
      {
        type: 'ENTRY',
        productId: q,
        quantity: 1,
      },
    );
    await post([line(p, 4), line(q, 11)], 'retry').expect(201);
    expect((await state()).products.map((x) => x.stockQuantity)).toEqual([
      6, 0,
    ]);
  });
  it('deduplicates six simultaneous checkouts and rejects a different command', async () => {
    const responses = await Promise.all(
      Array.from({ length: 6 }, () => post([line(p, 2)], 'checkout')),
    );
    expect(responses.map((r) => r.status)).toEqual(Array(6).fill(201));
    expect(new Set(responses.map((r) => (r.body as Receipt).id)).size).toBe(1);
    await post([line(p, 1)], 'checkout').expect(409);
    expect(await state()).toMatchObject({
      sales: 1,
      items: 1,
      products: [{ stockQuantity: 8 }, { stockQuantity: 10 }],
    });
  });
  it('serializes competing carts even with opposite order, without overselling', async () => {
    const lines = [line(p, 3), line(q, 2)];
    const responses = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        post(i % 2 ? lines : [...lines].reverse()),
      ),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([
      201, 201, 201, 409, 409, 409, 409, 409,
    ]);
    const after = await state();
    expect(after).toMatchObject({
      sales: 3,
      items: 6,
      products: [{ stockQuantity: 1 }, { stockQuantity: 4 }],
    });
    expect(after.movements).toHaveLength(6);
  });
  it('preserves simultaneous withdrawals of two and three units from ten, including stock alerts', async () => {
    const res = await Promise.all([post([line(p, 2)]), post([line(p, 3)])]);
    expect(res.map((r) => r.status)).toEqual([201, 201]);
    expect((await state()).products[0].stockQuantity).toBe(5);
    await api()
      .get('/stock-alerts')
      .auth(owner, { type: 'bearer' })
      .expect(200)
      .expect((r) =>
        expect(r.body as unknown).toMatchObject({
          data: [{ productId: p, stockQuantity: 5 }],
        }),
      );
  });
  it('cancels the whole sale but restores only declared physical returns, exactly once', async () => {
    const sale = (await post([line(p, 3), line(q, 4)]).expect(201))
      .body as Receipt;
    const first = (
      await cancel(sale.id, [line(p)], 'cancel', manager).expect(201)
    ).body as Receipt;
    expect(first).toMatchObject({
      status: 'CANCELLED',
      total: sale.total,
      cancellation: { reason: 'Pedido incorreto', createdByUserId: managerId },
      items: [
        { returnedQuantity: 1, movementId: sale.items[0].movementId },
        { returnedQuantity: 0, returnMovementId: null },
      ],
    });
    const replay = await cancel(
      sale.id,
      [line(p)],
      'cancel',
      owner,
      'Pedido incorreto',
    ).expect(201);
    expect(replay.body as unknown).toEqual(first);
    await cancel(sale.id, [line(p, 2)], 'cancel').expect(409);
    await cancel(sale.id, [line(p)], 'cancel', owner, 'Outro motivo').expect(
      409,
    );
    await cancel(sale.id, [line(p)], 'other').expect(409);
    const after = await state();
    expect(after.products.map((x) => x.stockQuantity)).toEqual([8, 6]);
    expect(after.movements).toHaveLength(3);
    expect(
      after.movements.find((m) => m.id === first.items[0].returnMovementId),
    ).toMatchObject({
      productId: p,
      saleId: sale.id,
      type: 'SALE_RETURN',
      quantity: 1,
      previousQuantity: 7,
      newQuantity: 8,
      createdByUserId: managerId,
    });
    await get(sale.id)
      .expect(200)
      .expect((r) => expect(r.body as unknown).toEqual(first));
  });
  it('rejects excess and unpurchased returns, allows explicit no-return without credit', async () => {
    const { id } = (await post().expect(201)).body as Receipt;
    await cancel(id, [line(p, 3)], 'cancel').expect(400);
    await cancel(id, [line(q)], 'cancel').expect(400);
    await cancel(id, [line(p), line(p)], 'cancel').expect(400);
    await cancel(id, [], 'cancel').expect(201);
    const after = await state();
    expect(after.products[0].stockQuantity).toBe(8);
    expect(after.movements).toHaveLength(1);
    expect(after.cancellations).toBe(1);
  });
  it('serializes cancellation keys and sale identity independently', async () => {
    const sale = (await post().expect(201)).body as Receipt;
    const second = (await post().expect(201)).body as Receipt;
    const responses = await Promise.all([
      cancel(sale.id, undefined, 'same'),
      cancel(second.id, undefined, 'same'),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    const pending = responses[0].status === 201 ? second.id : sale.id;
    const race = await Promise.all([
      cancel(pending, undefined, 'first'),
      cancel(pending, undefined, 'second'),
    ]);
    expect(race.map((r) => r.status).sort()).toEqual([201, 409]);
    const after = await state();
    expect(after.products[0].stockQuantity).toBe(10);
    expect(after.cancellations).toBe(2);
    expect(after.movements).toHaveLength(4);
  });
  it('rolls back a multi-product return if the last product would overflow', async () => {
    const { id } = (await post([line(p), line(q)]).expect(201)).body as Receipt;
    await stock.create(
      { companyId: a, sub: actor, role: 'OWNER' },
      randomUUID(),
      {
        productId: q,
        quantity: 2147483647 - 9,
        type: 'ENTRY',
      },
    );
    const before = await state();
    await cancel(id, [line(p), line(q)], 'retry').expect(409);
    expect(await state()).toEqual(before);
    await cancel(id, [line(p)], 'retry').expect(201);
  });
  it('keeps an identical checkout replay from reopening a cancelled sale', async () => {
    const { id } = (await post(undefined, 'cart').expect(201)).body as Receipt;
    const responses = await Promise.all(
      Array.from({ length: 4 }, () => cancel(id, undefined, 'undo')),
    );
    expect(responses.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    const replay = await post(undefined, 'cart').expect(201);
    expect(replay.body as unknown).toEqual(responses[0].body as unknown);
    const after = await state();
    expect(after).toMatchObject({ sales: 1, items: 1, cancellations: 1 });
    expect(after.movements).toHaveLength(2);
    expect(after.products[0].stockQuantity).toBe(10);
  });

  it('preserves every cent beyond safe integer range in the database, read and replay', async () => {
    const max = 2147483647;
    await prisma.withCompanyContext(a, (tx) =>
      tx.product.updateMany({
        where: { companyId: a, id: p },
        data: { salePrice: '9999999999.99' },
      }),
    );
    await stock.create(
      { companyId: a, sub: actor, role: 'OWNER' },
      randomUUID(),
      {
        productId: p,
        type: 'ENTRY',
        quantity: max - 10,
      },
    );
    const first = await post([line(p, max)], 'maximum', owner, {
      discount: '0.01',
    }).expect(201);
    const result = first.body as Receipt;
    expect(result.total).toBe('21474836469978525163.52');
    await get(result.id)
      .expect(200)
      .expect((r) => expect(r.body as unknown).toEqual(result));
    await post([line(p, max)], 'maximum', owner, { discount: '0.01' })
      .expect(201)
      .expect((r) => expect(r.body as unknown).toEqual(result));
    expect((await state()).products[0].stockQuantity).toBe(0);
  });

  it('joins the same inventory balance as manual movements', async () => {
    const results = await Promise.all([
      post([line(p, 6)]),
      api()
        .post('/stock-movements')
        .auth(manager, { type: 'bearer' })
        .set('Idempotency-Key', randomUUID())
        .send({ productId: p, quantity: 6, type: 'LOSS' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const after = await state();
    expect(after.products[0].stockQuantity).toBe(4);
    expect(after.sales).toBe(results[0].status === 201 ? 1 : 0);
    expect(after.movements).toHaveLength(after.sales);
  });

  it('filters summaries by status, product and inclusive time and validates pagination', async () => {
    const sale = (await post().expect(201)).body as Receipt;
    await post([line(q)]).expect(201);
    await cancel(sale.id).expect(201);
    await list()
      .query({ limit: 1, page: 2 })
      .expect(200)
      .expect((r) =>
        expect(r.body as unknown).toMatchObject({
          meta: { page: 2, limit: 1, total: 2, totalPages: 2 },
        }),
      );
    await list()
      .query({
        productId: p,
        status: 'CANCELLED',
        startDate: sale.createdAt,
        endDate: sale.createdAt,
      })
      .expect(200)
      .expect((r) =>
        expect(r.body as unknown).toMatchObject({
          data: [{ id: sale.id, status: 'CANCELLED' }],
          meta: { total: 1 },
        }),
      );
    await list()
      .query({ status: 'COMPLETED' })
      .expect(200)
      .expect((r) =>
        expect(r.body as unknown).toMatchObject({ meta: { total: 1 } }),
      );
    await list().query({ companyId: b }).expect(400);
    await list()
      .query({
        startDate: '2026-12-02T00:00:00Z',
        endDate: '2026-12-01T00:00:00Z',
      })
      .expect(400);
  });
  it('forbids manual sale movements in both API and domain service', async () => {
    for (const type of ['SALE', 'SALE_RETURN'] as const) {
      const command = { productId: p, type, quantity: 1 };
      await api()
        .post('/stock-movements')
        .auth(owner, { type: 'bearer' })
        .set('Idempotency-Key', randomUUID())
        .send(command)
        .expect(400);
      expect(() =>
        stock.create(
          { companyId: a, sub: actor, role: 'OWNER' },
          randomUUID(),
          command,
        ),
      ).toThrow('manual inválido');
    }
    expect((await state()).products[0].stockQuantity).toBe(10);
  });
  it('enforces read/insert only and fails closed on all three sales tables', async () => {
    const { id } = (await post().expect(201)).body as Receipt;
    await cancel(id).expect(201);
    for (const table of ['sales', 'sale_items', 'sale_cancellations']) {
      const select = () => sql.query('SELECT company_id FROM public.' + table);
      expect((await select()).rows).toEqual([]);
      await inTenant(a, async () =>
        expect((await select()).rows).toEqual([{ company_id: a }]),
      );
      await inTenant(b, async () => expect((await select()).rows).toEqual([]));
      expect((await select()).rows).toEqual([]);
      const grants = await sql.query(
        "SELECT has_table_privilege(current_user,$1,'UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS excessive",
        [table],
      );
      expect(grants.rows).toEqual([{ excessive: false }]);
      const policies = await sql.query(
        "SELECT cmd, roles::text AS roles FROM pg_policies WHERE schemaname='public' AND tablename=$1 ORDER BY cmd",
        [table],
      );
      expect(policies.rows).toEqual([
        { cmd: 'INSERT', roles: '{smartbusiness_app}' },
        { cmd: 'SELECT', roles: '{smartbusiness_app}' },
      ]);
    }
  });
  it('rolls back the stock change when an internal return omits the cancellation', async () => {
    const { id } = (await post().expect(201)).body as Receipt;
    const before = await state();
    let recorded = false;
    await expect(
      prisma.withCompanyContext(a, async (tx) => {
        await stock.recordSaleMovements(tx, a, actor, id, 'SALE_RETURN', [
          line(p),
        ]);
        recorded = true;
      }),
    ).rejects.toThrow();
    // An otherwise valid return must fail at commit, not during its INSERT.
    expect(recorded).toBe(true);
    expect(await state()).toEqual(before);
  });

  function insertReturn(saleId: string, quantity: number) {
    return sql.query(
      `INSERT INTO public.stock_movements
        (id, company_id, product_id, sale_id, type, quantity, previous_quantity,
         new_quantity, idempotency_key, created_by_user_id)
       VALUES ($1, $2, $3, $4, 'SALE_RETURN', $5, 8, 8 + $5::int, $6, $7)`,
      [randomUUID(), a, p, saleId, quantity, randomUUID(), actor],
    );
  }

  it('limits each return to the quantity debited by the sale', async () => {
    const { id } = (await post().expect(201)).body as Receipt;
    await expect(inTenant(a, () => insertReturn(id, 3))).rejects.toMatchObject({
      code: '23514',
      constraint: 'sale_return_within_debit',
    });
  });

  it('keeps an empty cancellation closed to subsequent returns', async () => {
    const { id } = (await post().expect(201)).body as Receipt;
    await cancel(id, []).expect(201);
    await expect(inTenant(a, () => insertReturn(id, 1))).rejects.toMatchObject({
      code: '23514',
      constraint: 'sale_movements_closed',
    });
  });

  it('cannot attach a return to a concurrent empty cancellation by the same actor', async () => {
    const { id } = (await post().expect(201)).body as Receipt;
    await expect(
      inTenant(a, async () => {
        await insertReturn(id, 1);
        // A separate connection commits the real cancellation in between.
        await cancel(id, []).expect(201);
        await sql.query(
          'SET CONSTRAINTS sale_return_requires_cancellation IMMEDIATE',
        );
      }),
    ).rejects.toMatchObject({
      code: '23514',
      constraint: 'sale_return_requires_cancellation',
    });
    const after = await state();
    expect(after.products[0].stockQuantity).toBe(8);
    expect(after.movements).toHaveLength(1);
    expect(after.cancellations).toBe(1);
  });

  it('requires the return and cancellation to share the same author', async () => {
    const { id } = (await post().expect(201)).body as Receipt;
    await expect(
      inTenant(a, async () => {
        await insertReturn(id, 1);
        await sql.query(
          `INSERT INTO public.sale_cancellations
            (company_id, sale_id, created_by_user_id, idempotency_key, reason)
           VALUES ($1, $2, $3, $4, 'Teste')`,
          [a, id, managerId, randomUUID()],
        );
        await sql.query(
          'SET CONSTRAINTS sale_return_requires_cancellation IMMEDIATE',
        );
      }),
    ).rejects.toMatchObject({
      code: '23514',
      constraint: 'sale_return_requires_cancellation',
    });
  });

  it.each(['quantity', 'author'])(
    'rejects a sale debit with the wrong %s',
    async (field) => {
      const id = randomUUID();
      const quantity = field === 'quantity' ? 1 : 2;
      const author = field === 'author' ? managerId : actor;
      await expect(
        inTenant(a, async () => {
          await sql.query(
            `INSERT INTO public.sales
              (id, company_id, created_by_user_id, idempotency_key, subtotal, discount, total)
             VALUES ($1, $2, $3, $4, 2, 0, 2)`,
            [id, a, actor, randomUUID()],
          );
          await sql.query(
            `INSERT INTO public.sale_items
              (company_id, sale_id, product_id, product_name, quantity, unit_price, line_total)
             VALUES ($1, $2, $3, 'Teste', 2, 1, 2)`,
            [a, id, p],
          );
          await sql.query(
            `INSERT INTO public.stock_movements
              (id, company_id, product_id, sale_id, type, quantity, previous_quantity,
               new_quantity, idempotency_key, created_by_user_id)
             VALUES ($1, $2, $3, $4, 'SALE', $5, 10, 10 - $5::int, $6, $7)`,
            [randomUUID(), a, p, id, quantity, randomUUID(), author],
          );
        }),
      ).rejects.toMatchObject({
        code: '23514',
        constraint: 'sale_debit_matches_item',
      });
    },
  );

  it('keeps both sale triggers under runtime RLS without granting direct execution', async () => {
    const functions = await sql.query(
      `SELECT p.prosecdef AS privileged,
              has_function_privilege(current_user, p.oid, 'EXECUTE') AS executable
       FROM pg_proc p
       WHERE p.pronamespace = 'public'::regnamespace
         AND p.proname IN ('check_sale_movement', 'check_sale_return_cancellation')`,
    );
    expect(functions.rows).toEqual([
      { privileged: false, executable: false },
      { privileged: false, executable: false },
    ]);
  });

  it('rejects cross-company inserts through RLS, mismatched links through composite FKs and invalid amounts through CHECKs', async () => {
    const { id } = (await post().expect(201)).body as Receipt;
    const sale = (total: string) =>
      sql.query(
        'INSERT INTO sales (id,company_id,created_by_user_id,idempotency_key,subtotal,discount,total) VALUES ($1,$2,$3,$4,1,0,$5)',
        [randomUUID(), a, actor, randomUUID(), total],
      );
    const item = (companyId: string, productId: string) =>
      sql.query(
        "INSERT INTO sale_items (company_id,sale_id,product_id,product_name,quantity,unit_price,line_total) VALUES ($1,$2,$3,'Teste',1,1,1)",
        [companyId, id, productId],
      );
    const cancellation = (companyId: string) =>
      sql.query(
        "INSERT INTO sale_cancellations (company_id,sale_id,created_by_user_id,idempotency_key,reason) VALUES ($1,$2,$3,$4,'Teste')",
        [companyId, id, actor, randomUUID()],
      );
    for (const insert of [
      () => sale('1'),
      () => item(a, q),
      () => cancellation(a),
    ]) {
      await expect(inTenant(b, insert)).rejects.toMatchObject({
        code: '42501',
      });
    }
    await expect(inTenant(b, () => item(b, foreign))).rejects.toMatchObject({
      code: '23503',
    });
    await expect(inTenant(b, () => cancellation(b))).rejects.toMatchObject({
      code: '23503',
    });
    await expect(inTenant(a, () => item(a, foreign))).rejects.toMatchObject({
      code: '23503',
    });
    await expect(inTenant(a, () => sale('0.99'))).rejects.toMatchObject({
      code: '23514',
    });
    const movement = (saleId: string | null, productId: string) =>
      sql.query(
        "INSERT INTO stock_movements (id,company_id,product_id,sale_id,type,quantity,previous_quantity,new_quantity,idempotency_key,created_by_user_id) VALUES ($1,$2,$3,$4,'SALE',1,2,1,$5,$6)",
        [randomUUID(), a, productId, saleId, randomUUID(), actor],
      );
    await expect(inTenant(a, () => movement(null, p))).rejects.toMatchObject({
      code: '23514',
    });
    await expect(inTenant(a, () => movement(id, q))).rejects.toMatchObject({
      code: '23503',
    });
    await expect(inTenant(a, () => movement(id, p))).rejects.toMatchObject({
      code: '23505',
    });
  });
});
