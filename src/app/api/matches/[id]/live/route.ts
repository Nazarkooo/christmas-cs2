// Live score of a match in play (fed by the FastCup relay or the organisers).
import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { liveView } from '@/server/live-core';
import { getSettings } from '@/server/settings';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [m] = await db.select().from(schema.matches).where(eq(schema.matches.id, id));
  if (!m) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const maps = await db.select().from(schema.matchMaps).where(eq(schema.matchMaps.matchId, id));
  const v = liveView({ ...m, maps }, await getSettings());
  // `stamp` changes whenever anything a viewer sees (score, status, open/closed) changes.
  const stamp = [m.status, m.mapsA, m.mapsB, v.mapIndex, v.a, v.b, v.reason, v.mapOpen, v.matchOpen].join('|');
  return NextResponse.json({ status: m.status, live: v, fetchedAt: m.live?.fetchedAt ?? null, stamp }, { headers: { 'Cache-Control': 'no-store' } });
}
