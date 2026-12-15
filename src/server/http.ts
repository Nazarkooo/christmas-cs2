import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { errorMessage, type Lang } from '@/i18n/dict';
import { getCurrentUser } from './auth/current';
import type { UserContext } from './auth/core';
import type { Actor } from './audit';
import { AppError } from './errors';

export type ReqMeta = { ip: string | null; ua: string | null; lang: Lang };

export function meta(req: NextRequest): ReqMeta {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || null;
  return { ip, ua: req.headers.get('user-agent'), lang: req.cookies.get('lang')?.value === 'en' ? 'en' : 'uk' };
}

export const actorOf = (u: UserContext, m: ReqMeta): Actor => ({ id: u.id, name: u.username, ip: m.ip });

// Same-origin check for state-changing requests (cookies are SameSite=Lax as a second layer).
function sameOrigin(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  try { return new URL(origin).host === host; } catch { return false; }
}

export function errorResponse(e: unknown, lang: Lang) {
  if (e instanceof AppError) {
    return NextResponse.json({ ok: false, error: { code: e.code, params: e.params, message: errorMessage(lang, e.code, e.params) } }, { status: e.status });
  }
  if (e instanceof ZodError) {
    const issues = e.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return NextResponse.json({ ok: false, error: { code: 'validation', message: errorMessage(lang, 'validation'), issues } }, { status: 400 });
  }
  console.error(e);
  return NextResponse.json({ ok: false, error: { code: 'generic', message: errorMessage(lang, 'generic') } }, { status: 500 });
}

export function handle<C = unknown>(fn: (req: NextRequest, ctx: C, m: ReqMeta) => Promise<unknown>) {
  return async (req: NextRequest, ctx: C) => {
    const m = meta(req);
    try {
      if (req.method !== 'GET' && !sameOrigin(req)) throw new AppError(403, 'forbidden');
      const data = await fn(req, ctx, m);
      if (data instanceof NextResponse) return data;
      return NextResponse.json({ ok: true, data: data ?? null });
    } catch (e) {
      return errorResponse(e, m.lang);
    }
  };
}

export async function readJson(req: NextRequest) {
  try { return await req.json(); } catch { return {}; }
}

export { getCurrentUser };
