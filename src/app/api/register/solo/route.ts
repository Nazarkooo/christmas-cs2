import { soloRegistrationSchema } from '@/lib/validation';
import { handle, readJson } from '@/server/http';
import { rateLimit } from '@/server/ratelimit';
import { registerSolo } from '@/server/registration';

export const POST = handle(async (req, _c, m) => {
  await rateLimit(`register:${m.ip}`, 10, 600);
  return registerSolo(soloRegistrationSchema.parse(await readJson(req)));
});
