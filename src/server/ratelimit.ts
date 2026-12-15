import { sql } from 'drizzle-orm';
import { db } from '@/db';
import { fail } from './errors';

// Fixed-window limiter stored in Postgres so it works across serverless instances.
export async function rateLimit(key: string, limit: number, windowSec: number) {
  if (process.env.DISABLE_RATE_LIMIT === '1') return;
  const res = await db.execute(sql`
    insert into rate_limits (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update set
      count = case when rate_limits.window_start < now() - make_interval(secs => ${windowSec}) then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start < now() - make_interval(secs => ${windowSec}) then now() else rate_limits.window_start end
    returning count`);
  const count = Number((res.rows[0] as { count: number }).count);
  if (count > limit) fail(429, 'rate_limited');
}
