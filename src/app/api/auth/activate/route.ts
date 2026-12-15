import { z } from 'zod';
import { consumeAuthToken } from '@/server/auth/core';
import { handle, readJson } from '@/server/http';
import { rateLimit } from '@/server/ratelimit';

export const POST = handle(async (req, _c, m) => {
  await rateLimit(`activate:${m.ip}`, 20, 300);
  const { token, password } = z.object({ token: z.string().min(10).max(200), password: z.string().min(1).max(128) }).parse(await readJson(req));
  const user = await consumeAuthToken(token, password);
  return { username: user.username };
});
