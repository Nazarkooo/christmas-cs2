// Public read of the prize pool (monobank jar or paid-fee count). The jar itself is cached server-side for 90 s.
import { NextResponse } from 'next/server';
import { getPrizePool } from '@/server/prizepool';

export const dynamic = 'force-dynamic';

export async function GET() {
  const pool = await getPrizePool();
  return NextResponse.json(pool, { headers: { 'Cache-Control': 'no-store' } });
}
