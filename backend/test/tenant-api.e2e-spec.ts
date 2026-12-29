import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { UsersService } from '../src/users/users.service';
import {
  assertLocalTestDatabase,
  createTenantFixtures,
  type TenantFixtures,
} from './support/tenant-fixtures';

interface PublicUser {
  id: string;
  companyId: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
}

describe('Login and authenticated tenant endpoints (local PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwt: JwtService;
  let fixtures: TenantFixtures | undefined;
  let a: string;
  let b: string;
  let ownerA: PublicUser;
  let ownerB: PublicUser;
  let tokenA: string;
  let tokenB: string;
  const password = randomUUID();
  let hash: string;

  beforeAll(async () => {
    assertLocalTestDatabase();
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
    expect(await prisma.$queryRaw`SELECT current_user`).toEqual([
      { current_user: 'smartbusiness_app' },
    ]);
    hash = await argon2.hash(password, { type: argon2.argon2id });
  });

  function seedUser(
    companyId: string,
    role: 'OWNER' | 'EMPLOYEE' | 'MANAGER' = 'OWNER',
  ) {
    return prisma.withCompanyContext(companyId, (tx) =>
      tx.user.create({
        data: {
          companyId,
          name: 'Owner',
          email: randomUUID() + '@example.com',
          passwordHash: hash,
          role,
        },
        select: {
          id: true,
          companyId: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
        },
      }),
    );
  }

  beforeEach(async () => {
    fixtures = await createTenantFixtures();
    ({ a, b } = fixtures);
    ownerA = await seedUser(a);
    ownerB = await seedUser(b);
    tokenA = jwt.sign({ sub: ownerA.id, companyId: a, role: 'OWNER' });
    tokenB = jwt.sign({ sub: ownerB.id, companyId: b, role: 'OWNER' });
  });

  afterEach(async () => {
    await fixtures?.cleanup();
    fixtures = undefined;
  });

  afterAll(async () => {
    await app?.close();
  });

  const api = () => request(app.getHttpServer());
  const bearer = { type: 'bearer' } as const;
  function login(email: string, password: string) {
    return api().post('/auth/login').send({ email, password });
  }
  function assertPublic(body: unknown) {
    const rows: unknown[] = Array.isArray(body) ? body : [body];
    for (const row of rows) {
      expect(Object.keys(row as PublicUser).sort()).toEqual([
        'companyId',
        'createdAt',
        'email',
        'id',
        'isActive',
        'name',
        'role',
        'updatedAt',
      ]);
    }
  }

  it('logs in before tenant selection and uses the signed identity on both endpoints', async () => {
    const result = await login(
      '  ' + ownerA.email.toUpperCase() + '  ',
      password,
    ).expect(201);
    const { accessToken, user } = result.body as {
      accessToken: string;
      user: unknown;
    };
    expect(user).toEqual({
      id: ownerA.id,
      companyId: a,
      name: ownerA.name,
      email: ownerA.email,
      role: 'OWNER',
    });
    const claims = jwt.verify<Record<string, unknown>>(accessToken);
    expect(Object.keys(claims).sort()).toEqual([
      'companyId',
      'exp',
      'iat',
      'role',
      'sub',
    ]);
    expect(claims).toMatchObject({
      sub: ownerA.id,
      companyId: a,
      role: 'OWNER',
    });
    await api()
      .get('/users')
      .auth(accessToken, bearer)
      .expect(200)
      .expect((r) => {
        assertPublic(r.body);
        expect(r.body as unknown).toEqual([expect.objectContaining(ownerA)]);
      });
    await api()
      .get('/companies/me')
      .auth(accessToken, bearer)
      .expect(200)
      .expect((r) => expect((r.body as { id: string }).id).toBe(a));
  });

  it('returns identical 401 responses for wrong, unknown and deactivated credentials', async () => {
    const employee = await seedUser(b, 'EMPLOYEE');
    const disabled = await api()
      .delete('/users/' + employee.id)
      .auth(tokenB, bearer)
      .expect(200);
    assertPublic(disabled.body);
    expect((disabled.body as PublicUser).isActive).toBe(false);
    await api()
      .get('/users/' + employee.id)
      .auth(tokenB, bearer)
      .expect(200)
      .expect((r) => expect((r.body as PublicUser).isActive).toBe(false));
    for (const [email, secret] of [
      [ownerA.email, randomUUID()],
      [randomUUID() + '@example.com', password],
      [employee.email, password],
    ]) {
      await login(email, secret).expect(401).expect({
        statusCode: 401,
        message: 'E-mail ou senha inválidos.',
        error: 'Unauthorized',
      });
    }
  });

  it('creates, reads and updates a user including password rotation without exposing hashes', async () => {
    const email = randomUUID() + '@example.com';
    const created = await api()
      .post('/users')
      .auth(tokenA, bearer)
      .send({ email: email.toUpperCase(), name: ' New employee ', password })
      .expect(201);
    assertPublic(created.body);
    const user = created.body as PublicUser;
    expect(user).toMatchObject({
      companyId: a,
      name: 'New employee',
      email,
      role: 'EMPLOYEE',
      isActive: true,
    });
    await api()
      .get('/users/' + user.id)
      .auth(tokenA, bearer)
      .expect(200)
      .expect((r) => {
        assertPublic(r.body);
        expect(r.body as PublicUser).toEqual(user);
      });
    const rotated = randomUUID();
    const update = await api()
      .patch('/users/' + user.id)
      .auth(tokenA, bearer)
      .send({ name: 'Updated', password: rotated })
      .expect(200);
    assertPublic(update.body);
    expect((update.body as PublicUser).name).toBe('Updated');
    const result = await login(email, rotated).expect(201);
    expect((result.body as { user: PublicUser }).user.id).toBe(user.id);
    const users = await api().get('/users').auth(tokenA, bearer).expect(200);
    assertPublic(users.body);
    expect((users.body as PublicUser[]).map((u) => u.id).sort()).toEqual(
      [user.id, ownerA.id].sort(),
    );
  });

  it('rejects a null role before creating a user or hashing the password', async () => {
    const create = jest.spyOn(app.get(UsersService), 'create');
    try {
      const result = await api()
        .post('/users')
        .auth(tokenA, bearer)
        .send({
          name: 'Test',
          email: randomUUID() + '@example.com',
          password,
          role: null,
        })
        .expect(400);
      expect(create.mock.calls.length).toBe(0);
      expect(result.text.includes(password)).toBe(false);
    } finally {
      create.mockRestore();
    }
  });

  it.each(['name', 'email', 'role', 'isActive', 'password'])(
    'rejects null %s before user lookup or password hashing for any tenant',
    async (field) => {
      const update = jest.spyOn(app.get(UsersService), 'update');
      try {
        for (const id of [ownerA.id, ownerB.id, randomUUID()]) {
          const result = await api()
            .patch('/users/' + id)
            .auth(tokenA, bearer)
            .send({ password, [field]: null })
            .expect(400);
          expect(result.text.includes(password)).toBe(false);
        }
        expect(update.mock.calls.length).toBe(0);
      } finally {
        update.mockRestore();
      }
    },
  );

  it('returns 409 for globally duplicated emails without returning the other user', async () => {
    for (const response of [
      await api()
        .post('/users')
        .auth(tokenA, bearer)
        .send({ name: 'Duplicate', email: ownerB.email, password })
        .expect(409),
      await api()
        .patch('/users/' + ownerA.id)
        .auth(tokenA, bearer)
        .send({ email: ownerB.email })
        .expect(409),
    ]) {
      expect(response.body as unknown).toEqual({
        message: 'Já existe um usuário cadastrado com este e-mail.',
        error: 'Conflict',
        statusCode: 409,
      });
    }
  });

  it('hides foreign and missing users for reads, writes and deactivations', async () => {
    for (const id of [ownerB.id, randomUUID()]) {
      const path = '/users/' + id;
      await api().get(path).auth(tokenA, bearer).expect(404);
      await api()
        .patch(path)
        .auth(tokenA, bearer)
        .send({ name: 'Blocked' })
        .expect(404);
      await api().delete(path).auth(tokenA, bearer).expect(404);
    }
    await api()
      .get('/users/' + ownerB.id)
      .auth(tokenB, bearer)
      .expect(200)
      .expect((r) => expect(r.body as PublicUser).toMatchObject(ownerB));
  });

  it.each(['MANAGER', 'EMPLOYEE'] as const)(
    'keeps /users and company edits OWNER-only for %s',
    async (role) => {
      const member = await seedUser(a, role);
      const token = jwt.sign({ sub: member.id, companyId: a, role });
      await api().get('/users').auth(token, bearer).expect(403);
      await api().post('/users').auth(token, bearer).send({}).expect(403);
      await api()
        .get('/users/' + ownerA.id)
        .auth(token, bearer)
        .expect(403);
      await api()
        .patch('/users/' + ownerA.id)
        .auth(token, bearer)
        .send({ role: 'OWNER' })
        .expect(403);
      await api()
        .delete('/users/' + ownerA.id)
        .auth(token, bearer)
        .expect(403);
      await api()
        .patch('/companies/me')
        .auth(token, bearer)
        .send({ name: 'Blocked' })
        .expect(403);
      await api()
        .get('/companies/me')
        .auth(token, bearer)
        .expect(200)
        .expect((r) => expect((r.body as { id: string }).id).toBe(a));
    },
  );

  it('gets and edits only the JWT company and exposes no global administration endpoints', async () => {
    await api().get('/companies/me').expect(401);
    await api().get('/users').expect(401);
    const before = await api()
      .get('/companies/me')
      .auth(tokenB, bearer)
      .expect(200);
    await api()
      .patch('/companies/me')
      .auth(tokenA, bearer)
      .send({ name: 'Updated tenant' })
      .expect(200)
      .expect((r) =>
        expect(r.body as unknown).toMatchObject({
          id: a,
          name: 'Updated tenant',
        }),
      );
    await api()
      .get('/companies/me')
      .query({ companyId: b })
      .auth(tokenA, bearer)
      .expect(200)
      .expect((r) =>
        expect(r.body as unknown).toMatchObject({
          id: a,
          name: 'Updated tenant',
        }),
      );
    await api()
      .get('/companies/me')
      .auth(tokenB, bearer)
      .expect(200)
      .expect((r) => expect(r.body as unknown).toEqual(before.body as unknown));
    await api().get('/companies').auth(tokenA, bearer).expect(404);
    await api()
      .post('/companies')
      .auth(tokenA, bearer)
      .send({ name: 'Blocked' })
      .expect(404);
    await api()
      .get('/companies/' + b)
      .auth(tokenA, bearer)
      .expect(404);
    await api()
      .delete('/companies/' + a)
      .auth(tokenA, bearer)
      .expect(404);
  });

  it('rejects a null company name and allows clearing nullable fields', async () => {
    const path = '/companies/me';
    const details = {
      document: randomUUID().slice(0, 24),
      email: 'test@example.com',
      phone: '12345678',
    };
    const saved = await api()
      .patch(path)
      .auth(tokenA, bearer)
      .send(details)
      .expect(200);
    expect(saved.body as unknown).toMatchObject(details);
    await api()
      .patch(path)
      .auth(tokenA, bearer)
      .send({ name: null })
      .expect(400);
    const cleared = { document: null, email: null, phone: null };
    const result = await api()
      .patch(path)
      .auth(tokenA, bearer)
      .send(cleared)
      .expect(200);
    expect(result.body as unknown).toMatchObject({
      ...cleared,
      name: (saved.body as { name: string }).name,
    });
  });

  it('returns 409 on a duplicate document without changing either company', async () => {
    const path = '/companies/me';
    const document = randomUUID().slice(0, 24);
    const originalA = await api().get(path).auth(tokenA, bearer).expect(200);
    const originalB = await api()
      .patch(path)
      .auth(tokenB, bearer)
      .send({ document })
      .expect(200);
    await api()
      .patch(path)
      .auth(tokenA, bearer)
      .send({ document, name: 'Must roll back' })
      .expect(409)
      .expect({
        statusCode: 409,
        error: 'Conflict',
        message: 'Já existe uma empresa cadastrada com este documento.',
      });
    await api().get(path).auth(tokenA, bearer).expect(200, originalA.body);
    await api().get(path).auth(tokenB, bearer).expect(200, originalB.body);
  });

  it('rejects body company overrides and password hashes', async () => {
    await api()
      .post('/users')
      .auth(tokenA, bearer)
      .send({
        name: 'Invalid',
        email: randomUUID() + '@example.com',
        password,
        companyId: b,
      })
      .expect(400);
    for (const fields of [{ companyId: b }, { passwordHash: randomUUID() }]) {
      await api()
        .patch('/users/' + ownerA.id)
        .auth(tokenA, bearer)
        .send(fields)
        .expect(400);
    }
    for (const fields of [{ companyId: b }, { id: b }]) {
      await api()
        .patch('/companies/me')
        .auth(tokenA, bearer)
        .send(fields)
        .expect(400);
    }
  });
});
