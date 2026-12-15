import { adminActions } from '@/server/actions/registry';
import { fail } from '@/server/errors';
import { actorOf, getCurrentUser, handle, readJson } from '@/server/http';
import { rateLimit } from '@/server/ratelimit';

export const dynamic = 'force-dynamic';

export const POST = handle<{ params: Promise<{ action: string }> }>(async (req, { params }, m) => {
  const { action } = await params;
  const def = (adminActions as Record<string, (typeof adminActions)[keyof typeof adminActions]>)[action];
  if (!def) fail(404, 'not_found');
  const user = await getCurrentUser();
  if (!user) fail(401, 'login_required');
  if (!user!.permissions.has('admin.access') || (def.permission && !user!.permissions.has(def.permission))) fail(403, 'forbidden');
  await rateLimit(`admin:${user!.id}`, 240, 60);
  const input = def.schema.parse(await readJson(req));
  return (def.run as (i: unknown, c: unknown) => Promise<unknown>)(input, { user, actor: actorOf(user!, m) });
});
