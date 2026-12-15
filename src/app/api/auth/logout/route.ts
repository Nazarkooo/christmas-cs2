import { NextResponse } from 'next/server';
import { destroySession, SESSION_COOKIE } from '@/server/auth/core';
import { handle } from '@/server/http';

export const POST = handle(async (req) => {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (token) await destroySession(token);
  const res = NextResponse.json({ ok: true, data: null });
  res.cookies.delete(SESSION_COOKIE);
  return res;
});
