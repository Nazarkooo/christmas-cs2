import { z } from 'zod';

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);
// E-mail is optional: it is only used for login and for sending links when e-mail delivery is configured.
export const optionalEmail = z.union([z.string().trim().toLowerCase().email().max(120), z.literal('')]).optional().default('');
export const NO_EMAIL_DOMAIN = 'no-email.invalid';
export const isPlaceholderEmail = (e: string | null | undefined) => !e || e.endsWith(`@${NO_EMAIL_DOMAIN}`);
export const nicknameSchema = z.string().trim().min(2).max(24).regex(/^[\p{L}\p{N} ._\-]+$/u, 'nickname_chars');
export const steamUrlSchema = z.string().trim().min(5).max(200);
// Discord usernames: 2–32 chars, letters/digits/._ (new style); legacy name#1234 also accepted.
export const discordSchema = z.string().trim().min(2).max(37).regex(/^@?[A-Za-z0-9._]{2,32}(#\d{4})?$/, 'discord_invalid').transform((v) => v.replace(/^@/, ''));
// Telegram usernames: 5–32 chars, letters/digits/underscore, starting with a letter; '@' and t.me/ links accepted.
export const telegramSchema = z.string().trim().max(60).transform((v) => v.replace(/^(https?:\/\/)?(t\.me|telegram\.me)\//i, '').replace(/^@/, '')).pipe(z.string().regex(/^[A-Za-z][A-Za-z0-9_]{4,31}$/, 'telegram_invalid'));
export const imageUrlSchema = z.string().trim().max(400_000).refine(
  (v) => v === '' || /^https:\/\/\S+$/i.test(v) || /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(v),
  'image_invalid',
).optional().nullable();

export const soloRegistrationSchema = z.object({
  fullName: trimmed(3, 80),
  email: optionalEmail,
  nickname: nicknameSchema,
  steamUrl: steamUrlSchema,
  discord: discordSchema,
  telegram: telegramSchema,
  avatarUrl: imageUrlSchema,
  joinFreeAgents: z.boolean().default(true),
});
export type SoloRegistration = z.infer<typeof soloRegistrationSchema>;

export const teamPlayerSchema = z.object({
  fullName: trimmed(3, 80),
  email: optionalEmail,
  nickname: nicknameSchema,
  steamUrl: steamUrlSchema,
  discord: discordSchema,
  telegram: telegramSchema,
});

export const teamRegistrationSchema = z.object({
  teamName: trimmed(2, 32),
  tag: z.string().trim().min(2).max(5).regex(/^[A-Za-z0-9]+$/),
  logoUrl: imageUrlSchema,
  captainIndex: z.number().int().min(0).max(9),
  players: z.array(teamPlayerSchema).min(1).max(10),
});
export type TeamRegistration = z.infer<typeof teamRegistrationSchema>;

export const passwordSchema = z.string().min(10).max(128);

export const spectatorRegistrationSchema = z.object({
  fullName: z.string().trim().min(3).max(80),
  nickname: nicknameSchema,
  telegram: telegramSchema,
  password: passwordSchema,
});
