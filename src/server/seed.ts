// Idempotent bootstrap: permissions, roles, achievements, reward catalogue, settings and the current tournament.
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { PERMISSIONS, ROLES } from '@/lib/permissions';
import { ACHIEVEMENTS } from './stats/achievements';
import { DEFAULT_SETTINGS } from './tournament/current';
import { getSettings, saveSettings } from './settings';

export const REWARD_CATALOGUE = [
  { slug: 'socks', nameEn: 'Appexoft Socks', nameUk: 'Шкарпетки Appexoft', descEn: 'Warm winter socks with the Appexoft pattern.', descUk: 'Теплі зимові шкарпетки з візерунком Appexoft.', price: 3000, category: 'MERCH', requiresApproval: true, sortOrder: 1 },
  { slug: 'mug', nameEn: 'Appexoft Mug', nameUk: 'Чашка Appexoft', descEn: 'Ceramic mug for the post-match tea.', descUk: 'Керамічна чашка для чаю після матчу.', price: 4500, category: 'MERCH', requiresApproval: true, sortOrder: 2 },
  { slug: 'christmas-beer', nameEn: 'Bottle of Christmas beer', nameUk: 'Пляшка пива «Різдвяне»', descEn: 'A bottle of dark Christmas beer — for the after-final celebration (18+).', descUk: 'Пляшка темного різдвяного пива — на святкування після фіналу (18+).', price: 6000, category: 'CHRISTMAS', requiresApproval: true, christmasExclusive: true, sortOrder: 3 },
  { slug: 'day-off', nameEn: '+1 Day Off', nameUk: '+1 вихідний', descEn: 'One extra paid day off, agreed with your manager.', descUk: 'Один додатковий оплачуваний вихідний за погодженням з керівником.', price: 25000, category: 'PERK', requiresApproval: true, maxPerUser: 1, sortOrder: 7 },
];

