import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createSession, login, SESSION_COOKIE, SESSION_DAYS } from '@/server/auth/core';
import { handle, readJson } from '@/server/http';
import { rateLimit } from '@/server/ratelimit';

export const POST = handle(async (req, _c, m) => {
  const body = z.object({ identifier: z.string().trim().min(1).max(120), password: z.string().min(1).max(128) }).parse(await readJson(req));
  await rateLimit(`login:${m.ip}`, 10, 300);
  await rateLimit(`login-id:${body.identifier.toLowerCase()}`, 8, 300);
  const user = await login(body.identifier, body.password);
  const token = await createSession(user.id, { ip: m.ip, ua: m.ua });
  const res = NextResponse.json({ ok: true, data: { mustChangePassword: user.mustChangePassword } });
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: SESSION_DAYS * 86400 });
  return res;
});
