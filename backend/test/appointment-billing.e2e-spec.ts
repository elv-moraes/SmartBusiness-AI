import 'dotenv/config';
import { randomUUID as id } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import type { JwtPayload } from '../src/auth/jwt-payload.interface';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestActor } from './support/test-actor';
import {
  createTenantFixtures,
  type TenantFixtures,
} from './support/tenant-fixtures';

describe('Appointment billing on PostgreSQL', () => {
  const bearer = { type: 'bearer' } as const;
  const terms = { name: 'Revisão', durationMinutes: 60, price: '39.90' };
  let app: INestApplication<App>, prisma: PrismaService, jwt: JwtService;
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
    app = mod.createNestApplication();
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
});
