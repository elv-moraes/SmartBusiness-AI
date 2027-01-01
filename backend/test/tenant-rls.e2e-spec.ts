import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  connectTestRuntime,
  createTenantFixtures,
  type TenantFixtures,
} from './support/tenant-fixtures';

describe('User and company RLS (local PostgreSQL)', () => {
  let sql: Client;
  let prisma: PrismaService;
  let tenants: TenantFixtures;
  const userA = randomUUID();
  const userB = randomUUID();
  const inactive = randomUUID();
  const email = (id: string) => id + '@example.com';

  beforeAll(async () => {
    sql = await connectTestRuntime();
    prisma = new PrismaService(new ConfigService());
    await prisma.$connect();
    expect(await prisma.$queryRaw`SELECT current_user`).toEqual([
      { current_user: 'smartbusiness_app' },
    ]);
    tenants = await createTenantFixtures();
    for (const [companyId, id] of [
      [tenants.a, userA],
      [tenants.b, userB],
      [tenants.b, inactive],
    ]) {
      await prisma.withCompanyContext(companyId, (tx) =>
        tx.user.create({
          data: {
            id,
            companyId,
            name: 'RLS fixture',
            email: email(id),
            passwordHash: randomUUID(),
            isActive: id !== inactive,
          },
          select: { id: true },
        }),
      );
    }
  });

  afterAll(async () => {
    try {
      await tenants?.cleanup();
    } finally {
      await Promise.all([prisma?.$disconnect(), sql?.end()]);
    }
  });

  async function rollback<T>(tenant: string, action: () => Promise<T>) {
    await sql.query('BEGIN');
    try {
      await sql.query("SELECT set_config('app.company_id', $1, true)", [
        tenant,
      ]);
      return await action();
    } finally {
      await sql.query('ROLLBACK');
    }
  }

  async function visibleRows(db: Client) {
    const users = await db.query<{ id: string }>(
      'SELECT id FROM public.users ORDER BY id',
    );
    const companies = await db.query<{ id: string }>(
      'SELECT id FROM public.companies',
    );
    return {
      users: users.rows.map((row) => row.id),
      companies: companies.rows.map((row) => row.id),
    };
  }

  it('denies runtime reads of migration history even with an active tenant', async () => {
    await rollback(tenants.a, async () => {
      await expect(
        sql.query('SELECT 1 FROM public._prisma_migrations LIMIT 1'),
      ).rejects.toMatchObject({ code: '42501' });
    });
  });

  it('confirms all current tenant tables use RLS and a separate owner', async () => {
    const tables = await sql.query(`
      SELECT relname, pg_get_userbyid(relowner) AS owner, relrowsecurity, relforcerowsecurity
      FROM pg_class WHERE relnamespace = 'public'::regnamespace
        AND relkind IN ('r','p') AND relname <> '_prisma_migrations' ORDER BY relname
    `);
    expect(tables.rows).toEqual(
      [
        'appointments',
        'categories',
        'companies',
        'customers',
        'products',
        'sale_cancellations',
        'sale_items',
        'sales',
        'services',
        'stock_movements',
        'supplier_products',
        'suppliers',
        'users',
      ].map((relname) => ({
        relname,
        owner: 'smartbusiness_migrate',
        relrowsecurity: true,
        relforcerowsecurity: false,
      })),
    );
    const privileges = await sql.query(`
      SELECT rolcreatedb, rolcreaterole, rolreplication,
        pg_has_role(current_user, 'smartbusiness_migrate', 'MEMBER') AS member,
        has_schema_privilege(current_user, 'public', 'CREATE') AS can_create,
        has_table_privilege(current_user, 'public._prisma_migrations',
          'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS migrations
      FROM pg_roles WHERE rolname = current_user
    `);
    expect(privileges.rows).toEqual([
      {
        rolcreatedb: false,
        rolcreaterole: false,
        rolreplication: false,
        member: false,
        can_create: false,
        migrations: false,
      },
    ]);
  });

  it('limits the six policies to the runtime and checks both sides of UPDATE', async () => {
    const policies = await sql.query<{
      tablename: string;
      policyname: string;
      cmd: string;
      roles: string;
      qual: string | null;
      with_check: string | null;
    }>(`SELECT tablename, policyname, cmd, roles::text, qual, with_check
       FROM pg_policies WHERE schemaname='public' AND tablename IN ('users','companies')
       ORDER BY policyname`);
    expect(policies.rows.map((p) => p.policyname)).toEqual([
      'companies_select',
      'companies_update',
      'users_delete',
      'users_insert',
      'users_select',
      'users_update',
    ]);
    for (const p of policies.rows) {
      expect(p.roles).toBe('{smartbusiness_app}');
      expect(p.policyname).toBe(p.tablename + '_' + p.cmd.toLowerCase());
      const column = p.tablename === 'users' ? 'company_id' : 'id';
      const predicate =
        '(' +
        column +
        " = (NULLIF(current_setting('app.company_id'::text, true), ''::text))::uuid)";
      expect(p.qual).toBe(p.cmd === 'INSERT' ? null : predicate);
      expect(p.with_check).toBe(
        ['UPDATE', 'INSERT'].includes(p.cmd) ? predicate : null,
      );
    }
  });

  it('denies unnecessary DML, reading hashes, and schema-level privileges', async () => {
    const grants = await sql.query(`
      SELECT
        has_table_privilege(current_user,'public.users','DELETE,TRUNCATE,REFERENCES,TRIGGER') AS user_extra,
        has_column_privilege(current_user,'public.users','password_hash','SELECT') AS read_hash,
        has_column_privilege(current_user,'public.users','company_id','UPDATE') AS change_company,
        has_table_privilege(current_user,'public.companies','INSERT,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS company_extra,
        has_column_privilege(current_user,'public.companies','id','UPDATE') AS change_id
    `);
    expect(grants.rows).toEqual([
      {
        user_extra: false,
        read_hash: false,
        change_company: false,
        company_extra: false,
        change_id: false,
      },
    ]);
    await expect(
      rollback(tenants.a, () =>
        sql.query('SELECT password_hash FROM public.users WHERE id=$1', [
          userA,
        ]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('keeps a single fixed-path definer signature with EXECUTE only for the owner and runtime', async () => {
    const fn = await sql.query(`
      SELECT pg_get_userbyid(p.proowner) AS owner, p.prosecdef, p.provolatile,
        p.proisstrict, p.proconfig, oidvectortypes(p.proargtypes) AS args,
        ARRAY(SELECT CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END
          FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS a
          WHERE a.privilege_type='EXECUTE' ORDER BY 1) AS executors,
        has_function_privilege(current_user,p.oid,'EXECUTE WITH GRANT OPTION') AS may_grant
      FROM pg_proc AS p
      WHERE p.pronamespace='public'::regnamespace AND p.proname='auth_lookup_user_by_email'
    `);
    expect(fn.rows).toEqual([
      {
        owner: 'smartbusiness_migrate',
        prosecdef: true,
        provolatile: 's',
        proisstrict: true,
        proconfig: ['search_path=pg_catalog, pg_temp'],
        args: 'text',
        executors: ['smartbusiness_app', 'smartbusiness_migrate'],
        may_grant: false,
      },
    ]);
  });

  it('returns one active exact match with only login fields, independent of tenant', async () => {
    const lookup = (value: string | null) =>
      sql.query<{ id: string }>(
        'SELECT * FROM public.auth_lookup_user_by_email($1::text)',
        [value],
      );
    const result = await lookup(email(userA));
    expect(result.fields.map((f) => f.name)).toEqual([
      'id',
      'company_id',
      'name',
      'email',
      'password_hash',
      'role',
    ]);
    expect(result.rows.map((row) => row.id)).toEqual([userA]);
    for (const value of [
      email(inactive),
      email(randomUUID()),
      '%@example.com',
      '',
      null,
    ]) {
      expect((await lookup(value)).rowCount).toBe(0);
    }
    await rollback(tenants.b, async () => {
      expect((await lookup(email(userA))).rows.map((row) => row.id)).toEqual([
        userA,
      ]);
      expect((await visibleRows(sql)).companies).toEqual([tenants.b]);
    });
  });

  it('returns no users or companies on fresh, empty and reused sessions', async () => {
    const fresh = await connectTestRuntime();
    const empty = { users: [], companies: [] };
    try {
      expect(await visibleRows(fresh)).toEqual(empty);
    } finally {
      await fresh.end();
    }
    expect(await rollback('', () => visibleRows(sql))).toEqual(empty);
    for (const company of [tenants.a, tenants.b, tenants.a]) {
      expect(await rollback(company, () => visibleRows(sql))).toEqual({
        users: company === tenants.a ? [userA] : [userB, inactive].sort(),
        companies: [company],
      });
      expect(await visibleRows(sql)).toEqual(empty);
    }
  });

  it('blocks user inserts without context and with a foreign company', async () => {
    for (const tenant of ['', tenants.a]) {
      await expect(
        rollback(tenant, () =>
          sql.query(
            `INSERT INTO public.users (id,company_id,name,email,password_hash,updated_at)
         VALUES ($1,$2,'Blocked',$3,$4,now())`,
            [randomUUID(), tenants.b, email(randomUUID()), randomUUID()],
          ),
        ),
      ).rejects.toMatchObject({ code: '42501' });
    }
  });

  it('updates zero foreign rows even without application company filters', async () => {
    await rollback(tenants.b, async () => {
      expect(
        (
          await sql.query(
            "UPDATE public.users SET name='Blocked' WHERE id=$1",
            [userA],
          )
        ).rowCount,
      ).toBe(0);
      expect(
        (
          await sql.query(
            "UPDATE public.companies SET name='Blocked' WHERE id=$1",
            [tenants.a],
          )
        ).rowCount,
      ).toBe(0);
    });
  });

  it('rejects tenant changes, hard deletion and company creation', async () => {
    const attempts: [string, string[]][] = [
      ['UPDATE public.users SET company_id=$1 WHERE id=$2', [tenants.b, userA]],
      [
        'UPDATE public.companies SET id=$1 WHERE id=$2',
        [randomUUID(), tenants.a],
      ],
      ['DELETE FROM public.users WHERE id=$1', [userA]],
      ['DELETE FROM public.users WHERE id=$1', [userB]],
      ['DELETE FROM public.companies WHERE id=$1', [tenants.b]],
      [
        "INSERT INTO public.companies(id,name,updated_at) VALUES($1,'Blocked',now())",
        [randomUUID()],
      ],
    ];
    for (const [query, values] of attempts) {
      await expect(
        rollback(tenants.a, () => sql.query(query, values)),
      ).rejects.toMatchObject({ code: '42501' });
    }
  });

  it('isolates overlapping Prisma transactions and clears context on commit and rollback', async () => {
    let active = 0;
    let max = 0;
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) => {
        const company = i % 2 ? tenants.a : tenants.b;
        return prisma.withCompanyContext(company, async (tx) => {
          max = Math.max(max, ++active);
          try {
            const visible = await tx.company.findMany({ select: { id: true } });
            await tx.$queryRaw`SELECT 1 FROM pg_sleep(0.02)`;
            const users = await tx.user.findMany({
              select: { companyId: true },
            });
            expect(visible).toEqual([{ id: company }]);
            expect(users).toEqual(
              Array(i % 2 ? 1 : 2).fill({ companyId: company }),
            );
          } finally {
            active--;
          }
        });
      }),
    );
    for (const result of results)
      if (result.status === 'rejected') throw result.reason;
    expect(max).toBeGreaterThan(1);
    const failed = new Error('intentional rollback');
    await expect(
      prisma.withCompanyContext(tenants.b, () => Promise.reject(failed)),
    ).rejects.toBe(failed);
    expect(await prisma.user.findMany({ select: { id: true } })).toEqual([]);
    expect(await prisma.company.findMany()).toEqual([]);
  });
});
