import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import {
  connectTestRuntime,
  createTenantFixtures,
  type TenantFixtures,
} from './support/tenant-fixtures';

describe('Supplier permissions and tenant boundaries on PostgreSQL', () => {
  let db: Client;
  let tenants: TenantFixtures;
  const supplier = randomUUID();
  const product = randomUUID();
  const insert =
    'INSERT INTO public.suppliers (id,company_id,name,updated_at) VALUES ($1,$2,$3,now())';
  const link =
    'INSERT INTO public.supplier_products (company_id,supplier_id,product_id) VALUES ($1,$2,$3)';

  async function context(companyId: string) {
    await db.query("SELECT set_config('app.company_id',$1,true)", [companyId]);
  }

  beforeAll(async () => {
    db = await connectTestRuntime();
    tenants = await createTenantFixtures();
  });
  beforeEach(async () => {
    const category = randomUUID();
    await db.query('BEGIN');
    await context(tenants.a);
    await db.query(insert, [supplier, tenants.a, 'Fornecedor']);
    await db.query(
      'INSERT INTO public.categories (id,company_id,name,updated_at) VALUES ($1,$2,$3,now())',
      [category, tenants.a, 'Peças'],
    );
    await db.query(
      'INSERT INTO public.products (id,company_id,category_id,name,sale_price,updated_at) VALUES ($1,$2,$3,$4,5,now())',
      [product, tenants.a, category, 'Arruela'],
    );
    await db.query(link, [tenants.a, supplier, product]);
  });
  afterEach(async () => {
    await db.query('ROLLBACK');
  });
  afterAll(async () => {
    try {
      await tenants?.cleanup();
    } finally {
      await db?.end();
    }
  });

  it('restricts the six policies and table and column privileges to the intended operations', async () => {
    const policies = await db.query(`
      SELECT tablename, cmd, roles::text AS roles, qual IS NOT NULL AS using_clause,
             with_check IS NOT NULL AS checking
      FROM pg_policies WHERE schemaname='public' AND tablename IN ('suppliers','supplier_products')
      ORDER BY tablename, cmd`);
    expect(policies.rows).toEqual(
      [
        ['supplier_products', 'DELETE'],
        ['supplier_products', 'INSERT'],
        ['supplier_products', 'SELECT'],
        ['suppliers', 'INSERT'],
        ['suppliers', 'SELECT'],
        ['suppliers', 'UPDATE'],
      ].map(([tablename, cmd]) => ({
        tablename,
        cmd,
        roles: '{smartbusiness_app}',
        using_clause: cmd !== 'INSERT',
        checking: cmd === 'INSERT' || cmd === 'UPDATE',
      })),
    );
    const columns =
      await db.query(`SELECT column_name FROM information_schema.columns
      WHERE table_schema='public' AND table_name='suppliers'
      AND has_column_privilege(current_user,'public.suppliers',column_name,'UPDATE') ORDER BY column_name`);
    expect(
      columns.rows.map((row: { column_name: string }) => row.column_name),
    ).toEqual([
      'contact_name',
      'email',
      'is_active',
      'name',
      'notes',
      'phone',
      'updated_at',
      'version',
    ]);
    const forbidden = await db.query(`SELECT
      has_table_privilege(current_user,'public.suppliers','DELETE,TRUNCATE,REFERENCES,TRIGGER') AS suppliers,
      has_table_privilege(current_user,'public.supplier_products','UPDATE,TRUNCATE,REFERENCES,TRIGGER') AS links`);
    expect(forbidden.rows).toEqual([{ suppliers: false, links: false }]);
  });

  it('limits reads and writes even without a company filter in the query', async () => {
    const data = () =>
      db.query(
        'SELECT s.id,sp.product_id FROM public.suppliers s JOIN public.supplier_products sp ON sp.supplier_id=s.id',
      );
    expect((await data()).rows).toEqual([
      { id: supplier, product_id: product },
    ]);
    for (const company of ['', tenants.b]) {
      await context(company);
      expect((await db.query('SELECT id FROM public.suppliers')).rows).toEqual(
        [],
      );
      expect(
        (await db.query('SELECT product_id FROM public.supplier_products'))
          .rows,
      ).toEqual([]);
      expect(
        (
          await db.query('UPDATE public.suppliers SET version=2 WHERE id=$1', [
            supplier,
          ])
        ).rowCount,
      ).toBe(0);
      expect(
        (
          await db.query(
            'DELETE FROM public.supplier_products WHERE supplier_id=$1',
            [supplier],
          )
        ).rowCount,
      ).toBe(0);
    }
    await context(tenants.a);
    expect((await data()).rows).toHaveLength(1);
    expect(
      (
        await db.query(
          'DELETE FROM public.supplier_products WHERE supplier_id=$1',
          [supplier],
        )
      ).rowCount,
    ).toBe(1);
  });

  it.each(['missing', 'foreign'])(
    'rejects supplier inserts with %s context',
    async (mode) => {
      await context(mode === 'missing' ? '' : tenants.b);
      await expect(
        db.query(insert, [randomUUID(), tenants.a, 'Outro']),
      ).rejects.toMatchObject({ code: '42501' });
    },
  );
  it('rejects a link for another tenant at the RLS boundary', async () => {
    await context(tenants.b);
    await expect(
      db.query(link, [tenants.a, supplier, randomUUID()]),
    ).rejects.toMatchObject({ code: '42501' });
  });
  it('enforces the tenant of the product independently of RLS', async () => {
    await context(tenants.b);
    const local = randomUUID();
    await db.query(insert, [local, tenants.b, 'Outro']);
    await expect(
      db.query(link, [tenants.b, local, product]),
    ).rejects.toMatchObject({
      code: '23503',
      constraint: 'supplier_products_company_id_product_id_fkey',
    });
  });
  it('enforces the tenant of the supplier independently of RLS', async () => {
    await context(tenants.b);
    const other = randomUUID();
    await db.query(insert, [other, tenants.b, 'Outro']);
    await context(tenants.a);
    await expect(
      db.query(link, [tenants.a, other, product]),
    ).rejects.toMatchObject({
      code: '23503',
      constraint: 'supplier_products_company_id_supplier_id_fkey',
    });
  });
  it('prevents duplicate links', async () => {
    await expect(
      db.query(link, [tenants.a, supplier, product]),
    ).rejects.toMatchObject({ code: '23505' });
  });
  it.each([
    'DELETE FROM public.suppliers WHERE id=$1',
    'UPDATE public.suppliers SET company_id=company_id WHERE id=$1',
    'UPDATE public.supplier_products SET product_id=product_id WHERE supplier_id=$1',
  ])('forbids %s', async (statement) => {
    await expect(db.query(statement, [supplier])).rejects.toMatchObject({
      code: '42501',
    });
  });
  it.each([
    'version=0',
    "name=' '",
    "phone='123'",
    "email=' '",
    "notes=' '",
    "contact_name=''",
  ])('enforces supplier constraints for %s', async (assignment) => {
    await expect(
      db.query('UPDATE public.suppliers SET ' + assignment + ' WHERE id=$1', [
        supplier,
      ]),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
