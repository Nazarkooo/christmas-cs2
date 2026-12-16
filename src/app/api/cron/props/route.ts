// Daily Vercel Cron: refunds knife / Zeus / molotov bets that still have no data 24 h after the match.
import { NextResponse } from 'next/server';
import { voidStaleProps } from '@/server/props';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const ok = secret ? req.headers.get('authorization') === `Bearer ${secret}` : (req.headers.get('user-agent') || '').startsWith('vercel-cron');
  if (!ok) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const refunded = await voidStaleProps({ id: null, name: 'cron' });
  return NextResponse.json({ refunded });
}