export async function seed(opts: { withRewards?: boolean } = {}) {
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await db.insert(schema.permissions).values({ key, description }).onConflictDoUpdate({ target: schema.permissions.key, set: { description } });
  }
  for (const [key, r] of Object.entries(ROLES)) {
    const [role] = await db.insert(schema.roles).values({ key, name: r.name, description: r.description })
      .onConflictDoUpdate({ target: schema.roles.key, set: { name: r.name, description: r.description } }).returning();
    await db.delete(schema.rolePermissions).where(eq(schema.rolePermissions.roleId, role.id));
    for (const p of r.permissions) await db.insert(schema.rolePermissions).values({ roleId: role.id, permission: p });
  }
  for (const a of ACHIEVEMENTS) {
    const v = { ...a, hidden: !!a.hidden, christmas: !!a.christmas };
    await db.insert(schema.achievements).values(v).onConflictDoUpdate({ target: schema.achievements.key, set: v });
  }
  const [s] = await db.select().from(schema.settings).where(eq(schema.settings.key, 'site'));
  if (!s) await saveSettings(db, {});
  // One-off upgrade: the earlier default volume (0.35) becomes the new quieter default.
  else if ((s.value as { musicDefaultVolume?: number }).musicDefaultVolume === 0.35) await saveSettings(db, { musicDefaultVolume: 0.15 });
  if (opts.withRewards !== false) {
    for (const r of REWARD_CATALOGUE) {
      await db.insert(schema.rewards).values({ imageUrl: `/rewards/${r.slug}.svg`, ...r }).onConflictDoNothing({ target: schema.rewards.slug });
    }
  }
  // The league's monobank jar (public donation link, not a secret).
  { const cur = await getSettings(db); if (!cur.prizePool.jarUrl) await saveSettings(db, { prizePool: { ...cur.prizePool, jarUrl: 'https://send.monobank.ua/jar/AUgb97SCEe' } }); }
  // Spectators' jar → charity (public donation link).
  { const cur = await getSettings(db); if (!cur.prizePool.charityJarUrl) await saveSettings(db, { prizePool: { ...cur.prizePool, charityJarUrl: 'https://send.monobank.ua/jar/9E27Ypsqb1' } }); }
  // Discord usernames for the first registered team (given by the organiser); only fills empty values.
  const DISCORD: [string[], string][] = [[['n1llkey', 'n1lkey'], 'n1lkey'], [['quatrrokopter', 'quatrocopter', 'quatrokopter'], 'kubik0_0'], [['anjeyko'], '.anjeyko'], [['thekocha'], 'themaniac9910'], [['anck'], 'bsn2']];
  for (const [nicks, discord] of DISCORD) {
    await db.update(schema.playerProfiles).set({ discord }).where(and(inArray(sql`lower(${schema.playerProfiles.nickname})`, nicks), isNull(schema.playerProfiles.discord)));
  }
  // One-off: registration starts closed; organisers open it with the switch in Admin (never re-closed by later deploys).
  { const [flag] = await db.select().from(schema.settings).where(eq(schema.settings.key, 'once_reg_closed_v1'));
    if (!flag) { await saveSettings(db, { registrationOpen: false }); await db.insert(schema.settings).values({ key: 'once_reg_closed_v1', value: { at: new Date().toISOString() } }); } }
  // Rewards shop hidden for now; organisers turn it back on in Admin → Settings → features → rewards.
  { const [flag] = await db.select().from(schema.settings).where(eq(schema.settings.key, 'once_rewards_hidden_v1'));
    if (!flag) { const cur = await getSettings(db); await saveSettings(db, { features: { ...cur.features, rewards: false } }); await db.insert(schema.settings).values({ key: 'once_rewards_hidden_v1', value: { at: new Date().toISOString() } }); } }
  { const [flag] = await db.select().from(schema.settings).where(eq(schema.settings.key, 'once_rosters_hidden_v1'));
    if (!flag) { await saveSettings(db, { publicRosters: false }); await db.insert(schema.settings).values({ key: 'once_rosters_hidden_v1', value: { at: new Date().toISOString() } }); } }
  // Every reward is approved by the organisers.
  await db.update(schema.rewards).set({ requiresApproval: true });
  // Retired rewards stay in history but leave the shop.
  await db.update(schema.rewards).set({ active: false }).where(inArray(schema.rewards.slug, ['sticker-pack', 't-shirt', 'hoodie', 'mystery-box', 'company-bonus', 'golden-snowflake-badge', 'helper-scarf']));
  const [t] = await db.select().from(schema.tournaments).limit(1);
  if (t && t.status === 'REGISTRATION') {
    // One-off upgrade before the start: groups format (max 6 teams) and Overpass instead of Train.
    const stages = await db.select().from(schema.tournamentStages).where(eq(schema.tournamentStages.tournamentId, t.id));
    const pool = t.settings.mapPool.map((m) => (m === 'Train' ? 'Overpass' : m));
    const patch: Partial<typeof schema.tournaments.$inferInsert> = {};
    if (!stages.length && t.format === 'SWISS_PLAYOFFS' && t.settings.teamCount === 8) {
      patch.format = 'GROUPS_PLAYOFFS';
      patch.settings = { ...t.settings, teamCount: 6, finalBo: 3, mapPool: [...new Set(pool)] };
    } else if (t.settings.mapPool.includes('Train') && !t.settings.mapPool.includes('Overpass')) {
      patch.settings = { ...t.settings, mapPool: pool };
    }
    // 3rd place is paid from the prize pool, so it needs its own match.
    const cur = patch.settings ?? t.settings;
    if (!stages.length && !cur.thirdPlaceMatch) patch.settings = { ...cur, thirdPlaceMatch: true };
    if (Object.keys(patch).length) await db.update(schema.tournaments).set(patch).where(eq(schema.tournaments.id, t.id));
  }
  if (!t) {
    await db.insert(schema.tournaments).values({
      name: 'Appexoft Christmas CS2 League', slug: 'appexoft-christmas-cs2-league-2026', edition: 2026, status: 'REGISTRATION',
      format: 'GROUPS_PLAYOFFS', isCurrent: true, settings: DEFAULT_SETTINGS,
    });
  }
}
