import { z } from 'zod';
import { handle, readJson } from '@/server/http';
import { requestPasswordReset } from '@/server/people';
import { rateLimit } from '@/server/ratelimit';

export const POST = handle(async (req, _c, m) => {
  await rateLimit(`forgot:${m.ip}`, 5, 600);
  const { email } = z.object({ email: z.string().email() }).parse(await readJson(req));
  await requestPasswordReset(email);
  return null; // Same answer whether or not the account exists.
});
