// Receives live scores from the FastCup relay (a script running in an organiser's FastCup tab).
// Authenticated by a per-match token; CORS is open only to fastcup.net.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { AppError } from '@/server/errors';
import { acceptRelay } from '@/server/live';

export const dynamic = 'force-dynamic';

const ALLOWED = /^https:\/\/([a-z0-9-]+\.)?fastcup\.net$/i;
const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ALLOWED.test(origin) ? origin : 'https://fastcup.net',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Max-Age': '600',
  Vary: 'Origin',
});

const player = z.object({ nick: z.string().max(64), profileId: z.string().max(40).nullable() });
const body = z.object({
  m: z.string().min(1).max(64), t: z.string().min(16).max(64),
  url: z.string().max(300),
  tiles: z.array(z.object({ name: z.string().max(40).nullable(), left: z.number().int().min(0).max(60).nullable(), right: z.number().int().min(0).max(60).nullable(), live: z.boolean() })).max(7),
  big: z.object({ left: z.number().int().min(0).max(60), right: z.number().int().min(0).max(60) }).nullable(),
  status: z.string().max(200),
  left: z.array(player).max(12), right: z.array(player).max(12),
});

export function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: cors(req.headers.get('origin')) });
}

export async function POST(req: Request) {
  const headers = cors(req.headers.get('origin'));
  try {
    const { m, t, ...p } = body.parse(await req.json());
    const out = await acceptRelay(m, t, p);
    return NextResponse.json(out, { headers });
  } catch (e) {
    const status = e instanceof AppError ? e.status : e instanceof z.ZodError ? 400 : 500;
    return NextResponse.json({ ok: false, error: e instanceof AppError ? e.code : 'bad_request' }, { status, headers });
  }
}
