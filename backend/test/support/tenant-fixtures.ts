import { randomUUID } from 'node:crypto';
import { Client } from 'pg';

function localConnections() {
  const runtime = process.env.DATABASE_URL;
  const migration = process.env.MIGRATION_DATABASE_URL;
  if (!runtime || !migration) {
    throw new Error(
      'Local runtime and migration connections required for fixtures',
    );
  }
  const urls = [new URL(runtime), new URL(migration)];
  if (
    urls.some(
      (url) =>
        !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
        [
          'host',
          'hostaddr',
          'port',
          'database',
          'dbname',
          'user',
          'options',
        ].some((key) => url.searchParams.has(key)),
    ) ||
    urls[0].host !== urls[1].host ||
    !urls[0].pathname.slice(1) ||
    urls[0].pathname !== urls[1].pathname
  ) {
    throw new Error('Fixtures must use the same explicit local database');
  }
  return { runtime, migration };
}

export function assertLocalTestDatabase() {
  localConnections();
}

export async function connectTestRuntime() {
  const sql = new Client({ connectionString: localConnections().runtime });
  await sql.connect();
  try {
    const identity = await sql.query(
      'SELECT current_user, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user',
    );
    expect(identity.rows).toEqual([
      {
        current_user: 'smartbusiness_app',
        rolsuper: false,
        rolbypassrls: false,
      },
    ]);
    return sql;
  } catch (error) {
    await sql.end();
    throw error;
  }
}

// No owner connection is exposed to the HTTP server or to test assertions.
async function withFixtureOwner(
  migration: string,
  action: (db: Client) => Promise<void>,
) {
  const db = new Client({ connectionString: migration });
  await db.connect();
  try {
    expect((await db.query('SELECT current_user')).rows).toEqual([
      { current_user: 'smartbusiness_migrate' },
    ]);
    await db.query('BEGIN');
    try {
      await action(db);
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    }
  } finally {
    await db.end();
  }
}

// Only the UUIDs actually created here can be targeted by the cleanup closure.
export async function createTenantFixtures() {
  const { migration } = localConnections();
  const ids = [randomUUID(), randomUUID()];
  await withFixtureOwner(migration, async (db) => {
    await db.query(
      'INSERT INTO public.companies (id, name, updated_at) VALUES ($1, $3, now()), ($2, $3, now())',
      [...ids, 'Temporary E2E tenant'],
    );
  });
  return {
    a: ids[0],
    b: ids[1],
    cleanup: () =>
      withFixtureOwner(migration, async (db) => {
        await db.query(
          'DELETE FROM public.stock_movements WHERE company_id IN ($1,$2)',
          ids,
        );
        await db.query(
          'DELETE FROM public.sale_cancellations WHERE company_id IN ($1,$2)',
          ids,
        );
        await db.query(
          'DELETE FROM public.sale_items WHERE company_id IN ($1,$2)',
          ids,
        );
        await db.query(
          'DELETE FROM public.sales WHERE company_id IN ($1,$2)',
          ids,
        );
        await db.query(
          'DELETE FROM public.appointments WHERE company_id IN ($1,$2)',
          ids,
        );
        await db.query(
          'DELETE FROM public.services WHERE company_id IN ($1,$2)',
          ids,
        );
        await db.query(
          'DELETE FROM public.customers WHERE company_id IN ($1,$2)',
          ids,
        );
        await db.query(
          'DELETE FROM public.supplier_products WHERE company_id IN ($1,$2)',
          ids,
        );
        await db.query(
          'DELETE FROM public.suppliers WHERE company_id IN ($1,$2)',
          ids,
        );
        await db.query(
          'DELETE FROM public.products WHERE company_id IN ($1,$2)',
          ids,
        );
        await db.query(
          'DELETE FROM public.categories WHERE company_id IN ($1,$2)',
          ids,
        );
        await db.query(
          'DELETE FROM public.users WHERE company_id IN ($1,$2)',
          ids,
        );
        const removed = await db.query(
          'DELETE FROM public.companies WHERE id IN ($1,$2)',
          ids,
        );
        expect(removed.rowCount).toBe(2);
        expect(
          (
            await db.query(
              'SELECT id FROM public.companies WHERE id IN ($1,$2)',
              ids,
            )
          ).rows,
        ).toEqual([]);
        expect(
          (
            await db.query(
              'SELECT id FROM public.stock_movements WHERE company_id IN ($1,$2)',
              ids,
            )
          ).rows,
        ).toEqual([]);
      }),
  };
}

export type TenantFixtures = Awaited<ReturnType<typeof createTenantFixtures>>;
