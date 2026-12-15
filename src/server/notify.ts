import { schema, type Executor } from '@/db';

export async function notify(ex: Executor, userId: string | null | undefined, type: string, title: string, body = '', link?: string) {
  if (!userId) return;
  await ex.insert(schema.notifications).values({ userId, type, title, body, link: link || null });
}

// Public live-feed entry. Stored in both languages because the feed is rendered for anonymous visitors too.
export async function activity(ex: Executor, type: string, en: string, uk: string, link?: string, tournamentId?: string | null) {
  await ex.insert(schema.activityEvents).values({ type, message: en, messageUk: uk, link: link || null, tournamentId: tournamentId || null });
}
