// Idempotent bootstrap: permissions, roles, achievements, reward catalogue, settings and the current tournament.
import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { PERMISSIONS, ROLES } from '@/lib/permissions';
import { ACHIEVEMENTS } from './stats/achievements';
import { DEFAULT_SETTINGS } from './tournament/current';
import { saveSettings } from './settings';

export const REWARD_CATALOGUE = [
  { slug: 'sticker-pack', nameEn: 'Appexoft Sticker Pack', nameUk: 'Набір наліпок Appexoft', descEn: 'A pack of holographic Appexoft and CS2 League stickers.', descUk: 'Набір голографічних наліпок Appexoft і CS2 League.', price: 1500, category: 'MERCH', requiresApproval: false, sortOrder: 1 },
  { slug: 'socks', nameEn: 'Appexoft Socks', nameUk: 'Шкарпетки Appexoft', descEn: 'Warm winter socks with the Appexoft pattern.', descUk: 'Теплі зимові шкарпетки з візерунком Appexoft.', price: 3000, category: 'MERCH', requiresApproval: false, sortOrder: 2 },
  { slug: 'mug', nameEn: 'Appexoft Mug', nameUk: 'Чашка Appexoft', descEn: 'Ceramic mug for the post-match tea.', descUk: 'Керамічна чашка для чаю після матчу.', price: 4500, category: 'MERCH', requiresApproval: false, sortOrder: 3 },
  { slug: 't-shirt', nameEn: 'Appexoft T-shirt', nameUk: 'Футболка Appexoft', descEn: 'League edition T-shirt.', descUk: 'Футболка лімітованої серії ліги.', price: 7000, category: 'MERCH', requiresApproval: true, sortOrder: 4 },
  { slug: 'hoodie', nameEn: 'Appexoft Hoodie', nameUk: 'Худі Appexoft', descEn: 'Heavyweight hoodie in midnight violet.', descUk: 'Щільне худі кольору опівнічного фіолету.', price: 12000, category: 'MERCH', requiresApproval: true, sortOrder: 5 },
  { slug: 'mystery-box', nameEn: 'Christmas Mystery Box', nameUk: 'Різдвяна скринька-сюрприз', descEn: 'A surprise box of festive Appexoft goodies.', descUk: 'Скринька зі святковими сюрпризами від Appexoft.', price: 16000, category: 'CHRISTMAS', requiresApproval: true, christmasExclusive: true, stock: 10, sortOrder: 6 },
  { slug: 'day-off', nameEn: '+1 Day Off', nameUk: '+1 вихідний', descEn: 'One extra paid day off, agreed with your manager.', descUk: 'Один додатковий оплачуваний вихідний за погодженням з керівником.', price: 25000, category: 'PERK', requiresApproval: true, maxPerUser: 1, sortOrder: 7 },
  { slug: 'company-bonus', nameEn: 'Special Company Bonus', nameUk: 'Спеціальний бонус від компанії', descEn: 'A special bonus from Appexoft. Terms set by HR.', descUk: 'Спеціальний бонус від Appexoft. Умови визначає HR.', price: 50000, category: 'PERK', requiresApproval: true, maxPerUser: 1, sortOrder: 8 },
  { slug: 'golden-snowflake-badge', nameEn: 'Golden Snowflake Pin', nameUk: 'Значок «Золота сніжинка»', descEn: 'Limited enamel pin for Christmas Ace holders.', descUk: 'Лімітований значок для власників «Різдвяного ейсу».', price: 2000, category: 'CHRISTMAS', requiresApproval: true, christmasExclusive: true, requiredAchievementKey: 'christmas_ace', stock: 5, sortOrder: 9 },
  { slug: 'helper-scarf', nameEn: "Santa's Helper Scarf", nameUk: 'Шарф помічника Санти', descEn: "Knitted scarf, unlocked by the hidden Santa's Helper challenge.", descUk: 'В’язаний шарф за прихований виклик «Помічник Санти».', price: 5000, category: 'CHRISTMAS', requiresApproval: true, christmasExclusive: true, requiredAchievementKey: 'santas_helper', stock: 5, sortOrder: 10 },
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
    if (Object.keys(patch).length) await db.update(schema.tournaments).set(patch).where(eq(schema.tournaments.id, t.id));
  }
  if (!t) {
    await db.insert(schema.tournaments).values({
      name: 'Appexoft Christmas CS2 League', slug: 'appexoft-christmas-cs2-league-2026', edition: 2026, status: 'REGISTRATION',
      format: 'GROUPS_PLAYOFFS', isCurrent: true, settings: DEFAULT_SETTINGS,
    });
  }
}
