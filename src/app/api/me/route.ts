import { desc, eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { getCurrentUser, handle } from '@/server/http';

export const dynamic = 'force-dynamic';

// Lightweight polling endpoint for the header: balance and notifications.
export const GET = handle(async () => {
  const user = await getCurrentUser();
  if (!user) return { user: null };
  const notes = await db.select().from(schema.notifications).where(eq(schema.notifications.userId, user.id)).orderBy(desc(schema.notifications.createdAt)).limit(30);
  return { user: { balance: user.balance }, notifications: notes, unread: notes.filter((n) => !n.readAt).length };
});
