import { Pool, type PoolClient, type QueryResultRow } from 'pg';

const globalForPg = globalThis as unknown as { itopsPool?: Pool };

function getPool(): Pool {
  if (!globalForPg.itopsPool) {
    globalForPg.itopsPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
  }
  return globalForPg.itopsPool;
}

export type Db = Pick<PoolClient, 'query'>;

export async function query<T extends QueryResultRow>(text: string, params: unknown[] = [], db?: Db): Promise<T[]> {
  const res = await (db ?? getPool()).query<T>(text, params);
  return res.rows;
}

export async function queryOne<T extends QueryResultRow>(text: string, params: unknown[] = [], db?: Db): Promise<T | null> {
  const rows = await query<T>(text, params, db);
  return rows[0] ?? null;
}

/** 여러 쿼리를 하나의 트랜잭션으로 묶습니다. 중간에 오류가 나면 모두 취소합니다. */
export async function tx<T>(fn: (db: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
