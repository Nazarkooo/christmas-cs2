// Usage: DATABASE_URL=... ADMIN_EMAIL=you@appexoft.com ADMIN_USERNAME=admin npx tsx scripts/seed.ts
import { eq } from 'drizzle-orm';
import { db, getPool, schema } from '../src/db';
import { issueAuthToken } from '../src/server/auth/core';
import { appUrl } from '../src/server/mailer';
import { seed } from '../src/server/seed';

await seed();
const email = process.env.ADMIN_EMAIL?.toLowerCase();
if (email) {
  const username = process.env.ADMIN_USERNAME || email.split('@')[0];
  const link = await db.transaction(async (tx) => {
    let [u] = await tx.select().from(schema.users).where(eq(schema.users.email, email));
    if (!u) [u] = await tx.insert(schema.users).values({ username, email, status: 'PENDING_ACTIVATION' }).returning();
    const [role] = await tx.select().from(schema.roles).where(eq(schema.roles.key, 'SUPER_ADMIN'));
    await tx.insert(schema.userRoles).values({ userId: u.id, roleId: role.id }).onConflictDoNothing();
    return u.status === 'ACTIVE' ? null : `${appUrl()}/activate/${await issueAuthToken(tx, u.id, 'ACTIVATION', 72)}`;
  });
  console.log(link ? `Super Admin "${username}" — set the password here (valid 72 h):\n${link}` : `Super Admin ${email} already active.`);
}
console.log('Seed complete');
await getPool().end();
