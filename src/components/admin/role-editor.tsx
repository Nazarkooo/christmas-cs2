'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { adminAct } from '@/lib/client';
import { useToast } from '../providers';
import { Button, cx } from '../ui/basic';

export function RoleEditor({ userId, roles, current, disabled }: { userId: string; roles: { key: string; name: string }[]; current: string[]; disabled?: boolean }) {
  const [sel, setSel] = useState(new Set(current));
  const [busy, setBusy] = useState(false);
  const toast = useToast(); const router = useRouter();
  const dirty = [...sel].sort().join() !== [...current].sort().join();
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {roles.map((r) => (
        <button key={r.key} disabled={disabled} onClick={() => setSel((s) => { const n = new Set(s); if (n.has(r.key)) n.delete(r.key); else n.add(r.key); return n; })} aria-pressed={sel.has(r.key)}
          className={cx('rounded-full border px-2.5 py-1 text-xs transition-colors disabled:opacity-50', sel.has(r.key) ? 'border-violet bg-violet/20 text-snow' : 'border-frost/10 text-mute hover:text-snow')}>{r.name}</button>
      ))}
      {dirty && <Button size="sm" disabled={busy} onClick={async () => { setBusy(true); try { await adminAct('user.roles', { userId, roles: [...sel] }); toast('ok', 'Збережено'); router.refresh(); } catch (e) { toast('error', (e as Error).message); } finally { setBusy(false); } }}>Save</Button>}
    </div>
  );
}
