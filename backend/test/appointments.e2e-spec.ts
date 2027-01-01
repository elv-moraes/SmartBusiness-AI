import 'dotenv/config';
import { randomUUID as id } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Client } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import type { JwtPayload } from '../src/auth/jwt-payload.interface';
import { PrismaService } from '../src/prisma/prisma.service';
import { StockMovementsService } from '../src/stock-movements/stock-movements.service';
import { createTestActor } from './support/test-actor';
import {
  connectTestRuntime,
  createTenantFixtures,
  type TenantFixtures,
} from './support/tenant-fixtures';

interface Booking {
  id: string;
  startsAt: string;
  endsAt: string;
  status: string;
  version: number;
  materials: { movementId: string; productId: string; quantity: number }[];
}

describe('Services and scheduling on PostgreSQL', () => {
  const bearer = { type: 'bearer' } as const;
  const terms = { name: 'Revisão', durationMinutes: 60, price: '39.90' };
  const begins = '2025-10-13T11:00:00-03:00';
  const adjacent = '2025-10-13T15:00:00Z';
  const overlaps = '2025-10-13T14:59:59.999Z';
  let app: INestApplication<App>,
    db: Client,
    prisma: PrismaService,
    jwt: JwtService,
    tenants: TenantFixtures | undefined;
  let a: string,
    b: string,
    customerId: string,
    professionalId: string,
    serviceId: string,
    actor: JwtPayload,
    owner: string,
    employee: string;
  const api = () => request(app.getHttpServer());
  const get = (path: string, token = owner) =>
    api().get(path).auth(token, bearer);
  const edit = (path: string, data: object, token = owner) =>
    api().patch(path).auth(token, bearer).send(data);
  const post = (
    path: string,
    data: object,
    key: string = id(),
    token = owner,
  ) =>
    api().post(path).auth(token, bearer).set('Idempotency-Key', key).send(data);
  const body = (overrides: object = {}) => ({
    customerId,
    professionalId,
    serviceId,
    startsAt: begins,
    ...overrides,
  });
  const book = (overrides: object = {}, key: string = id(), token = owner) =>
    post('/appointments', body(overrides), key, token);
  const booking = (result: request.Response) => result.body as Booking;
  const reserve = async (overrides: object = {}) =>
    booking(await book(overrides).expect(201));
  const path = (appointment: string) => '/appointments/' + appointment;
  const complete = (
    appointment: string,
    materials: object[] = [],
    key: string = id(),
    version = 1,
  ) => post(path(appointment) + '/complete', { version, materials }, key);
  const cancel = (appointment: string, key: string = id(), version = 1) =>
    post(
      path(appointment) + '/cancel',
      { version, reason: 'Cliente solicitou' },
      key,
    );

  async function inContext(company: string, action: () => Promise<unknown>) {
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.company_id',$1,true)", [company]);
      await action();
    } finally {
      await db.query('ROLLBACK');
    }
  }
  async function client(company = a) {
    return (
      await prisma.withCompanyContext(company, (tx) =>
        tx.customer.create({
          data: {
            companyId: company,
            name: 'Cliente',
            notes: 'Privado',
            email: 'ana@example.test',
          },
        }),
      )
    ).id;
  }
  async function service(company = a) {
    return (
      await prisma.withCompanyContext(company, (tx) =>
        tx.service.create({ data: { companyId: company, ...terms } }),
      )
    ).id;
  }
  async function product(quantity = 5, company = a) {
    const productId = id();
    await prisma.withCompanyContext(company, async (tx) => {
      const category = await tx.category.create({
        data: { companyId: company, name: id() },
      });
      await tx.product.create({
        data: {
          id: productId,
          companyId: company,
          name: 'Peça',
          salePrice: '8.00',
          categoryId: category.id,
        },
      });
    });
    const operator =
      company === a ? actor : await createTestActor(prisma, company, 'OWNER');
    if (quantity)
      await app
        .get(StockMovementsService)
        .create(operator, id(), { type: 'ENTRY', quantity, productId });
    return productId;
  }
  async function inventory() {
    return prisma.withCompanyContext(a, async (tx) => ({
      stock: await tx.product.findMany({
        where: { companyId: a },
        orderBy: { id: 'asc' },
        select: { stockQuantity: true, version: true },
      }),
      debits: await tx.stockMovement.count({
        where: { companyId: a, type: 'SERVICE_USAGE' },
      }),
      sales: await tx.sale.count({ where: { companyId: a } }),
    }));
  }

  beforeAll(async () => {
    db = await connectTestRuntime();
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
    const person = await createTestActor(prisma, a, 'EMPLOYEE');
    professionalId = person.sub;
    employee = jwt.sign(person);
    customerId = await client();
    serviceId = await service();
  });
  afterEach(async () => {
    await tenants?.cleanup();
    tenants = undefined;
  });
  afterAll(async () => {
    await app?.close();
    await db?.end();
  });

  it('supports catalog lookup, unique names per tenant and optimistic edits', async () => {
    const manager = jwt.sign(await createTestActor(prisma, a, 'MANAGER'));
    const data = { ...terms, name: '  Limpeza 50%_ ', price: '25.5' };
    const result = await post('/services', data, id(), manager).expect(201);
    const created = booking(result);
    expect(result.body).toMatchObject({
      name: 'Limpeza 50%_',
      price: '25.50',
      version: 1,
      isActive: true,
    });
    expect(result.body).not.toHaveProperty('companyId');
    await post('/services', data).expect(409);
    await post(
      '/services',
      data,
      id(),
      jwt.sign(await createTestActor(prisma, b, 'OWNER')),
    ).expect(201);
    const url = '/services/' + created.id;
    await get(url, employee).expect(200);
    await get('/services?search=50%25_&limit=1')
      .expect(200)
      .expect((res) => {
        expect(res.body).toMatchObject({
          meta: { total: 1, page: 1, limit: 1, totalPages: 1 },
          data: [{ id: created.id }],
        });
      });
    await edit(url, { version: 1, name: terms.name }).expect(409);
    const edits = await Promise.all([
      edit(url, { version: 1, isActive: false }),
      edit(url, { version: 1, price: '15' }),
    ]);
    expect(edits.map((x) => x.status).sort()).toEqual([200, 409]);
    await edit(url, { version: 2, isActive: true }, manager).expect(200);
    await edit(url, { version: 3 }).expect(400);
    await api().delete(url).auth(owner, bearer).expect(404);
  });

  it('limits the agenda and writes to management, showing only active professional IDs and names', async () => {
    const manager = jwt.sign(await createTestActor(prisma, a, 'MANAGER'));
    const inactive = await createTestActor(prisma, a, 'EMPLOYEE');
    await prisma.withCompanyContext(a, (tx) =>
      tx.user.update({
        where: { id: inactive.sub, companyId: a },
        data: { isActive: false },
        select: { id: true },
      }),
    );
    await api().get('/services').expect(401);
    await api().get('/appointments').expect(401);
    await post('/services', terms, id(), employee).expect(403);
    await edit(
      '/services/' + serviceId,
      { version: 1, price: '10' },
      employee,
    ).expect(403);
    await get('/appointments/professionals', manager)
      .expect(200)
      .expect('Cache-Control', /no-store/)
      .expect((res) => {
        const { data } = res.body as { data: { id: string; name: string }[] };
        expect(data).toHaveLength(3);
        expect(data).toContainEqual({ id: professionalId, name: 'Operador' });
        expect(
          data.every((x) => Object.keys(x).sort().join(',') === 'id,name'),
        ).toBe(true);
      });
    await book({ professionalId: inactive.sub }).expect(409);
    const r = await book({}, id(), manager)
      .expect(201)
      .expect('Cache-Control', /no-store/);
    const url = path(booking(r).id);
    for (const p of [url, '/appointments', '/appointments/professionals'])
      await get(p, employee).expect(403);
    await book({}, id(), employee).expect(403);
    await edit(url, { version: 1, startsAt: adjacent }, employee).expect(403);
    await post(
      url + '/complete',
      { version: 1, materials: [] },
      id(),
      employee,
    ).expect(403);
    await post(
      url + '/cancel',
      { version: 1, reason: 'Teste' },
      id(),
      employee,
    ).expect(403);
  });

  it('rejects tenant injection, bad instants, missing keys and untrusted fields', async () => {
    await api()
      .post('/appointments')
      .auth(owner, bearer)
      .send(body())
      .expect(400);
    for (const change of [
      { companyId: b },
      { price: '7.00' },
      { endsAt: adjacent },
      { status: 'COMPLETED' },
      { startsAt: '2026-10-31T10:00' },
      { startsAt: '2025-02-29T10:00:00Z' },
      { professionalId: 'x' },
    ])
      await book(change).expect(400);
    await get('/appointments?companyId=' + b).expect(400);
    await get('/appointments?limit=101').expect(400);
    await get(
      '/appointments?startDate=' + adjacent + '&endDate=' + adjacent,
    ).expect(400);
    await get('/appointments/invalid').expect(400);
    await post('/services', { ...terms, companyId: b }).expect(400);
    await post('/services', { ...terms, price: 0 }).expect(400);
  });

  it('keeps the agreed service terms through edits, rescheduling and historical replays', async () => {
    const key = id();
    const original = booking(await book({}, key).expect(201));
    expect(original).toMatchObject({
      customerId,
      professionalId,
      serviceId,
      serviceName: terms.name,
      price: terms.price,
      startsAt: '2025-10-13T14:00:00.000Z',
      endsAt: '2025-10-13T15:00:00.000Z',
      status: 'SCHEDULED',
      version: 1,
      materials: [],
    });
    for (const field of [
      'companyId',
      'idempotencyKey',
      'closeKey',
      'email',
      'notes',
      'customer',
    ])
      expect(original).not.toHaveProperty(field);
    await edit('/services/' + serviceId, {
      version: 1,
      name: 'Novo',
      durationMinutes: 20,
      price: '199.99',
    }).expect(200);
    const url = path(original.id);
    await edit(url, { version: 1, startsAt: begins }).expect(400);
    const moved = booking(
      await edit(url, { version: 1, startsAt: overlaps }).expect(200),
    );
    expect(moved).toMatchObject({
      version: 2,
      serviceName: terms.name,
      price: terms.price,
      durationMinutes: 60,
      endsAt: '2025-10-13T15:59:59.999Z',
    });
    await edit(url, { version: 1, startsAt: adjacent }).expect(409);
    await complete(original.id).expect(409);
    expect(
      booking(
        await book(
          { startsAt: original.startsAt, serviceId: serviceId.toUpperCase() },
          key,
        ).expect(201),
      ),
    ).toEqual(moved);
    await book({ startsAt: adjacent }, key).expect(409);
    const saved = booking(await complete(original.id, [], id(), 2).expect(201));
    expect(saved).toMatchObject({
      version: 3,
      status: 'COMPLETED',
      materials: [],
      updatedByUserId: actor.sub,
    });
    expect(booking(await get(url).expect(200))).toEqual(saved);
    expect(booking(await book({}, key).expect(201))).toEqual(saved);
    await edit(url, { version: 3, startsAt: adjacent }).expect(409);
    await cancel(original.id, id(), 3).expect(409);
    expect(await inventory()).toEqual({ stock: [], debits: 0, sales: 0 });
  });

  it('allows adjacent slots, blocks overlaps for either participant and frees a cancellation once', async () => {
    const original = await reserve();
    await book({ customerId: await client(), startsAt: overlaps }).expect(409);
    await book({ professionalId: actor.sub, startsAt: overlaps }).expect(409);
    await book({
      professionalId: actor.sub,
      customerId: await client(),
    }).expect(201);
    const next = await reserve({ startsAt: adjacent });
    await edit(path(next.id), { version: 1, startsAt: overlaps }).expect(409);
    const key = id();
    const cancelled = booking(await cancel(original.id, key).expect(201));
    expect(cancelled).toMatchObject({
      status: 'CANCELLED',
      cancellationReason: 'Cliente solicitou',
      materials: [],
    });
    expect(booking(await cancel(original.id, key).expect(201))).toEqual(
      cancelled,
    );
    await post(
      path(original.id) + '/cancel',
      { version: 1, reason: 'Outro' },
      key,
    ).expect(409);
    await complete(original.id, [], key).expect(409);
    await cancel(next.id, key).expect(409);
    await book().expect(201);
    expect((await inventory()).debits).toBe(0);
  });

  it('lists the history across a window by intersection, with deterministic pages and status', async () => {
    const first = await reserve();
    await cancel(first.id).expect(201);
    const second = await reserve({ startsAt: adjacent });
    await complete(second.id).expect(201);
    const third = await reserve({ startsAt: '2025-10-13T16:00:00Z' });
    await reserve({
      professionalId: actor.sub,
      customerId: await client(),
      startsAt: adjacent,
    });
    const url =
      '/appointments?customerId=' +
      customerId +
      '&professionalId=' +
      professionalId +
      '&serviceId=' +
      serviceId;
    const window = await get(
      url + '&startDate=' + overlaps + '&endDate=2025-10-13T16:00:00Z',
    )
      .expect(200)
      .expect('Cache-Control', /no-store/);
    expect(window.body).toMatchObject({
      meta: { total: 2 },
      data: [{ id: first.id }, { id: second.id }],
    });
    expect((await get(url + '&page=2&limit=1')).body).toMatchObject({
      meta: { total: 3, totalPages: 3 },
      data: [{ id: second.id }],
    });
    expect((await get(url + '&status=SCHEDULED')).body).toMatchObject({
      data: [{ id: third.id }],
    });
    expect((await get(url + '&status=COMPLETED')).body).toMatchObject({
      meta: { total: 1 },
      data: [{ id: second.id }],
    });
  });

  it('persists the actual instant across offsets, rescheduling and replay', async () => {
    const key = id();
    const slot = booking(await book({}, key).expect(201));
    const moved = '2025-10-14T00:15:00.123+05:30';
    const updated = booking(
      await edit(path(slot.id), { version: 1, startsAt: moved }).expect(200),
    );
    // An API round trip alone can hide matching write and read offsets.
    await inContext(a, async () => {
      await db.query("SET LOCAL TIME ZONE 'America/Fortaleza'");
      const result = await db.query(
        `SELECT original_starts_at = $1::timestamptz AS original,
                starts_at = $2::timestamptz AS start,
                ends_at = $2::timestamptz + interval '1 hour' AS finish
         FROM public.appointments WHERE company_id = $3 AND id = $4`,
        [begins, moved, a, slot.id],
      );
      expect(result.rows).toEqual([
        { original: true, start: true, finish: true },
      ]);
    });
    expect(updated.startsAt).toBe('2025-10-13T18:45:00.123Z');
    expect(
      booking(await book({ startsAt: slot.startsAt }, key).expect(201)),
    ).toEqual(updated);
  });

  it('allows completion just after the database start time', async () => {
    const { rows } = await db.query<{ instant: Date }>(
      "SELECT clock_timestamp() - interval '1 minute' AS instant",
    );
    const slot = await reserve({ startsAt: rows[0].instant.toISOString() });
    await complete(slot.id).expect(201);
    await inContext(a, async () => {
      const result = await db.query(
        `SELECT closed_at BETWEEN starts_at AND clock_timestamp() AS valid
         FROM public.appointments WHERE company_id = $1 AND id = $2`,
        [a, slot.id],
      );
      expect(result.rows).toEqual([{ valid: true }]);
    });
  });

  it('prevents premature completion while permitting cancellation', async () => {
    const future = await reserve({ startsAt: '2099-06-10T10:00:00Z' });
    const key = id();
    await complete(future.id, [], key).expect(409);
    await cancel(future.id, key).expect(201);
  });

  it('consumes only declared materials once and links the immutable movement to the work', async () => {
    const productId = await product();
    const materials = [{ productId, quantity: 2 }];
    const scheduled = await reserve();
    expect((await inventory()).stock).toEqual([
      { stockQuantity: 5, version: 1 },
    ]);
    const key = id();
    const completed = booking(
      await complete(scheduled.id, materials, key).expect(201),
    );
    const movementId = completed.materials[0].movementId;
    expect(completed.materials).toEqual([
      { productId, movementId, quantity: 2 },
    ]);
    expect(
      booking(await complete(scheduled.id, materials, key).expect(201)),
    ).toEqual(completed);
    await complete(scheduled.id, [], key).expect(409);
    await complete(scheduled.id, materials, id()).expect(409);
    expect(await inventory()).toEqual({
      stock: [{ stockQuantity: 3, version: 1 }],
      debits: 1,
      sales: 0,
    });
    const url = '/stock-movements/' + movementId;
    expect((await get(url).expect(200)).body).toMatchObject({
      productId,
      type: 'SERVICE_USAGE',
      appointmentId: scheduled.id,
      quantity: 2,
      previousQuantity: 5,
      newQuantity: 3,
    });
    expect((await get(url, employee).expect(200)).body).not.toHaveProperty(
      'appointmentId',
    );
    await post('/stock-movements', {
      type: 'SERVICE_USAGE',
      quantity: 1,
      productId,
    }).expect(400);
  });

  it('rechecks visibility and prevents caching of appointment links on stock reads', async () => {
    const manager = await createTestActor(prisma, a, 'MANAGER');
    const token = jwt.sign(manager);
    const slot = await reserve();
    const completed = booking(
      await complete(slot.id, [
        { productId: await product(), quantity: 1 },
      ]).expect(201),
    );
    const movementId = completed.materials[0].movementId;
    const read = async () => {
      const list = await get('/stock-movements?type=SERVICE_USAGE', token)
        .expect(200)
        .expect('Cache-Control', 'private, no-store');
      const detail = await get('/stock-movements/' + movementId, token)
        .expect(200)
        .expect('Cache-Control', 'private, no-store');
      expect((list.body as { data: unknown[] }).data).toEqual([detail.body]);
      expect(list.body).toMatchObject({ meta: { total: 1 } });
      return detail.body as { id: string; appointmentId?: string };
    };
    expect(await read()).toMatchObject({
      id: movementId,
      appointmentId: slot.id,
    });
    await edit('/users/' + manager.sub, { role: 'EMPLOYEE' }).expect(200);
    expect(await read()).not.toHaveProperty('appointmentId');
    await get(path(slot.id), token).expect(403);
  });

  it('rolls back status, partial debit and key after insufficient stock, then permits a corrected command', async () => {
    const [first, last] = [await product(), await product()].sort();
    const scheduled = await reserve();
    const key = id();
    const before = await inventory();
    await complete(
      scheduled.id,
      [
        { productId: first, quantity: 1 },
        { productId: last, quantity: 6 },
      ],
      key,
    ).expect(409);
    expect(await inventory()).toEqual(before);
    expect(booking(await get(path(scheduled.id)))).toEqual(scheduled);
    await complete(
      scheduled.id,
      [
        { productId: first, quantity: 1 },
        { productId: first.toUpperCase(), quantity: 1 },
      ],
      key,
    ).expect(400);
    await complete(
      scheduled.id,
      [{ productId: last, quantity: 1, price: '1' }],
      key,
    ).expect(400);
    const materials = [
      { productId: first, quantity: 1 },
      { productId: last, quantity: 2 },
    ];
    const completed = booking(
      await complete(scheduled.id, materials, key).expect(201),
    );
    expect(
      booking(
        await complete(scheduled.id, materials.reverse(), key).expect(201),
      ),
    ).toEqual(completed);
    expect((await inventory()).debits).toBe(2);
  });

  it('enforces tenant links and rejects inactive participants without invalidating history', async () => {
    const key = id();
    const first = booking(await book({}, key).expect(201));
    const foreign = await createTestActor(prisma, b, 'OWNER');
    const foreignCustomer = await client(b);
    const foreignService = await service(b);
    for (const field of [
      { customerId: foreignCustomer },
      { professionalId: foreign.sub },
      { serviceId: foreignService },
    ])
      await book({ ...field, startsAt: adjacent }).expect(404);
    const token = jwt.sign(foreign);
    await get('/services/' + serviceId, token).expect(404);
    await edit(
      '/services/' + serviceId,
      { version: 1, name: 'Outro' },
      token,
    ).expect(404);
    await get(path(first.id), token).expect(404);
    await edit(
      path(first.id),
      { version: 1, startsAt: adjacent },
      token,
    ).expect(404);
    await post(
      path(first.id) + '/complete',
      { version: 1, materials: [] },
      id(),
      token,
    ).expect(404);
    await book(
      {
        serviceId: foreignService,
        customerId: foreignCustomer,
        professionalId: foreign.sub,
      },
      key,
      token,
    ).expect(201);
    expect(
      (await get('/appointments?customerId=' + customerId, token)).body,
    ).toMatchObject({ data: [] });
    await edit('/services/' + serviceId, {
      version: 1,
      isActive: false,
    }).expect(200);
    await book({ startsAt: adjacent }).expect(409);
    await edit(path(first.id), { version: 1, startsAt: adjacent }).expect(409);
    await edit('/services/' + serviceId, { version: 2, isActive: true }).expect(
      200,
    );
    await edit('/customers/' + customerId, {
      version: 1,
      isActive: false,
    }).expect(200);
    await book({ startsAt: adjacent }).expect(409);
    expect(booking(await book({}, key).expect(201))).toEqual(first);
    await cancel(first.id).expect(201);
  });

  it('revalidates active membership and roles even for booking and completion replays', async () => {
    const account = await createTestActor(prisma, a, 'MANAGER');
    const manager = jwt.sign(account);
    const key = id(),
      closedKey = id();
    const scheduled = booking(await book({}, key, manager).expect(201));
    const close = () =>
      post(
        path(scheduled.id) + '/complete',
        { version: 1, materials: [] },
        closedKey,
        manager,
      );
    await close().expect(201);
    const change = (data: {
      role?: 'EMPLOYEE' | 'MANAGER';
      isActive?: boolean;
    }) =>
      prisma.withCompanyContext(a, (tx) =>
        tx.user.update({
          where: { id: account.sub, companyId: a },
          data,
          select: { id: true },
        }),
      );
    await change({ role: 'EMPLOYEE' });
    await get('/appointments', manager).expect(403);
    await get('/appointments/professionals', manager).expect(403);
    await book({}, key, manager).expect(403);
    await close().expect(403);
    await edit(
      '/services/' + serviceId,
      { version: 1, price: '0' },
      manager,
    ).expect(403);
    await change({ isActive: false });
    await get('/services', manager).expect(401);
    await close().expect(401);
  });

  it('refuses foreign and inactive materials with no side effects', async () => {
    const scheduled = await reserve();
    const other = await product(1, b);
    const local = await product();
    await edit('/products/' + local, { version: 1, isActive: false }).expect(
      200,
    );
    const before = await inventory();
    await complete(scheduled.id, [{ productId: other, quantity: 1 }]).expect(
      404,
    );
    await complete(scheduled.id, [{ productId: local, quantity: 1 }]).expect(
      409,
    );
    expect(await inventory()).toEqual(before);
    expect(booking(await get(path(scheduled.id)))).toEqual(scheduled);
  });

  it('enforces RLS on the two new tables, with immutable ownership and protected snapshots', async () => {
    const slot = await reserve();
    for (const table of ['services', 'appointments']) {
      const read = () => db.query('SELECT id FROM public.' + table);
      expect((await read()).rowCount).toBe(0);
      await inContext(a, async () => expect((await read()).rowCount).toBe(1));
      await inContext(b, async () => expect((await read()).rowCount).toBe(0));
      expect((await read()).rowCount).toBe(0);
      const { rows } = await db.query(
        "SELECT cmd,roles::text AS roles FROM pg_policies WHERE schemaname='public' AND tablename=$1 ORDER BY cmd",
        [table],
      );
      expect(rows).toEqual(
        ['INSERT', 'SELECT', 'UPDATE'].map((cmd) => ({
          cmd,
          roles: '{smartbusiness_app}',
        })),
      );
      await inContext(a, () =>
        expect(db.query('DELETE FROM public.' + table)).rejects.toMatchObject({
          code: '42501',
        }),
      );
      await inContext(a, () =>
        expect(
          db.query('UPDATE public.' + table + ' SET company_id=$1', [b]),
        ).rejects.toMatchObject({ code: '42501' }),
      );
    }
    await inContext(a, () =>
      expect(
        db.query('UPDATE public.appointments SET price=0 WHERE id=$1', [
          slot.id,
        ]),
      ).rejects.toMatchObject({ code: '42501' }),
    );
    await inContext(b, async () =>
      expect(
        (
          await db.query(
            'UPDATE public.appointments SET version=version+1 WHERE id=$1',
            [slot.id],
          )
        ).rowCount,
      ).toBe(0),
    );
    await inContext(b, () =>
      expect(
        db.query(
          'INSERT INTO public.services (id,company_id,name,price,duration_minutes,updated_at) VALUES($1,$2,$3,0,1,now())',
          [id(), a, 'Outro'],
        ),
      ).rejects.toMatchObject({ code: '42501' }),
    );
  });

  it('rejects an overlap in PostgreSQL, including a direct edit outside the availability check', async () => {
    const original = await reserve(),
      second = await reserve({ startsAt: adjacent });
    await inContext(a, () =>
      expect(
        db.query(
          "UPDATE public.appointments SET starts_at=starts_at-interval '1 millisecond',ends_at=ends_at-interval '1 millisecond',version=version+1 WHERE id=$1",
          [second.id],
        ),
      ).rejects.toMatchObject({ code: '23P01' }),
    );
    const foreign = await createTestActor(prisma, b, 'EMPLOYEE');
    const insert = (
      company: string,
      customer: string,
      professional: string,
      service: string,
    ) =>
      db.query(
        `INSERT INTO public.appointments(id,company_id,customer_id,professional_id,service_id,service_name,price,duration_minutes,original_starts_at,starts_at,ends_at,idempotency_key,created_by_user_id,updated_by_user_id,updated_at)
    VALUES($1,$2,$3,$4,$5,'Teste',1.00,60,$6,$6,$6::timestamptz+interval '1 hour',$7,$8,$8,now())`,
        [
          id(),
          company,
          customer,
          professional,
          service,
          '2025-10-15T10:00Z',
          id(),
          actor.sub,
        ],
      );
    await inContext(b, () =>
      expect(
        insert(a, customerId, professionalId, serviceId),
      ).rejects.toMatchObject({ code: '42501' }),
    );
    const foreignCustomer = await client(b),
      foreignService = await service(b);
    for (const [c, p, s] of [
      [customerId, foreign.sub, serviceId],
      [foreignCustomer, professionalId, serviceId],
      [customerId, professionalId, foreignService],
    ]) {
      await inContext(a, () =>
        expect(insert(a, c, p, s)).rejects.toMatchObject({ code: '23503' }),
      );
    }
    await cancel(original.id).expect(201);
    await inContext(a, () =>
      expect(
        db.query(
          "UPDATE public.appointments SET status='SCHEDULED',version=version+1,close_key=NULL,closed_at=NULL,cancellation_reason=NULL WHERE id=$1",
          [original.id],
        ),
      ).rejects.toMatchObject({ code: '23514' }),
    );
  });

  it.each(['booking', 'rescheduling'])(
    'returns 409 on a late exclusion conflict during %s',
    async (operation) => {
      // Exercise each exclusion separately, sharing only one participant.
      const competing = await reserve({
        startsAt: '2025-10-13T16:00:00Z',
        ...(operation === 'booking'
          ? { customerId: await client() }
          : { professionalId: actor.sub }),
      });
      const original =
        operation === 'rescheduling'
          ? await reserve({ startsAt: adjacent })
          : undefined;
      const key = id();
      const attempt = () =>
        original
          ? edit(path(original.id), { startsAt: begins, version: 1 })
          : book({}, key);

      // An independent transaction moves into the slot. Until it commits,
      // the availability query sees the old time but the GiST check waits.
      await db.query('BEGIN');
      let pending: Promise<request.Response> | undefined;
      try {
        await db.query("SELECT set_config('app.company_id',$1,true)", [a]);
        await db.query(
          `UPDATE public.appointments SET starts_at=$1, ends_at=$1::timestamptz+interval '1 hour',
             version=version+1 WHERE id=$2 AND company_id=$3`,
          [begins, competing.id, a],
        );
        pending = attempt().then((response) => response);
        const deadline = Date.now() + 3000;
        for (;;) {
          const waiting = await db.query(
            `SELECT 1 FROM pg_locks WHERE NOT granted
             AND pg_backend_pid() = ANY(pg_blocking_pids(pid)) LIMIT 1`,
          );
          if (waiting.rowCount) break;
          if (Date.now() >= deadline)
            throw new Error('Expected a conflicting write');
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        await db.query('COMMIT');
      } catch (error) {
        await db.query('ROLLBACK');
        await pending;
        throw error;
      }
      const response = await pending;
      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({
        message:
          'O cliente ou o profissional já tem um atendimento nesse horário.',
      });
      if (original)
        expect(booking(await get(path(original.id)).expect(200))).toEqual(
          original,
        );
      await cancel(competing.id, id(), 2).expect(201);
      await attempt().expect(original ? 200 : 201);
    },
  );

  it('rejects debits added before or after the transaction that completed an appointment', async () => {
    const productId = await product(),
      slot = await reserve();
    const debit = () =>
      db.query(
        `INSERT INTO public.stock_movements
   (id,company_id,product_id,appointment_id,type,quantity,previous_quantity,new_quantity,idempotency_key,created_by_user_id)
   VALUES ($1,$2,$3,$4,'SERVICE_USAGE',1,5,4,$5,$6)`,
        [id(), a, productId, slot.id, id(), actor.sub],
      );
    await inContext(a, () =>
      expect(debit()).rejects.toMatchObject({ code: '23514' }),
    );
    await complete(slot.id).expect(201);
    await inContext(a, () =>
      expect(debit()).rejects.toMatchObject({ code: '23514' }),
    );
    expect((await inventory()).debits).toBe(0);
  });

  it.each(['customer', 'professional'])(
    'keeps one booking on concurrent %s overlap',
    async (resource) => {
      const changes =
        resource === 'professional'
          ? { customerId: await client() }
          : { professionalId: actor.sub };
      const results = await Promise.all([
        book(),
        book({ ...changes, startsAt: overlaps }),
      ]);
      expect(results.map((x) => x.status).sort()).toEqual([201, 409]);
      expect((await get('/appointments')).body).toMatchObject({
        meta: { total: 1 },
      });
    },
  );

  it('serializes identical retries and prevents a second material debit even under contention', async () => {
    const key = id(),
      finish = id(),
      productId = await product();
    const requests = await Promise.all(
      Array.from({ length: 6 }, () => book({}, key)),
    );
    expect(requests.map((x) => x.status)).toEqual(Array(6).fill(201));
    const slot = booking(requests[0]);
    for (const response of requests) expect(booking(response)).toEqual(slot);
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        complete(slot.id, [{ productId, quantity: 2 }], finish),
      ),
    );
    expect(results.map((x) => x.status)).toEqual(Array(6).fill(201));
    for (const response of results)
      expect(booking(response)).toEqual(booking(results[0]));
    expect(await inventory()).toEqual({
      stock: [{ stockQuantity: 3, version: 1 }],
      debits: 1,
      sales: 0,
    });
  });

  it('arbitrates simultaneous cancellation and completion, including inventory', async () => {
    const slot = await reserve(),
      productId = await product();
    const results = await Promise.all([
      complete(slot.id, [{ productId, quantity: 1 }]),
      cancel(slot.id),
    ]);
    expect(results.map((x) => x.status).sort()).toEqual([201, 409]);
    const result = booking(await get(path(slot.id)));
    const used = results[0].status === 201 ? 1 : 0;
    expect(result.status).toBe(used ? 'COMPLETED' : 'CANCELLED');
    expect(await inventory()).toEqual({
      stock: [{ stockQuantity: 5 - used, version: 1 }],
      debits: used,
      sales: 0,
    });
  });

  it('accepts only one update with the same version and protects the original key', async () => {
    const key = id(),
      slot = booking(await book({}, key).expect(201));
    const changes = await Promise.all(
      [adjacent, overlaps].map((startsAt) =>
        edit(path(slot.id), { version: 1, startsAt }),
      ),
    );
    expect(changes.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(booking(await book({}, key).expect(201))).toEqual(
      booking(changes.find((x) => x.status === 200)!),
    );
  });

  it('sells or consumes the last unit once across modules', async () => {
    const slot = await reserve(),
      productId = await product(1),
      items = [{ productId, quantity: 1 }];
    const results = await Promise.all([
      post('/sales', { items }),
      complete(slot.id, items),
    ]);
    expect(results.map((x) => x.status).sort()).toEqual([201, 409]);
    const sold = results[0].status === 201 ? 1 : 0;
    expect(await inventory()).toEqual({
      stock: [{ stockQuantity: 0, version: 1 }],
      debits: 1 - sold,
      sales: sold,
    });
    expect(booking(await get(path(slot.id))).status).toBe(
      sold ? 'SCHEDULED' : 'COMPLETED',
    );
  });

  it('safely rejects a booking while the professional account is locked, without consuming the key', async () => {
    const key = id();
    await inContext(a, async () => {
      await db.query('UPDATE public.users SET is_active=false WHERE id=$1', [
        professionalId,
      ]);
      await book({}, key).expect(409);
    });
    await book({}, key).expect(201);
  });
});
