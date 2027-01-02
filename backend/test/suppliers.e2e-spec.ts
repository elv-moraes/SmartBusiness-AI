import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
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

describe('Supplier management and restocking on PostgreSQL', () => {
  let app: INestApplication<App>, prisma: PrismaService, jwt: JwtService;
  let tenants: TenantFixtures | undefined;
  let actor: JwtPayload, owner: string, foreign: string, otherCompany: string;
  const bearer = { type: 'bearer' } as const;
  const api = () => request(app.getHttpServer());
  const get = (path: string, token = owner) =>
    api().get(path).auth(token, bearer);
  const create = (body: object, token = owner) =>
    api().post('/suppliers').auth(token, bearer).send(body);
  const path = (id: string) => '/suppliers/' + id;
  const update = (id: string, body: object, token = owner) =>
    api().patch(path(id)).auth(token, bearer).send(body);
  const items = (id: string, token = owner) =>
    get(path(id) + '/products', token);
  const idOf = (r: request.Response) => (r.body as { id: string }).id;
  const register = async (productIds: string[] = [], name = 'Distribuidora') =>
    idOf(await create({ name, productIds }).expect(201));
  async function product(
    name = 'Peça',
    minimumStock = 0,
    quantity = 0,
    companyId = actor.companyId,
  ) {
    const productId = randomUUID();
    await prisma.withCompanyContext(companyId, async (tx) => {
      const category = await tx.category.create({
        data: { companyId, name: randomUUID() },
      });
      await tx.product.create({
        data: {
          companyId,
          id: productId,
          categoryId: category.id,
          name,
          minimumStock,
          salePrice: '9.99',
        },
      });
    });
    if (quantity)
      await app
        .get(StockMovementsService)
        .create(actor, randomUUID(), { type: 'ENTRY', productId, quantity });
    return productId;
  }
  async function inventory() {
    const { companyId } = actor;
    return prisma.withCompanyContext(companyId, async (tx) => ({
      products: await tx.product.findMany({
        where: { companyId },
        orderBy: { id: 'asc' },
      }),
      ledger: await tx.stockMovement.findMany({
        where: { companyId },
        orderBy: { id: 'asc' },
      }),
    }));
  }

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);
    jwt = app.get(JwtService);
  });
  beforeEach(async () => {
    tenants = await createTenantFixtures();
    otherCompany = tenants.b;
    actor = await createTestActor(prisma, tenants.a, 'OWNER');
    owner = jwt.sign(actor);
    foreign = jwt.sign(await createTestActor(prisma, tenants.b, 'OWNER'));
  });
  afterEach(async () => {
    await tenants?.cleanup();
    tenants = undefined;
  });
  afterAll(async () => {
    await app?.close();
  });

  it('allows managers to maintain contacts without exposing tenant ids or putting notes in lists', async () => {
    const token = jwt.sign(
      await createTestActor(prisma, actor.companyId, 'MANAGER'),
    );
    const body = {
      name: '  Central  ',
      contactName: '  Ana  ',
      email: ' Ana@EXAMPLE.TEST ',
      phone: '+55 85 91234-5678',
      notes: '  Recepção B ',
    };
    const saved = await create(body, token)
      .expect(201)
      .expect('Cache-Control', 'private, no-store');
    const id = idOf(saved);
    expect(saved.body).toMatchObject({
      name: 'Central',
      contactName: 'Ana',
      email: 'ana@example.test',
      phone: body.phone,
      notes: 'Recepção B',
      version: 1,
      isActive: true,
    });
    expect(saved.body).not.toHaveProperty('companyId');
    const detail = await get(path(id), token)
      .expect(200)
      .expect('Cache-Control', /no-store/);
    expect(detail.body).toEqual(saved.body);
    const list = await get('/suppliers', token)
      .expect(200)
      .expect('Cache-Control', /no-store/);
    expect(list.body).toEqual({
      data: [
        {
          id,
          name: 'Central',
          contactName: 'Ana',
          email: 'ana@example.test',
          phone: body.phone,
          version: 1,
          isActive: true,
        },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    const clear = { contactName: null, phone: null, email: null, notes: null };
    const edit = await update(id, { version: 1, ...clear }, token)
      .expect(200)
      .expect('Cache-Control', /no-store/);
    expect(edit.body).toMatchObject({ ...clear, id, version: 2 });
    await items(id, token)
      .expect(200)
      .expect('Cache-Control', /no-store/);
  });

  it('blocks unauthenticated users and employees on all five routes', async () => {
    const id = await register(),
      token = jwt.sign(
        await createTestActor(prisma, actor.companyId, 'EMPLOYEE'),
      );
    for (const route of ['/suppliers', path(id), path(id) + '/products']) {
      await api().get(route).expect(401);
      await get(route, token).expect(403);
    }
    await api().post('/suppliers').send({ name: 'Teste' }).expect(401);
    await api().patch(path(id)).send({ version: 1, name: 'Teste' }).expect(401);
    await create({ name: 'Teste' }, token).expect(403);
    await update(id, { version: 1, isActive: false }, token).expect(403);
    await api().delete(path(id)).auth(owner, bearer).expect(404);
  });

  it('immediately rejects a demoted or deactivated manager with a valid token', async () => {
    const person = await createTestActor(prisma, actor.companyId, 'MANAGER');
    const token = jwt.sign(person);
    const id = idOf(await create({ name: 'Central' }, token).expect(201));
    const change = (body: object) =>
      api()
        .patch('/users/' + person.sub)
        .auth(owner, bearer)
        .send(body)
        .expect(200);
    await change({ role: 'EMPLOYEE' });
    await get('/suppliers', token).expect(403);
    await get(path(id), token).expect(403);
    await items(id, token).expect(403);
    await create({ name: 'Outra' }, token).expect(403);
    await update(id, { version: 1, name: 'Outro' }, token).expect(403);
    const oldEmployee = jwt.sign({ ...person, role: 'EMPLOYEE' });
    await change({ role: 'MANAGER' });
    await get(path(id), oldEmployee).expect(403);
    await change({ isActive: false });
    await get(path(id), token).expect(401);
    await update(id, { version: 1, isActive: false }, token).expect(401);
    expect((await get(path(id)).expect(200)).body).toMatchObject({
      version: 1,
      name: 'Central',
      isActive: true,
    });
  });

  it('rejects client tenant ids, malformed ids, ambiguous updates and direct balance changes', async () => {
    const id = await register(),
      p = await product();
    await create({ name: 'Novo', companyId: otherCompany }).expect(400);
    await create({ name: 'Novo', productIds: [p, p.toUpperCase()] }).expect(
      400,
    );
    await get('/suppliers').query({ companyId: otherCompany }).expect(400);
    await get('/suppliers/no-id').expect(400);
    await items(id)
      .query({ lowStockOnly: 'true', isActive: 'false' })
      .expect(400);
    await items(id).query({ limit: 101 }).expect(400);
    for (const patch of [
      { version: 1 },
      { name: 'Outro' },
      { version: 1, companyId: otherCompany },
      { version: 1, stockQuantity: 8 },
      { version: 1, addProductIds: [p], removeProductIds: [p.toUpperCase()] },
    ]) {
      await update(id, patch).expect(400);
    }
    expect((await get(path(id)).expect(200)).body).toMatchObject({
      version: 1,
    });
  });

  it('limits each list to 100 products without limiting the full catalog', async () => {
    const { companyId } = actor;
    const ids = Array.from({ length: 101 }, () => randomUUID());
    await prisma.withCompanyContext(companyId, async (tx) => {
      const category = await tx.category.create({
        data: { companyId, name: randomUUID() },
      });
      await tx.product.createMany({
        data: ids.map((id, index) => ({
          id,
          companyId,
          categoryId: category.id,
          name: 'Peça ' + String(index).padStart(3, '0'),
          salePrice: '9.99',
        })),
      });
    });
    await create({ name: 'Excesso', productIds: ids }).expect(400);
    expect((await get('/suppliers').expect(200)).body).toMatchObject({
      meta: { total: 0 },
    });

    const batch = ids.slice(0, 100);
    const id = await register(batch);
    await update(id, { version: 1, removeProductIds: batch }).expect(200);
    await update(id, { version: 2, addProductIds: ids }).expect(400);
    await update(id, { version: 2, addProductIds: batch }).expect(200);
    await update(id, { version: 3, addProductIds: [ids[100]] }).expect(200);
    await update(id, { version: 4, removeProductIds: ids }).expect(400);
    const page = await items(id).query({ page: 2, limit: 100 }).expect(200);
    expect(page.body).toMatchObject({
      supplierVersion: 4,
      data: [{ id: ids[100] }],
      meta: { page: 2, total: 101, totalPages: 2 },
    });
  });

  it('hides existing foreign suppliers, products and associations in either direction', async () => {
    const p = await product(),
      other = await product('Outro', 0, 0, otherCompany);
    const id = await register([p]);
    const foreignId = idOf(
      await create({ name: 'Central', productIds: [other] }, foreign).expect(
        201,
      ),
    );
    await get(path(foreignId)).expect(404);
    await items(foreignId).expect(404);
    await update(foreignId, { version: 1, name: 'Alterado' }).expect(404);
    await update(id, { version: 1, removeProductIds: [other] }).expect(404);
    expect(
      (await get('/suppliers').query({ productId: other }).expect(200)).body,
    ).toMatchObject({ data: [], meta: { total: 0 } });
    expect(
      (await get('/suppliers', foreign).query({ productId: p }).expect(200))
        .body,
    ).toMatchObject({ data: [] });
    expect((await items(foreignId, foreign).expect(200)).body).toMatchObject({
      supplierVersion: 1,
      data: [{ id: other }],
    });
    expect((await items(id).expect(200)).body).toMatchObject({
      supplierVersion: 1,
      data: [{ id: p }],
    });
  });

  it('rolls back the entire contact edit, version and removals on any rejected link', async () => {
    const p = await product(),
      q = await product(),
      bad = await product('Outro', 0, 0, otherCompany);
    await create({ name: 'Sem efeito', productIds: [q, bad] }).expect(404);
    const id = await register([p]);
    await update(id, {
      name: 'Troca',
      version: 1,
      removeProductIds: [p],
      addProductIds: [q, bad],
    }).expect(404);
    await update(id, { version: 1, removeProductIds: [p, q] }).expect(404);
    await update(id, { version: 1, addProductIds: [q, p] }).expect(409);
    expect((await get('/suppliers').expect(200)).body).toMatchObject({
      data: [{ id, version: 1, name: 'Distribuidora' }],
      meta: { total: 1 },
    });
    expect((await items(id).expect(200)).body).toMatchObject({
      data: [{ id: p }],
    });
    await update(id, {
      version: 1,
      removeProductIds: [p],
      addProductIds: [q],
    }).expect(200);
    expect((await items(id).expect(200)).body).toMatchObject({
      supplierVersion: 2,
      data: [{ id: q }],
    });
  });

  it('finds multiple suppliers per product, paginates stably and treats wildcard characters literally', async () => {
    const p = await product('Peça_A'),
      q = await product('PeçaXB');
    const label = 'Casa%_\\ ABC';
    const ids = [
      await register([p, q], label),
      await register([p], label),
    ].sort();
    await register([q], 'CasaX ABC');
    for (const [index, id] of ids.entries()) {
      const page = await get('/suppliers')
        .query({ search: 'casa%_\\', limit: 1, page: index + 1 })
        .expect(200);
      expect(page.body).toMatchObject({
        data: [{ id }],
        meta: { total: 2, totalPages: 2 },
      });
    }
    expect(
      (await get('/suppliers').query({ productId: p }).expect(200)).body,
    ).toMatchObject({ data: ids.map((id) => ({ id })) });
    const linked = idOf(
      await create({ name: 'Outra', productIds: [p, q] }).expect(201),
    );
    expect(
      (await items(linked).query({ search: '_' }).expect(200)).body,
    ).toMatchObject({ data: [{ id: p }] });
    expect(
      (await items(linked).query({ page: 2, limit: 1 }).expect(200)).body,
    ).toMatchObject({ meta: { page: 2, total: 2, totalPages: 2 } });
  });

  it('matches stock alerts including equality and zero and leaves all product balances and movements unchanged', async () => {
    const empty = await product('Peça A', 2),
      at = await product('Peça B', 3, 3),
      over = await product('Peça C', 2, 3),
      none = await product('Peça D');
    const before = await inventory();
    const id = await register([empty, at, over, none]);
    const result = await items(id).query({ lowStockOnly: true }).expect(200);
    expect(result.body).toMatchObject({
      data: [
        { id: empty, minimumStock: 2, stockQuantity: 0 },
        { id: at, minimumStock: 3, stockQuantity: 3 },
      ],
      meta: { total: 2 },
    });
    const alerts = await get('/stock-alerts').expect(200);
    expect(alerts.body).toMatchObject({
      data: [{ productId: empty }, { productId: at }],
    });
    expect(JSON.stringify(alerts.body)).not.toContain(id);
    await update(id, { version: 1, removeProductIds: [empty] }).expect(200);
    expect(await inventory()).toEqual(before);
  });

  it('keeps links on deactivation, supports removal and only accepts new active links', async () => {
    const p = await product('Peça A', 1),
      q = await product('Peça B'),
      id = await register([p]);
    await update(id, { version: 1, isActive: false }).expect(200);
    await update(id, { version: 2, addProductIds: [q] }).expect(409);
    expect(
      (
        await get('/suppliers')
          .query({ productId: p, isActive: true })
          .expect(200)
      ).body,
    ).toMatchObject({ data: [] });
    expect((await items(id).expect(200)).body).toMatchObject({
      supplierVersion: 2,
      data: [{ id: p }],
    });
    await update(id, { version: 2, isActive: true, addProductIds: [q] }).expect(
      200,
    );
    await api()
      .patch('/products/' + p)
      .auth(owner, bearer)
      .send({ version: 1, isActive: false })
      .expect(200);
    await create({ name: 'Outra', productIds: [p] }).expect(409);
    expect(
      (await items(id).query({ isActive: false }).expect(200)).body,
    ).toMatchObject({ data: [{ id: p, isActive: false }] });
    expect(
      (await items(id).query({ lowStockOnly: true }).expect(200)).body,
    ).toMatchObject({ data: [] });
    await update(id, { version: 3, removeProductIds: [p] }).expect(200);
  });

  it('commits exactly one of two competing edits and the corresponding links', async () => {
    const id = await register(),
      p = await product(),
      q = await product();
    const outputs = await Promise.all(
      [p, q].map((productId) =>
        update(id, { version: 1, name: productId, addProductIds: [productId] }),
      ),
    );
    expect(outputs.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = outputs[0].status === 200 ? p : q;
    expect((await get(path(id)).expect(200)).body).toMatchObject({
      name: winner,
      version: 2,
    });
    expect((await items(id).expect(200)).body).toMatchObject({
      supplierVersion: 2,
      data: [{ id: winner }],
    });
  });

  async function writeAfterConcurrentChange(
    sql: string,
    targetId: string,
    send: () => request.Test,
  ) {
    const db = await connectTestRuntime();
    let pending: Promise<number> | undefined;
    try {
      await db.query('BEGIN');
      await db.query("SELECT set_config('app.company_id',$1,true)", [
        actor.companyId,
      ]);
      const changed = await db.query(sql, [actor.companyId, targetId]);
      expect(changed.rowCount).toBe(1);
      pending = send().then((response) => response.status);

      // Only release our lock once the HTTP transaction is waiting for it.
      const deadline = Date.now() + 3000;
      for (;;) {
        const waiting = await db.query(
          `SELECT 1 FROM pg_locks WHERE NOT granted
           AND pg_backend_pid() = ANY(pg_blocking_pids(pid)) LIMIT 1`,
        );
        if (waiting.rowCount) break;
        if (Date.now() >= deadline)
          throw new Error('Expected the supplier write to wait for a lock');
        await delay(10);
      }
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      await pending;
      throw error;
    } finally {
      await db.end();
    }
    return pending;
  }

  it.each([
    {
      change: 'demotion',
      sql: "UPDATE public.users SET role='EMPLOYEE' WHERE company_id=$1 AND id=$2",
      status: 403,
    },
    {
      change: 'deactivation',
      sql: 'UPDATE public.users SET is_active=false WHERE company_id=$1 AND id=$2',
      status: 401,
    },
  ])(
    'rechecks the manager after concurrent $change before editing contacts or links',
    async ({ sql, status }) => {
      const manager = await createTestActor(prisma, actor.companyId, 'MANAGER');
      const previous = await product();
      const replacement = await product();
      const id = await register([previous]);
      const before = await get(path(id)).expect(200);
      const patch = {
        version: 1,
        contactName: 'Novo contato',
        removeProductIds: [previous],
        addProductIds: [replacement],
      };
      const result = await writeAfterConcurrentChange(sql, manager.sub, () =>
        update(id, patch, jwt.sign(manager)),
      );
      expect(result).toBe(status);
      expect((await get(path(id)).expect(200)).body).toEqual(before.body);
      expect((await items(id).expect(200)).body).toMatchObject({
        supplierVersion: 1,
        data: [{ id: previous }],
      });
    },
  );

  it('rechecks product status after a concurrent deactivation and rolls back the link', async () => {
    const id = await register(),
      p = await product();
    const result = await writeAfterConcurrentChange(
      'UPDATE public.products SET is_active=false, version=version+1 WHERE company_id=$1 AND id=$2',
      p,
      () => update(id, { version: 1, addProductIds: [p] }),
    );
    expect(result).toBe(409);
    expect((await items(id).expect(200)).body).toMatchObject({
      supplierVersion: 1,
      data: [],
    });
  });
});
