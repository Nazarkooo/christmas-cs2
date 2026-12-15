import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export type DB = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];
export type Executor = DB | Tx;

const g = globalThis as unknown as { __appexPool?: Pool; __appexDb?: DB };

export function getPool(): Pool {
  if (!g.__appexPool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not configured');
    g.__appexPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.DB_POOL_MAX || 5),
      ssl: /sslmode=require/.test(process.env.DATABASE_URL) ? { rejectUnauthorized: false } : undefined,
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
