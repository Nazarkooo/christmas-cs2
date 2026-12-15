import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { databaseUrl } from '../src/db/url';

const url = databaseUrl();
if (!url) { console.error('DATABASE_URL is required'); process.exit(1); }
const pool = new Pool({ connectionString: url, ssl: /sslmode=require/.test(url) ? { rejectUnauthorized: false } : undefined });
await migrate(drizzle(pool), { migrationsFolder: './drizzle' });
console.log('Migrations applied');
await pool.end();
