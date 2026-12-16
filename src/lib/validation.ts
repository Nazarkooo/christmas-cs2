import { z } from 'zod';

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);
// E-mail is optional: it is only used for login and for sending links when e-mail delivery is configured.
export const optionalEmail = z.union([z.string().trim().toLowerCase().email().max(120), z.literal('')]).optional().default('');
export const NO_EMAIL_DOMAIN = 'no-email.invalid';
export const isPlaceholderEmail = (e: string | null | undefined) => !e || e.endsWith(`@${NO_EMAIL_DOMAIN}`);
export const nicknameSchema = z.string().trim().min(2).max(24).regex(/^[\p{L}\p{N} ._\-]+$/u, 'nickname_chars');
export const steamUrlSchema = z.string().trim().min(5).max(200);
export const imageUrlSchema = z.string().trim().max(400_000).refine(
  (v) => v === '' || /^https:\/\/\S+$/i.test(v) || /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(v),
  'image_invalid',
).optional().nullable();

export const soloRegistrationSchema = z.object({
  fullName: trimmed(3, 80),
  email: optionalEmail,
  nickname: nicknameSchema,
  steamUrl: steamUrlSchema,
  avatarUrl: imageUrlSchema,
  joinFreeAgents: z.boolean().default(true),
});
export type SoloRegistration = z.infer<typeof soloRegistrationSchema>;

export const teamPlayerSchema = z.object({
  fullName: trimmed(3, 80),
  email: optionalEmail,
  nickname: nicknameSchema,
  steamUrl: steamUrlSchema,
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
