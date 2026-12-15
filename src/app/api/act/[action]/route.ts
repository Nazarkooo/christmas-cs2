import { SESSION_COOKIE } from '@/server/auth/core';
import { playerActions } from '@/server/actions/registry';
import { fail } from '@/server/errors';
import { actorOf, getCurrentUser, handle, readJson } from '@/server/http';
import { rateLimit } from '@/server/ratelimit';

export const dynamic = 'force-dynamic';

export const POST = handle<{ params: Promise<{ action: string }> }>(async (req, { params }, m) => {
  const { action } = await params;
  const def = (playerActions as Record<string, (typeof playerActions)[keyof typeof playerActions]>)[action];
  if (!def) fail(404, 'not_found');
  const user = await getCurrentUser();
  if (!user) fail(401, 'login_required');
  await rateLimit(`act:${user!.id}`, 60, 60);
  const input = def.schema.parse(await readJson(req));
  return (def.run as (i: unknown, c: unknown) => Promise<unknown>)(input, { user, actor: actorOf(user!, m), sessionToken: req.cookies.get(SESSION_COOKIE)?.value });
});
