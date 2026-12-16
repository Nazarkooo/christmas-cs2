import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema, type Executor } from '@/db';

export const siteSettingsSchema = z.object({
  siteName: z.string().min(2).max(80).default('Appexoft Christmas CS2 League'),
  companyName: z.string().min(1).max(60).default('Appexoft'),
  logoUrl: z.string().max(400_000).default('/brand/appexoft-logo.svg'),
  registrationOpen: z.boolean().default(true),
  minSteamHours: z.number().int().min(0).max(20000).default(600),
  teamSize: z.number().int().min(1).max(10).default(5),
  startingBalance: z.number().int().min(0).max(1_000_000).default(1000),
  minStake: z.number().int().min(1).default(10),
  maxStake: z.number().int().min(1).default(1000),
  oddsMargin: z.number().min(0).max(0.3).default(0.06),
  predictionsPaused: z.boolean().default(false),
  // In-play betting: odds follow the live score; markets close when a side needs <= closeAt rounds (unless tied).
  liveBetting: z.object({
    enabled: z.boolean().default(true),
    pollSeconds: z.number().int().min(3).max(120).default(8),   // how often viewers' pages check the score
    staleSeconds: z.number().int().min(20).max(600).default(45), // no relay update for this long → live bets pause
    closeAt: z.number().int().min(1).max(6).default(2),
  }).default({}),
  oddsWeights: z.object({
    winRate: z.number().min(0).max(5).default(1),
    form: z.number().min(0).max(5).default(0.8),
    headToHead: z.number().min(0).max(5).default(0.5),
    rating: z.number().min(0).max(5).default(1.2),
    kd: z.number().min(0).max(5).default(0.6),
    adr: z.number().min(0).max(5).default(0.6),
    map: z.number().min(0).max(5).default(0.7),
    rosterChange: z.number().min(0).max(5).default(0.3),
    hours: z.number().min(0).max(5).default(1),
  }).default({}),
  awards: z.object({
    minMapsShare: z.number().min(0).max(1).default(0.5),
    headshotMinKills: z.number().int().min(0).default(40),
    awpMinKills: z.number().int().min(0).default(10),
    clutchMinAttemptsNote: z.string().default(''),
  }).default({}),
  musicEnabled: z.boolean().default(true),
  musicUrl: z.string().url().nullable().default(null),
  musicTracks: z.array(z.object({ title: z.string().trim().min(1).max(120), url: z.string().url().max(1000) })).max(100).default([]),
  musicDefaultOn: z.boolean().default(true),
  musicDefaultVolume: z.number().min(0).max(1).default(0.15),
  snowIntensity: z.enum(['off', 'low', 'medium', 'high']).default('medium'),
  // false = registered teams and players are hidden from the public site (organisers still see everything).
  publicRosters: z.boolean().default(true),
  donations: z.object({
    coinsPerUah: z.number().min(0).max(100).default(2),       // 500 ₴ → 1 000 AppexCoins
    playerMin: z.number().int().min(0).max(100000).default(500),
    spectatorMin: z.number().int().min(0).max(100000).default(250),
    spectatorsEnabled: z.boolean().default(true),
  }).default({}),
  prizePool: z.object({
    enabled: z.boolean().default(true),
    jarUrl: z.string().trim().max(300).default(''),          // https://send.monobank.ua/jar/…
    entryFee: z.number().int().min(0).max(100000).default(500), // UAH per player
    goal: z.number().int().min(0).max(10_000_000).default(0),   // 0 = entry fee × max players
    extra: z.number().int().min(0).max(10_000_000).default(0),  // sponsor money added on top (manual mode)
    charityJarUrl: z.string().trim().max(300).default(''),     // spectators' jar → charity
    charityName: z.string().trim().max(120).default('благодійний збір'),
    charityGoal: z.number().int().min(0).max(10_000_000).default(5000), // 0 = take the goal of the monobank jar
    split: z.object({ first: z.number().min(0).max(100).default(50), second: z.number().min(0).max(100).default(25), third: z.number().min(0).max(100).default(15), mvp: z.number().min(0).max(100).default(10) }).default({}),
  }).default({}),
  features: z.object({
    predictions: z.boolean().default(true),
    rewards: z.boolean().default(true),
    voting: z.boolean().default(true),
    freeAgents: z.boolean().default(true),
    achievements: z.boolean().default(true),
    activityFeed: z.boolean().default(true),
  }).default({}),
  notifications: z.object({
    emailOnboarding: z.boolean().default(true),
    matchReminders: z.boolean().default(true),
  }).default({}),
});
export type SiteSettings = z.infer<typeof siteSettingsSchema>;

export async function getSettings(ex: Executor = db): Promise<SiteSettings> {
  const [row] = await ex.select().from(schema.settings).where(eq(schema.settings.key, 'site'));
  const parsed = siteSettingsSchema.safeParse(row?.value ?? {});
  return parsed.success ? parsed.data : siteSettingsSchema.parse({});
}

export async function saveSettings(ex: Executor, patch: Partial<SiteSettings>) {
  const current = await getSettings(ex);
  const next = siteSettingsSchema.parse({ ...current, ...patch });
  await ex.insert(schema.settings).values({ key: 'site', value: next })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: next, updatedAt: new Date() } });
  return { before: current, after: next };
}
