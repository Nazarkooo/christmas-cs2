import { NextResponse } from 'next/server';
import { spectatorRegistrationSchema } from '@/lib/validation';
import { createSession, SESSION_COOKIE, SESSION_DAYS } from '@/server/auth/core';
import { registerSpectator } from '@/server/donations';
import { handle, readJson } from '@/server/http';
import { rateLimit } from '@/server/ratelimit';

// Spectators get a working account straight away and are logged in; coins arrive with the confirmed donation.
export const POST = handle(async (req, _c, m) => {
  await rateLimit(`register:${m.ip}`, 10, 600);
  const out = await registerSpectator(spectatorRegistrationSchema.parse(await readJson(req)));
  const token = await createSession(out.userId, { ip: m.ip, ua: m.ua });
  const res = NextResponse.json({ ok: true, data: out });
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: SESSION_DAYS * 86400 });
  return res;
});
