import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';
import { databaseUrl } from './url';

export type DB = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];
export type Executor = DB | Tx;

const g = globalThis as unknown as { __appexPool?: Pool; __appexDb?: DB };

export function getPool(): Pool {
  if (!g.__appexPool) {
    const url = databaseUrl();
    if (!url) throw new Error('DATABASE_URL is not configured');
    g.__appexPool = new Pool({
      connectionString: url,
      max: Number(process.env.DB_POOL_MAX || 5),
      ssl: /sslmode=require/.test(url) ? { rejectUnauthorized: false } : undefined,
    });
  }
  return g.__appexPool;
}

export const db: DB = new Proxy({} as DB, {
  get(_t, prop) {
    if (!g.__appexDb) g.__appexDb = drizzle(getPool(), { schema });
    return Reflect.get(g.__appexDb as object, prop);
  },
});

export { schema };
