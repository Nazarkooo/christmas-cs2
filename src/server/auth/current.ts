import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';
import type { Permission } from '@/lib/permissions';
import { fail } from '../errors';
import { SESSION_COOKIE, userFromSessionToken, type UserContext } from './core';

export const getCurrentUser = cache(async (): Promise<UserContext | null> => {
  const jar = await cookies();
  return userFromSessionToken(jar.get(SESSION_COOKIE)?.value);
});

export async function requireUser() {
  const u = await getCurrentUser();
  if (!u) fail(401, 'login_required');
  return u!;
}

export async function requirePermission(p: Permission) {
  const u = await requireUser();
  if (!u.permissions.has(p)) fail(403, 'forbidden');
  return u;
}
