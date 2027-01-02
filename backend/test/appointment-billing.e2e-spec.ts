import 'dotenv/config';
import { randomUUID as id } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import type { JwtPayload } from '../src/auth/jwt-payload.interface';
import { configureJsonParser } from '../src/common/json-body';
import { PrismaService } from '../src/prisma/prisma.service';
import { StockMovementsService } from '../src/stock-movements/stock-movements.service';
import { createTestActor } from './support/test-actor';
import {
  connectTestRuntime,
  createTenantFixtures,
  type TenantFixtures,
} from './support/tenant-fixtures';

describe('Appointment billing on PostgreSQL', () => {
  const bearer = { type: 'bearer' } as const;
  const terms = { name: 'Revisão', durationMinutes: 60, price: '39.90' };
  let app: NestExpressApplication, prisma: PrismaService, jwt: JwtService;
  let tenants: TenantFixtures | undefined;
  let a: string, b: string, actor: JwtPayload, owner: string;
  let customerId: string, serviceId: string, booking: string;
  const api = () => request(app.getHttpServer());
  const get = (path: string, token = owner) =>
    api().get(path).auth(token, bearer);
  const post = (
    path: string,
    body: object,
    key: string = id(),
    token = owner,
  ) =>
    api().post(path).auth(token, bearer).set('Idempotency-Key', key).send(body);
  const patch = (path: string, data: object) =>
    api()
      .patch(path)
      .auth(owner, bearer)
      .send({ version: 1, ...data })
      .expect(200);
  const identifier = (response: request.Response) =>
    (response.body as { id: string }).id;
  const create = async (path: string, data: object, token = owner) =>
    identifier(await post(path, data, id(), token).expect(201));
  const path = (appointmentId = booking) =>
    '/sales/appointments/' + appointmentId;
  const bill = (data: object = {}, key: string = id(), token = owner) =>
    post(path(), data, key, token);
  const line = (productId: string, quantity = 1) => ({ productId, quantity });
  const complete = (
    materials: object[] = [],
    appointment = booking,
    token = owner,
  ) =>
    post(
      '/appointments/' + appointment + '/complete',
      { version: 1, materials },
      id(),
      token,
    ).expect(201);
  const cancel = (
    sale: string,
    returnedItems: object[] = [],
    key: string = id(),
  ) =>
    post(
      '/sales/' + sale + '/cancel',
      { reason: 'Desistência', returnedItems },
      key,
    );
  const book = (
    professionalId: string,
    customer: string,
    service: string,
    token = owner,
  ) =>
    create(
      '/appointments',
      {
        professionalId,
        customerId: customer,
        serviceId: service,
        startsAt: '2026-04-20T14:00:00Z',
      },
      token,
    );
  async function product(quantity = 2) {
    const categoryId = await create('/categories', { name: id() });
    const productId = await create('/products', {
      name: 'Peça',
      salePrice: '8.05',
      categoryId,
    });
    await post('/stock-movements', {
      productId,
      type: 'ENTRY',
      quantity,
    }).expect(201);
    return productId;
  }
  const ledger = () =>
    prisma.withCompanyContext(a, async (tx) => ({
      movements: await tx.stockMovement.findMany({
        where: { companyId: a },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          productId: true,
          type: true,
          quantity: true,
          appointmentId: true,
          saleId: true,
        },
      }),
      balances: await tx.product.findMany({
        where: { companyId: a },
        orderBy: { id: 'asc' },
        select: { id: true, stockQuantity: true, version: true },
      }),
    }));
  const summary = async (count: number, total: string) => {
    const customer = await get('/customers/' + customerId).expect(200);
    expect(customer.body).toMatchObject({ purchaseSummary: { count, total } });
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication<NestExpressApplication>();
    configureJsonParser(app);
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);
    jwt = app.get(JwtService);
  });
  beforeEach(async () => {
    tenants = await createTenantFixtures();
    ({ a, b } = tenants);
    actor = await createTestActor(prisma, a, 'OWNER');
    owner = jwt.sign(actor);
    customerId = await create('/customers', {
      name: 'Cliente',
      notes: 'Privado',
      email: 'ana@example.test',
    });
    serviceId = await create('/services', terms);
    booking = await book(actor.sub, customerId, serviceId);
  });
  afterEach(async () => {
    await tenants?.cleanup();
    tenants = undefined;
  });
  afterAll(async () => {
    await app?.close();
  });

  it.each(['absent', 'empty JSON', 'empty chunks', 'text', 'form'])(
    'requires an explicit JSON object instead of silently charging the default for %s input',
    async (kind) => {
      await complete();
      const key = id();
      const input = api()
        .post(path())
        .auth(owner, bearer)
        .set('Idempotency-Key', key);
      if (kind === 'empty JSON') input.type('json').send('');
      if (kind === 'empty chunks') {
        input.type('json').set('Transfer-Encoding', 'chunked');
        input.write('');
      }
      if (kind === 'text') input.type('text').send('{"discount":"1.00"}');
      if (kind === 'form') input.type('form').send({ discount: '1.00' });
      await input.expect(400);
      await summary(0, '0.00');
      const result = await bill({ discount: '1.00' }, key).expect(201);
      expect(result.body).toMatchObject({ total: '38.90' });
    },
  );

  it('distinguishes an empty decoded request from an explicit compressed JSON object', async () => {
    await complete();
    const key = id();
    const input = () =>
      api()
        .post(path())
        .auth(owner, bearer)
        .set('Idempotency-Key', key)
        .type('json');
    await input().send('\uFEFF').expect(400);
    await input().send([]).expect(400);
    const compressed = (data: string) => {
      const req = input().set('Content-Encoding', 'gzip');
      req.write(gzipSync(data));
      return req;
    };
    await compressed('').expect(400);
    await compressed('\uFEFF').expect(400);
    await summary(0, '0.00');
    await compressed('{}').expect(201);
    await summary(1, terms.price);
  });

  it('retains the discount in a compressed JSON request', async () => {
    await complete();
    const request = api()
      .post(path())
      .auth(owner, bearer)
      .type('json')
      .set('Content-Encoding', 'gzip')
      .set('Idempotency-Key', id());
    request.write(gzipSync('{"discount":"1.40"}'));
    await request.expect(201);
    await summary(1, '38.50');
  });

  it('accepts an explicit service-only object over chunked JSON', async () => {
    await complete();
    const input = api()
      .post(path())
      .auth(owner, bearer)
      .type('json')
      .set('Transfer-Encoding', 'chunked')
      .set('Idempotency-Key', id());
    input.write('{}');
    await input.expect(201);
    await summary(1, terms.price);
  });

  it('uses the original service alone and counts the discounted sale once, even after deactivation', async () => {
    await complete();
    await summary(0, '0.00');
    await patch('/services/' + serviceId, {
      name: 'Outro nome',
      price: '79.00',
      durationMinutes: 30,
      isActive: false,
    });
    await patch('/customers/' + customerId, { isActive: false });
    const manager = await createTestActor(prisma, a, 'MANAGER');
    const key = id();
    const response = await bill({ discount: '1.4' }, key, jwt.sign(manager))
      .expect(201)
      .expect('Cache-Control', 'private, no-store');
    const anyString: unknown = expect.any(String);
    expect(response.body).toEqual({
      id: anyString,
      appointmentId: booking,
      customerId,
      createdAt: anyString,
      createdByUserId: manager.sub,
      status: 'COMPLETED',
      service: terms,
      items: [],
      subtotal: '39.90',
      discount: '1.40',
      total: '38.50',
      cancellation: null,
    });
    const sale = identifier(response);
    expect((await get('/sales/' + sale).expect(200)).body).toEqual(
      response.body,
    );
    expect(
      (
        await post(
          path(booking.toUpperCase()),
          { discount: '1.40', materialProductIds: [] },
          key,
        ).expect(201)
      ).body,
    ).toEqual(response.body);
    await summary(1, '38.50');
    await cancel(sale, [line(id())]).expect(400);
    const cancelled = await cancel(sale).expect(201);
    expect((await bill({ discount: '1.4' }, key).expect(201)).body).toEqual(
      cancelled.body,
    );
    await bill().expect(409);
    await summary(0, '0.00');
    expect((await get('/appointments/' + booking)).body).toMatchObject({
      status: 'COMPLETED',
      version: 2,
    });
    expect(await ledger()).toEqual({ movements: [], balances: [] });
  });

  it('charges only selected materials at checkout and reuses their original debits even at zero stock', async () => {
    const p = await product(),
      q = await product();
    const completed = await complete([line(p, 2), line(q)]);
    const { materials } = completed.body as {
      materials: { movementId: string; productId: string }[];
    };
    const movementId = materials.find((m) => m.productId === p)?.movementId;
    expect(movementId).toEqual(expect.any(String));
    await patch('/products/' + p, { salePrice: '8.15', name: 'Filtro' });
    const snapshot = await ledger();
    expect(snapshot.balances).toContainEqual({
      id: p,
      stockQuantity: 0,
      version: 2,
    });
    const key = id(),
      data = { materialProductIds: [p], discount: '2.20' };
    const result = await bill(data, key).expect(201);
    const sale = identifier(result);
    expect(result.body).toMatchObject({
      appointmentId: booking,
      customerId,
      service: terms,
      subtotal: '56.20',
      total: '54.00',
      items: [
        {
          productId: p,
          productName: 'Filtro',
          unitPrice: '8.15',
          quantity: 2,
          lineTotal: '16.30',
          movementId,
          returnedQuantity: 0,
          returnMovementId: null,
        },
      ],
    });
    expect(await ledger()).toEqual(snapshot);
    await summary(1, '54.00');
    const filter =
      '/sales?appointmentId=' + booking + '&customerId=' + customerId;
    expect((await get(filter + '&productId=' + p)).body).toMatchObject({
      data: [{ id: sale, appointmentId: booking, customerId }],
      meta: { total: 1 },
    });
    expect((await get(filter + '&productId=' + q)).body).toMatchObject({
      data: [],
      meta: { total: 0 },
    });
    await patch('/products/' + p, {
      version: 2,
      salePrice: '9.15',
      isActive: false,
    });
    expect((await bill(data, key).expect(201)).body).toEqual(result.body);
    await cancel(sale, [line(p, 3)]).expect(400);
    await cancel(sale, [line(q)]).expect(400);
    const undo = id();
    const [first, again] = await Promise.all([
      cancel(sale, [line(p)], undo).expect(201),
      cancel(sale, [line(p)], undo).expect(201),
    ]);
    expect(first.body).toEqual(again.body);
    const [{ returnMovementId }] = (
      first.body as { items: { returnMovementId: string }[] }
    ).items;
    expect(returnMovementId).toEqual(expect.any(String));
    expect(first.body).toMatchObject({
      status: 'CANCELLED',
      items: [
        {
          movementId,
          returnedQuantity: 1,
          returnMovementId,
        },
      ],
    });
    const after = await ledger();
    expect(after.balances).toContainEqual({
      id: p,
      stockQuantity: 1,
      version: 3,
    });
    expect(after.movements.filter((m) => m.saleId)).toEqual([
      {
        id: returnMovementId,
        type: 'SALE_RETURN',
        saleId: sale,
        productId: p,
        quantity: 1,
        appointmentId: null,
      },
    ]);
    expect(after.movements.filter((m) => !m.saleId)).toEqual(
      snapshot.movements,
    );
    await summary(0, '0.00');
  });

  it('preserves the cancellation key and stock when the reason cannot round-trip', async () => {
    const p = await product();
    await complete([line(p)]);
    const sale = identifier(
      await bill({ materialProductIds: [p] }).expect(201),
    );
    const before = await ledger(),
      key = id();
    const undo = (reason: string) =>
      post(
        '/sales/' + sale + '/cancel',
        { reason, returnedItems: [line(p)] },
        key,
      );
    await undo('X\ud800Y').expect(400);
    await undo('x'.repeat(499) + '⚙\uFE0F').expect(400);
    expect(await ledger()).toEqual(before);
    await summary(1, '47.95');
    const reason = 'Devolução ⚙\uFE0F'.padEnd(500, 'x');
    const first = await undo(reason).expect(201);
    expect(first.body).toMatchObject({
      cancellation: { reason },
      status: 'CANCELLED',
    });
    expect((await undo(reason).expect(201)).body).toEqual(first.body);
    const after = await ledger();
    expect(
      after.movements.filter((m) => m.type === 'SALE_RETURN'),
    ).toHaveLength(1);
    expect(after.balances[0].stockQuantity).toBe(2);
    await summary(0, '0.00');
  });

  it('protects the service-only default, including supplies that were already consumed', async () => {
    const p = await product();
    await complete([line(p)]);
    const before = await ledger();
    const receipt = await bill().expect(201);
    expect(receipt.body).toMatchObject({ items: [], total: terms.price });
    await cancel(identifier(receipt), [line(p)]).expect(400);
    await cancel(identifier(receipt)).expect(201);
    expect(await ledger()).toEqual(before);
  });

  it('rejects open, cancelled and unknown appointments without consuming the key', async () => {
    const key = id();
    await bill({}, key).expect(409);
    await post('/appointments/' + booking + '/cancel', {
      version: 1,
      reason: 'Remarcado',
    }).expect(201);
    await bill({}, key).expect(409);
    await post(path(id()), {}, key).expect(404);
    const another = await book(actor.sub, customerId, serviceId);
    await complete([], another);
    await post(path(another), {}, key).expect(201);
    await summary(1, '39.90');
  });

  it('rejects invalid requests, excess discount, inactive or unconsumed materials atomically', async () => {
    const p = await product(),
      q = await product();
    await complete([line(p)]);
    await patch('/products/' + p, { isActive: false });
    const before = await ledger();
    const key = id();
    await api().post(path()).auth(owner, bearer).send({}).expect(400);
    await post(path('wrong'), {}).expect(400);
    await bill({ customerId }, key).expect(400);
    await bill({ items: [line(p)] }, key).expect(400);
    await bill({ materialProductIds: [q] }, key).expect(400);
    await bill({ materialProductIds: [p, id()] }, key).expect(400);
    await bill({ materialProductIds: [p] }, key).expect(409);
    await bill({ discount: '39.91' }, key).expect(400);
    expect((await get('/sales')).body).toMatchObject({ meta: { total: 0 } });
    expect(
      (await bill({ discount: '39.90' }, key).expect(201)).body,
    ).toMatchObject({ total: '0.00' });
    expect(await ledger()).toEqual(before);
  });

  it('replays concurrent requests independent of UUID case or order and rejects different commands', async () => {
    const p = await product(),
      q = await product();
    await complete([line(p), line(q)]);
    const key = id();
    const before = await ledger();
    const [first, second] = await Promise.all([
      bill({ materialProductIds: [p, q], discount: '1.5' }, key).expect(201),
      bill(
        { materialProductIds: [q.toUpperCase(), p], discount: '1.50' },
        key,
      ).expect(201),
    ]);
    expect(first.body).toEqual(second.body);
    await bill({ materialProductIds: [p], discount: '1.50' }, key).expect(409);
    await bill({ materialProductIds: [p, q], discount: '1.51' }, key).expect(
      409,
    );
    await post(
      '/sales',
      { customerId, items: [line(p), line(q)], discount: '1.50' },
      key,
    ).expect(409);
    await post(
      path(id()),
      { materialProductIds: [p, q], discount: '1.50' },
      key,
    ).expect(409);
    expect(await ledger()).toEqual(before);
    await summary(1, '54.50');
  });

  it('keeps the original sales namespace when a direct sale owns the key', async () => {
    const p = await product();
    await complete([line(p)]);
    const key = id();
    const direct = await post(
      '/sales',
      { customerId, items: [line(p)] },
      key,
    ).expect(201);
    expect(direct.body).not.toHaveProperty('appointmentId');
    expect(direct.body).not.toHaveProperty('service');
    await bill({ materialProductIds: [p] }, key).expect(409);
    await summary(1, '8.05');
  });

  it('serializes concurrent bills with different keys and permits exactly one', async () => {
    await complete();
    const responses = await Promise.all([bill(), bill(), bill()]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    await summary(1, terms.price);
    expect((await get('/sales')).body).toMatchObject({ meta: { total: 1 } });
  });

  it('observes either the entire completion or no charge during concurrent billing', async () => {
    const p = await product();
    const key = id(),
      data = { materialProductIds: [p] };
    const [closed, attempt] = await Promise.all([
      complete([line(p, 2)]),
      bill(data, key),
    ]);
    expect([201, 409]).toContain(attempt.status);
    const receipt = await bill(data, key).expect(201);
    if (attempt.status === 201) expect(attempt.body).toEqual(receipt.body);
    expect(receipt.body).toMatchObject({
      total: '56.00',
      items: (closed.body as { materials: object[] }).materials,
    });
    const state = await ledger();
    expect(state.movements).toHaveLength(2);
    expect(state.balances[0].stockQuantity).toBe(0);
    await summary(1, '56.00');
  });

  it('checks both token and live permissions on replay, filters, and every exposed link', async () => {
    const manager = await createTestActor(prisma, a, 'MANAGER');
    const token = jwt.sign(manager),
      employee = jwt.sign({ ...manager, role: 'EMPLOYEE' });
    await complete();
    const key = id();
    await api().post(path()).send({}).expect(401);
    await bill({}, key, employee).expect(403);
    const result = await bill({}, key, token).expect(201);
    const sale = '/sales/' + identifier(result),
      filter = '/sales?appointmentId=' + booking;
    await get(filter, token).expect(200);
    const change = (data: object) =>
      api()
        .patch('/users/' + manager.sub)
        .auth(owner, bearer)
        .send(data)
        .expect(200);
    const limited = async (limitedToken: string) => {
      await bill({}, key, limitedToken).expect(403);
      await get(filter, limitedToken).expect(403);
      const detail = await get(sale, limitedToken).expect(200);
      expect(detail.body).toMatchObject({ service: terms, items: [] });
      const list = await get('/sales', limitedToken).expect(200);
      for (const res of [detail, list]) {
        expect(res.text).not.toContain(customerId);
        expect(res.text).not.toContain(booking);
        expect(res.text).not.toMatch(
          /appointmentId|customerId|professionalId|startsAt|Privado|ana@example/,
        );
      }
    };
    await limited(employee);
    await change({ role: 'EMPLOYEE' });
    await limited(token);
    await change({ isActive: false });
    await bill({}, key, token).expect(401);
    await get(sale, token).expect(401);
    await summary(1, terms.price);
  });

  it('isolates receipts, appointments and keys across companies', async () => {
    const other = await createTestActor(prisma, b, 'OWNER'),
      token = jwt.sign(other);
    const customer = await create('/customers', { name: 'Segundo' }, token);
    const service = await create('/services', terms, token);
    const foreign = await book(other.sub, customer, service, token);
    await complete([], foreign, token);
    await complete();
    await post(path(foreign), {}).expect(404);
    await bill({}, id(), token).expect(404);
    const key = id();
    const local = await bill({}, key).expect(201);
    const remote = await post(path(foreign), {}, key, token).expect(201);
    expect(identifier(remote)).not.toBe(identifier(local));
    expect(remote.body).toMatchObject({
      customerId: customer,
      appointmentId: foreign,
    });
    await get('/sales/' + identifier(remote)).expect(404);
    await cancel(identifier(remote)).expect(404);
    expect((await get('/sales?appointmentId=' + foreign)).body).toMatchObject({
      data: [],
      meta: { total: 0 },
    });
    await summary(1, terms.price);
  });

  it('keeps cents and debit references for all 100 materials with maximum quantities and prices', async () => {
    const categoryId = await create('/categories', { name: 'Lote' });
    const ids = Array.from({ length: 100 }, () => id());
    const quantity = 2147483647;
    await prisma.withCompanyContext(a, (tx) =>
      tx.product.createMany({
        data: ids.map((productId) => ({
          companyId: a,
          id: productId,
          name: productId,
          categoryId,
          salePrice: '9999999999.99',
        })),
      }),
    );
    const stock = app.get(StockMovementsService);
    for (const productId of ids)
      await stock.create(actor, id(), { type: 'ENTRY', productId, quantity });
    const completed = await complete(
      ids.map((productId) => line(productId, quantity)),
    );
    const original = await ledger();
    const key = id();
    const first = await bill(
      { materialProductIds: ids, discount: '0.01' },
      key,
    ).expect(201);
    expect(first.body).toMatchObject({
      items: (completed.body as { materials: object[] }).materials,
      subtotal: '2147483646997852516392.90',
      total: '2147483646997852516392.89',
    });
    const again = await bill(
      { materialProductIds: ids.toReversed(), discount: '0.01' },
      key,
    ).expect(201);
    expect(again.body).toEqual(first.body);
    expect(await ledger()).toEqual(original);
    await summary(1, '2147483646997852516392.89');
  }, 20000);

  describe('Database invariants under the API role', () => {
    let db: Client;
    beforeAll(async () => {
      db = await connectTestRuntime();
    });
    afterAll(async () => {
      await db?.end();
    });

    async function attempt(run: () => Promise<unknown>) {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.company_id',$1,true)", [a]);
        await run();
        await db.query('SET CONSTRAINTS ALL IMMEDIATE');
      } finally {
        await db.query('ROLLBACK');
      }
    }
    async function insertSale(
      amount = terms.price,
      customer: string | null = customerId,
      appointment = booking,
    ) {
      const sale = id();
      await db.query(
        `INSERT INTO public.sales
          (id,company_id,appointment_id,customer_id,created_by_user_id,idempotency_key,subtotal,discount,total)
        VALUES ($1,$2,$3,$4,$5,$6,$7,0,$7)`,
        [sale, a, appointment, customer, actor.sub, id(), amount],
      );
      return sale;
    }
    const insertItem = (
      sale: string,
      p: string,
      quantity = 1,
      price = '8.05',
    ) =>
      db.query(
        `INSERT INTO public.sale_items
          (company_id,sale_id,product_id,product_name,quantity,unit_price,line_total)
        VALUES ($1,$2,$3,'Peça',$4::int,$5::numeric,$4::int*$5::numeric)`,
        [a, sale, p, quantity, price],
      );
    it('requires completion, the exact customer and the complete subtotal', async () => {
      const failure = { code: '23514', constraint: 'appointment_sale_terms' };
      await expect(attempt(() => insertSale())).rejects.toMatchObject(failure);
      await complete();
      const other = await create('/customers', { name: 'Outro' });
      await expect(
        attempt(() => insertSale(terms.price, other)),
      ).rejects.toMatchObject(failure);
      await expect(
        attempt(() => insertSale(terms.price, null)),
      ).rejects.toMatchObject(failure);
      await expect(attempt(() => insertSale('39.91'))).rejects.toMatchObject(
        failure,
      );
      await expect(attempt(() => insertSale('39.89'))).rejects.toMatchObject(
        failure,
      );
      await summary(0, '0.00');
    });

    it('enforces the tenant FK, uniqueness even after cancellation, RLS and limited privileges', async () => {
      const other = await createTestActor(prisma, b, 'OWNER'),
        token = jwt.sign(other);
      const foreign = await book(
        other.sub,
        await create('/customers', { name: 'Outro' }, token),
        await create('/services', terms, token),
        token,
      );
      await complete([], foreign, token);
      const remote = identifier(
        await post(path(foreign), {}, id(), token).expect(201),
      );
      await expect(
        attempt(() => insertSale(terms.price, customerId, foreign)),
      ).rejects.toMatchObject({
        code: '23503',
        constraint: 'sales_company_id_appointment_id_fkey',
      });
      await complete();
      const sale = identifier(await bill().expect(201));
      await cancel(sale).expect(201);
      await expect(attempt(() => insertSale())).rejects.toMatchObject({
        code: '23505',
        constraint: 'sales_company_id_appointment_id_key',
      });
      await attempt(async () => {
        expect(
          (
            await db.query(
              'SELECT id,appointment_id FROM public.sales WHERE id IN ($1,$2)',
              [sale, remote],
            )
          ).rows,
        ).toEqual([{ id: sale, appointment_id: booking }]);
        expect(
          (
            await db.query(`SELECT has_table_privilege('public.sales','UPDATE,DELETE') AS mutable,
          has_function_privilege('public.check_billed_material()','EXECUTE') AS material,
          has_function_privilege('public.check_sale_movement()','EXECUTE') AS movement,
          has_function_privilege('public.check_appointment_sale()','EXECUTE') AS terms`)
          ).rows,
        ).toEqual([
          { mutable: false, material: false, movement: false, terms: false },
        ]);
      });
    });

    it('binds lines to the exact consumption and price, including with immediate constraints', async () => {
      const p = await product(),
        q = await product();
      await complete([line(p, 2)]);
      const failure = {
        code: '23514',
        constraint: 'billed_material_matches_usage',
      };
      await expect(
        attempt(async () => insertItem(await insertSale('47.95'), p)),
      ).rejects.toMatchObject(failure);
      await expect(
        attempt(async () => insertItem(await insertSale('47.95'), q)),
      ).rejects.toMatchObject(failure);
      await expect(
        attempt(async () =>
          insertItem(await insertSale('55.90'), p, 2, '8.00'),
        ),
      ).rejects.toMatchObject(failure);
      await expect(
        attempt(async () => {
          await db.query('SET CONSTRAINTS ALL IMMEDIATE');
          await insertItem(await insertSale(), p, 2);
        }),
      ).rejects.toMatchObject(failure);
      const sale = identifier(await bill().expect(201));
      await expect(attempt(() => insertItem(sale, p, 2))).rejects.toMatchObject(
        failure,
      );
    });

    it('prevents a second debit and requires bounded returns with cancellation', async () => {
      const p = await product();
      await complete([line(p)]);
      const sale = identifier(
        await bill({ materialProductIds: [p] }).expect(201),
      );
      const before = await ledger();
      const movement = (type: 'SALE' | 'SALE_RETURN', quantity: number) =>
        attempt(() =>
          db.query(
            `INSERT INTO public.stock_movements
          (id,company_id,product_id,sale_id,type,quantity,previous_quantity,new_quantity,
           idempotency_key,created_by_user_id)
        VALUES ($1,$2,$3,$4,$5,$6,1,$7,$8,$9)`,
            [
              id(),
              a,
              p,
              sale,
              type,
              quantity,
              type === 'SALE' ? 1 - quantity : 1 + quantity,
              id(),
              actor.sub,
            ],
          ),
        );
      await expect(movement('SALE', 1)).rejects.toMatchObject({
        code: '23514',
        constraint: 'sale_debit_matches_item',
      });
      await expect(movement('SALE_RETURN', 2)).rejects.toMatchObject({
        code: '23514',
        constraint: 'sale_return_within_debit',
      });
      await expect(movement('SALE_RETURN', 1)).rejects.toMatchObject({
        code: '23514',
        constraint: 'sale_return_requires_cancellation',
      });
      expect(await ledger()).toEqual(before);
    });
  });
});
