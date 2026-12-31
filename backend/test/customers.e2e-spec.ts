import 'dotenv/config';
import { randomUUID } from 'node:crypto';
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

describe('Customers, tenant isolation and sales history', () => {
  const bearer = { type: 'bearer' } as const;
  const empty = {
    count: 0,
    total: '0.00',
    firstPurchaseAt: null,
    lastPurchaseAt: null,
    daysSinceLastPurchase: null,
    averageDaysBetweenPurchases: null,
  };
  let app: INestApplication<App>,
    db: Client,
    prisma: PrismaService,
    jwt: JwtService;
  let tenants: TenantFixtures | undefined;
  let a: string, b: string, actor: JwtPayload, owner: string;
  const api = () => request(app.getHttpServer());
  const get = (path: string, token = owner) =>
    api().get(path).auth(token, bearer);
  const edit = (id: string, changes: object, token = owner) =>
    api()
      .patch('/customers/' + id)
      .auth(token, bearer)
      .send(changes);
  const add = (data: object, token = owner) =>
    api().post('/customers').auth(token, bearer).send(data);
  const sale = (data: object, key: string = randomUUID(), token = owner) =>
    api()
      .post('/sales')
      .auth(token, bearer)
      .set('Idempotency-Key', key)
      .send(data);
  const cancel = (id: string, returnedItems: object[]) =>
    api()
      .post('/sales/' + id + '/cancel')
      .auth(owner, bearer)
      .set('Idempotency-Key', randomUUID())
      .send({ reason: 'Estorno de teste', returnedItems });
  const idOf = (response: request.Response) =>
    (response.body as { id: string }).id;
  const create = async (name = 'Cliente', token = owner) =>
    idOf(await add({ name }, token).expect(201));
  const detail = (id: string) => get('/customers/' + id).expect(200);
  async function inventory() {
    const categoryId = randomUUID(),
      productId = randomUUID();
    await prisma.withCompanyContext(a, async (tx) => {
      await tx.category.create({
        data: { companyId: a, id: categoryId, name: 'Catálogo' },
      });
      await tx.product.create({
        data: {
          companyId: a,
          id: productId,
          categoryId,
          name: 'Café',
          salePrice: '24.99',
        },
      });
    });
    await app
      .get(StockMovementsService)
      .create(actor, randomUUID(), { productId, quantity: 10, type: 'ENTRY' });
    return [{ productId, quantity: 2 }];
  }
  function balance(productId: string) {
    return prisma.withCompanyContext(a, async (tx) => {
      const product = await tx.product.findFirstOrThrow({
        where: { id: productId, companyId: a },
      });
      const sold = await tx.stockMovement.count({
        where: { companyId: a, productId, type: 'SALE' },
      });
      return { stock: product.stockQuantity, sold };
    });
  }
  async function scoped<T>(company: string, action: () => Promise<T>) {
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.company_id',$1,true)", [company]);
      return await action();
    } finally {
      await db.query('ROLLBACK');
    }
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
  });
  afterEach(async () => {
    await tenants?.cleanup();
    tenants = undefined;
  });
  afterAll(async () => {
    await app?.close();
    await db?.end();
  });

  it('supports a private manager profile, clearing contacts and reactivation without erasing the customer', async () => {
    const manager = jwt.sign(await createTestActor(prisma, a, 'MANAGER'));
    const created = await add(
      {
        name: '  Ana Maria ',
        phone: ' +55 (85) 99999-1234 ',
        email: ' ANA@EXAMPLE.TEST ',
        notes: ' Retirar na loja ',
      },
      manager,
    )
      .expect(201)
      .expect('Cache-Control', /no-store/);
    const id = idOf(created);
    expect(created.body).toMatchObject({
      name: 'Ana Maria',
      phone: '+55 (85) 99999-1234',
      email: 'ana@example.test',
      notes: 'Retirar na loja',
      isActive: true,
      version: 1,
    });
    expect(created.body).not.toHaveProperty('companyId');
    const page = await get('/customers', manager)
      .expect(200)
      .expect('Cache-Control', /private/);
    expect(page.body).toMatchObject({
      data: [{ id }],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    expect(page.body).not.toHaveProperty('data.0.notes');
    const profile = await get('/customers/' + id, manager).expect(200);
    expect(profile.body).toMatchObject({
      notes: 'Retirar na loja',
      purchaseSummary: empty,
    });
    const edited = await edit(
      id,
      { version: 1, isActive: false, email: null, phone: null, notes: null },
      manager,
    ).expect(200);
    expect(edited.body).toMatchObject({
      id,
      name: 'Ana Maria',
      isActive: false,
      version: 2,
      email: null,
      phone: null,
      notes: null,
    });
    expect(
      (await get('/customers?isActive=true').expect(200)).body,
    ).toMatchObject({ data: [] });
    expect(
      (await get('/customers?isActive=false').expect(200)).body,
    ).toMatchObject({ data: [{ id }] });
    await edit(id, { version: 2, isActive: true }).expect(200);
    await api()
      .delete('/customers/' + id)
      .auth(owner, bearer)
      .expect(404);
    expect((await detail(id)).body).toMatchObject({
      id,
      isActive: true,
      version: 3,
    });
  });

  it('rejects invalid identities, reserved fields, empty patches and malformed IDs', async () => {
    await api().get('/customers').expect(401);
    await add({ name: 'Ana', companyId: b }).expect(400);
    await add({ name: 'Ana', notes: 'a\0b' }).expect(400);
    await get('/customers?companyId=' + b).expect(400);
    await get('/customers/not-an-id').expect(400);
    const id = await create();
    await edit(id, { version: 1 }).expect(400);
    await edit(id, { version: 1, companyId: b }).expect(400);
    await edit(id, { name: 'Outra' }).expect(400);
    expect((await detail(id)).body).toMatchObject({ version: 1 });
  });

  it('preserves valid Unicode and rejects invalid writes without changing data or version', async () => {
    const name = 'A'.repeat(118) + '✈️';
    const notes = '🛍️'.repeat(500);
    const id = idOf(await add({ name, notes }).expect(201));
    await add({ name: name + 'x' }).expect(400);
    await add({ name: 'Ana', email: 'ana\ud800@example.test' }).expect(400);
    await edit(id, { version: 1, notes: notes + 'x' }).expect(400);
    await edit(id, { version: 1, name: 'Ana\udc00' }).expect(400);
    expect((await detail(id)).body).toMatchObject({ name, notes, version: 1 });
    expect((await get('/customers').expect(200)).body).toMatchObject({
      meta: { total: 1 },
    });
  });

  it('searches literal names and paginates homonyms in stable UUID order', async () => {
    const ids = [await create('Ana'), await create('Ana')].sort();
    const literal = await create('BIA 10%_\\');
    for (const search of ['%', '_', '\\', 'bia 10']) {
      const page = await get('/customers').query({ search }).expect(200);
      expect(page.body).toMatchObject({
        data: [{ id: literal }],
        meta: { total: 1 },
      });
    }
    for (const [index, id] of ids.entries()) {
      const page = await get('/customers')
        .query({ page: index + 1, limit: 1, search: 'ANA' })
        .expect(200);
      expect(page.body).toMatchObject({
        data: [{ id }],
        meta: { total: 2, totalPages: 2 },
      });
    }
  });

  it('accepts only one of two edits based on the same version', async () => {
    const id = await create();
    const results = await Promise.all(
      ['Nome A', 'Nome B'].map((name) => edit(id, { name, version: 1 })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = results.find((r) => r.status === 200)?.body as {
      name: string;
    };
    expect((await detail(id)).body).toMatchObject({
      name: winner.name,
      version: 2,
    });
  });

  it('conceals foreign records and blocks cross-tenant checkout before any inventory change', async () => {
    const other = jwt.sign(await createTestActor(prisma, b, 'OWNER'));
    const foreign = await create('Outra empresa', other),
      local = await create('Local');
    expect((await get('/customers').expect(200)).body).toMatchObject({
      data: [{ id: local }],
      meta: { total: 1 },
    });
    for (const id of [foreign, randomUUID()]) {
      await get('/customers/' + id).expect(404);
      await edit(id, { version: 1, name: 'Indevido' }).expect(404);
      expect(
        (await get('/sales').query({ customerId: id }).expect(200)).body,
      ).toMatchObject({ data: [], meta: { total: 0 } });
    }
    const items = await inventory(),
      key = randomUUID();
    await sale({ items, customerId: foreign }, key).expect(404);
    await sale({ items, customerId: randomUUID() }, key).expect(404);
    expect(await balance(items[0].productId)).toEqual({ stock: 10, sold: 0 });
    await sale({ items, customerId: local }, key).expect(201);
    expect(
      (await get('/sales', other).query({ customerId: local }).expect(200))
        .body,
    ).toMatchObject({ data: [], meta: { total: 0 } });
    expect(
      (await get('/customers/' + foreign, other).expect(200)).body,
    ).toMatchObject({
      name: 'Outra empresa',
      version: 1,
      purchaseSummary: empty,
    });
  });

  it('enforces RLS even without application filters, including empty context and reused connections', async () => {
    const id = await create();
    const visible = () => db.query('SELECT id FROM public.customers');
    const insert = (company: string) =>
      db.query(
        "INSERT INTO public.customers (id,company_id,name,updated_at) VALUES ($1,$2,'Cliente',now())",
        [randomUUID(), company],
      );
    expect((await visible()).rows).toEqual([]);
    await expect(insert(a)).rejects.toMatchObject({ code: '42501' });
    await scoped(a, async () => {
      expect((await visible()).rows).toEqual([{ id }]);
      expect((await insert(a)).rowCount).toBe(1);
      await expect(insert(b)).rejects.toMatchObject({ code: '42501' });
    });
    await scoped(b, async () => {
      expect((await visible()).rows).toEqual([]);
      expect(
        (
          await db.query(
            "UPDATE public.customers SET name='Outro' WHERE id=$1",
            [id],
          )
        ).rowCount,
      ).toBe(0);
    });
    expect((await visible()).rows).toEqual([]);
  });

  it('grants only specific updates, denies deletion and protects customer ownership in sales with a composite FK', async () => {
    const id = await create();
    const other = jwt.sign(await createTestActor(prisma, b, 'OWNER'));
    const foreign = await create('Outra empresa', other);
    const grants = await db.query(`SELECT
      has_table_privilege(current_user,'public.customers','DELETE,TRUNCATE,REFERENCES,TRIGGER,UPDATE') AS extra,
      has_column_privilege(current_user,'public.customers','company_id','UPDATE') AS tenant,
      has_column_privilege(current_user,'public.customers','id','UPDATE') AS identifier,
      has_column_privilege(current_user,'public.customers','created_at','UPDATE') AS creation,
      has_column_privilege(current_user,'public.customers','name','UPDATE') AS edit`);
    expect(grants.rows).toEqual([
      {
        extra: false,
        tenant: false,
        identifier: false,
        creation: false,
        edit: true,
      },
    ]);
    await expect(
      scoped(a, () =>
        db.query('DELETE FROM public.customers WHERE id=$1', [id]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      scoped(a, () =>
        db.query('UPDATE public.customers SET company_id=$1 WHERE id=$2', [
          b,
          id,
        ]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      scoped(a, () =>
        db.query(
          `INSERT INTO public.sales
      (id,company_id,created_by_user_id,idempotency_key,subtotal,discount,total,customer_id)
      VALUES ($1,$2,$3,$4,1,0,1,$5)`,
          [randomUUID(), a, actor.sub, randomUUID(), foreign],
        ),
      ),
    ).rejects.toMatchObject({
      code: '23503',
      constraint: 'sales_company_id_customer_id_fkey',
    });
  });

  it('keeps only completed purchases in the summary while retaining cancelled receipts in filtered history', async () => {
    const customerId = await create(),
      other = await create(),
      items = await inventory();
    const first = await sale({ items, customerId, discount: '1.01' }).expect(
      201,
    );
    const second = await sale({ items, customerId }).expect(201);
    await sale({ items, customerId: other }).expect(201);
    const anonymous = await sale({ items }).expect(201);
    expect(anonymous.body).not.toHaveProperty('customerId');
    const firstAt = (first.body as { createdAt: string }).createdAt;
    const lastAt = (second.body as { createdAt: string }).createdAt;
    expect((await detail(customerId)).body).toMatchObject({
      purchaseSummary: {
        count: 2,
        total: '98.95',
        firstPurchaseAt: firstAt,
        lastPurchaseAt: lastAt,
        daysSinceLastPurchase: 0,
      },
    });
    await edit(customerId, {
      name: 'Nome alterado',
      isActive: false,
      version: 1,
    }).expect(200);
    const cancelled = await cancel(idOf(second), items).expect(201);
    expect(cancelled.body).toMatchObject({ customerId, status: 'CANCELLED' });
    const all = await get('/sales').query({ customerId, limit: 1 }).expect(200);
    expect(all.body).toMatchObject({
      data: [{ customerId }],
      meta: { total: 2, totalPages: 2 },
    });
    const completed = await get('/sales')
      .query({
        customerId,
        productId: items[0].productId,
        startDate: firstAt,
        status: 'COMPLETED',
      })
      .expect(200);
    expect(completed.body).toMatchObject({
      data: [{ id: idOf(first), customerId, total: '48.97' }],
      meta: { total: 1 },
    });
    const history = await get('/sales')
      .query({ customerId, status: 'CANCELLED' })
      .expect(200);
    expect(history.body).toMatchObject({
      data: [{ id: idOf(second), customerId }],
      meta: { total: 1 },
    });
    expect((await detail(customerId)).body).toMatchObject({
      purchaseSummary: { count: 1, total: '48.97', lastPurchaseAt: firstAt },
    });
    await cancel(idOf(first), []).expect(201);
    expect((await detail(customerId)).body).toMatchObject({
      isActive: false,
      purchaseSummary: empty,
    });
    expect((await detail(other)).body).toMatchObject({
      purchaseSummary: { count: 1, total: '49.98' },
    });
  });

  it('replays the same checkout once, rejects changed identity and checks activity only for new sales', async () => {
    const customerId = await create(),
      other = await create(),
      items = await inventory(),
      key = randomUUID();
    const command = { customerId, items };
    const responses = await Promise.all(
      Array.from({ length: 4 }, () => sale(command, key).expect(201)),
    );
    expect(new Set(responses.map(idOf)).size).toBe(1);
    await edit(customerId, { version: 1, isActive: false }).expect(200);
    const replay = await sale(
      { items, customerId: customerId.toUpperCase() },
      key,
    ).expect(201);
    expect(replay.body).toEqual(responses[0].body);
    await sale({ items }, key).expect(409);
    await sale({ items, customerId: other }, key).expect(409);
    const fresh = randomUUID();
    await sale(command, fresh).expect(409);
    expect(await balance(items[0].productId)).toEqual({ stock: 8, sold: 1 });
    await edit(customerId, { version: 2, isActive: true }).expect(200);
    await sale(command, fresh).expect(201);
    const anonymous = randomUUID();
    await sale({ items }, anonymous).expect(201);
    await sale(command, anonymous).expect(409);
    expect(await balance(items[0].productId)).toEqual({ stock: 4, sold: 3 });
  });

  it('hides the customer link from employees, immediately after demotion and until a promoted user logs in again', async () => {
    const manager = await createTestActor(prisma, a, 'MANAGER');
    const employee = await createTestActor(prisma, a, 'EMPLOYEE');
    const managerToken = jwt.sign(manager),
      employeeToken = jwt.sign(employee);
    const created = await add({
      name: 'Ana',
      email: 'ana@example.test',
      phone: '999990000',
      notes: 'Retirar no local',
    }).expect(201);
    const customerId = idOf(created),
      items = await inventory(),
      key = randomUUID();
    const registered = await sale(
      { customerId, items },
      key,
      managerToken,
    ).expect(201);
    const url = '/sales/' + idOf(registered);
    expect(registered.body).toMatchObject({ customerId });
    for (const field of ['customer', 'name', 'email', 'notes', 'phone'])
      expect(registered.body).not.toHaveProperty(field);
    const filter = '/sales?customerId=' + customerId;
    await get(filter, managerToken).expect(200);
    async function restricted(token: string) {
      await get('/customers', token).expect(403);
      await get('/customers/' + customerId, token).expect(403);
      await add({ name: 'Novo' }, token).expect(403);
      await edit(customerId, { version: 1, isActive: false }, token).expect(
        403,
      );
      await get(filter, token).expect(403);
      await sale({ customerId, items }, key, token).expect(403);
      for (const path of ['/sales', url]) {
        const result = await get(path, token)
          .expect(200)
          .expect('Cache-Control', /no-store/);
        expect(result.text).not.toContain('customerId');
        expect(result.text).not.toContain(customerId);
        expect(result.text).not.toContain('ana@example.test');
      }
    }
    await restricted(employeeToken);
    await prisma.withCompanyContext(a, async (tx) => {
      await tx.user.update({
        where: { id: manager.sub, companyId: a },
        data: { role: 'EMPLOYEE' },
        select: { id: true },
      });
      await tx.user.update({
        where: { id: employee.sub, companyId: a },
        data: { role: 'MANAGER' },
        select: { id: true },
      });
    });
    await restricted(managerToken);
    await restricted(employeeToken);
    const renewed = jwt.sign({ ...employee, role: 'MANAGER' });
    expect((await get(url, renewed).expect(200)).body).toMatchObject({
      customerId,
    });
    await prisma.withCompanyContext(a, (tx) =>
      tx.user.update({
        where: { companyId: a, id: employee.sub },
        data: { isActive: false },
        select: { id: true },
      }),
    );
    await get('/customers', renewed).expect(401);
    await edit(customerId, { version: 1, name: 'Tarde' }, renewed).expect(401);
    await get(filter, renewed).expect(401);
    expect((await detail(customerId)).body).toMatchObject({
      isActive: true,
      name: 'Ana',
      version: 1,
    });
  });

  it('holds a shared lock against deactivation until checkout commits', async () => {
    const customerId = await create(),
      items = await inventory();
    const context = jest.spyOn(prisma, 'withCompanyContext');
    let checked = false;
    try {
      context.mockImplementationOnce((company, run, options) =>
        prisma.withCompanyContext(
          company,
          async (tx) => {
            const receipt = await run(tx);
            // An FK alone uses KEY SHARE and would allow a concurrent non-key update.
            await expect(
              scoped(company, () =>
                db.query(
                  'SELECT id FROM public.customers WHERE id=$1 FOR NO KEY UPDATE NOWAIT',
                  [customerId],
                ),
              ),
            ).rejects.toMatchObject({ code: '55P03' });
            checked = true;
            return receipt;
          },
          options,
        ),
      );
      await sale({ customerId, items }).expect(201);
      expect(checked).toBe(true);
    } finally {
      context.mockRestore();
    }
    await edit(customerId, { version: 1, isActive: false }).expect(200);
    await sale({ customerId, items }).expect(409);
    expect(await balance(items[0].productId)).toEqual({ stock: 8, sold: 1 });
  });
});
