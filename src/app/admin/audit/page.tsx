import { and, desc, eq, ilike } from 'drizzle-orm';
import { NoAccess } from '@/components/admin/no-access';
import { PageHeader, Panel } from '@/components/ui/basic';
import { db, schema } from '@/db';
import { getDict } from '@/i18n/server';
import { fmtDate } from '@/lib/format';
import { adminPage } from '@/server/admin-guard';

export default async function AuditAdmin({ searchParams }: { searchParams: Promise<{ action?: string; entity?: string }> }) {
  const { allowed } = await adminPage('audit.view');
  if (!allowed) return <NoAccess />;
  const { t, lang } = await getDict();
  const sp = await searchParams;
  const conds = [sp.action ? ilike(schema.auditLogs.action, `%${sp.action}%`) : undefined, sp.entity ? eq(schema.auditLogs.entityType, sp.entity) : undefined].filter(Boolean);
  const rows = await db.select().from(schema.auditLogs).where(conds.length ? and(...(conds as never[])) : undefined).orderBy(desc(schema.auditLogs.createdAt)).limit(300);
  const j = (v: unknown) => (v == null ? '' : JSON.stringify(v, null, 1).slice(0, 1200));
  return (
    <div className="space-y-5">
      <PageHeader title={t.admin.audit} lead="Every sensitive change: who, what, before, after, when and why. Records cannot be edited or deleted." />
      <form className="flex gap-2"><input name="action" defaultValue={sp.action} placeholder="action, e.g. economy" className="h-9 w-56 rounded-[10px] border border-frost/12 bg-night/60 px-3 text-sm" /><input name="entity" defaultValue={sp.entity} placeholder="entity type" className="h-9 w-40 rounded-[10px] border border-frost/12 bg-night/60 px-3 text-sm" /><button className="h-9 rounded-[10px] border border-frost/15 px-3 text-sm">{t.common.search}</button></form>
      <Panel className="divide-y divide-frost/[0.06]">
        {rows.map((r) => (
          <details key={r.id} className="group px-4 py-2.5 text-sm">
            <summary className="flex cursor-pointer flex-wrap items-center gap-3">
              <code className="text-xs text-violet">{r.action}</code><span>{r.actorName}</span><span className="text-xs text-mute">{r.entityType}{r.entityId ? ` ${r.entityId.slice(0, 8)}` : ''}</span>
              {r.reason && <span className="text-xs text-gold">“{r.reason}”</span>}
              <span className="ml-auto text-xs text-faint">{fmtDate(r.createdAt, lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })}{r.ip ? ` · ${r.ip}` : ''}</span>
            </summary>
            <div className="mt-2 grid gap-2 md:grid-cols-2">
              <pre className="tile max-h-64 overflow-auto p-2 text-[11px] text-mute scrollbar-thin">{j(r.before) || '—'}</pre>
              <pre className="tile max-h-64 overflow-auto p-2 text-[11px] scrollbar-thin">{j(r.after) || '—'}</pre>
            </div>
          </details>
        ))}
      </Panel>
    </div>
  );
}
