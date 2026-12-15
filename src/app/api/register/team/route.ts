import { teamRegistrationSchema } from '@/lib/validation';
import { handle, readJson } from '@/server/http';
import { rateLimit } from '@/server/ratelimit';
import { registerTeam } from '@/server/registration';

export const POST = handle(async (req, _c, m) => {
  await rateLimit(`register:${m.ip}`, 10, 600);
  return registerTeam(teamRegistrationSchema.parse(await readJson(req)));
});
