import { db, schema, type Executor } from '@/db';

export type Actor = { id: string | null; name: string; ip?: string | null };
export const SYSTEM: Actor = { id: null, name: 'system' };

// Records an admin action. Always called inside the same DB transaction as the change it describes,
// so a change can never be committed without its audit row.
export async function audit(ex: Executor, actor: Actor, action: string, entityType: string, entityId: string | null,
  before: unknown, after: unknown, reason?: string | null) {
  await ex.insert(schema.auditLogs).values({
    actorId: actor.id, actorName: actor.name, action, entityType, entityId,
    before: (before ?? null) as never, after: (after ?? null) as never, reason: reason || null, ip: actor.ip || null,
  });
}

export async function syncLog(ex: Executor | undefined, row: typeof schema.syncLogs.$inferInsert) {
  await (ex || db).insert(schema.syncLogs).values(row);
}
