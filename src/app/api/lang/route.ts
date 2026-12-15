import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handle, readJson } from '@/server/http';

export const POST = handle(async (req) => {
  const { lang } = z.object({ lang: z.enum(['en', 'uk']) }).parse(await readJson(req));
  const res = NextResponse.json({ ok: true, data: null });
  res.cookies.set('lang', lang, { path: '/', maxAge: 365 * 86400, sameSite: 'lax' });
  return res;
});
