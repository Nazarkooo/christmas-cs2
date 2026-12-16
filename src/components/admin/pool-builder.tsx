'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { adminAct } from '@/lib/client';
import { useI18n, useToast } from '../providers';
import { Badge, Button, cx, statusTone } from '../ui/basic';
import { Field, Input, Select } from '../ui/interactive';

type Agent = { id: string; nickname: string; fullName: string; hours: number | null; steam: string; rating: number | null; maps: number };

// Free-agent pool: compare players and assemble balanced teams.
export function PoolBuilder({ agents, teamSize, teams }: { agents: Agent[]; teamSize: number; teams: { id: string; name: string; size: number }[] }) {
  const toast = useToast(); const router = useRouter();
  const { lang } = useI18n();
  const L = (en: string, uk: string) => (lang === 'uk' ? uk : en);
  const [sel, setSel] = useState<string[]>([]);
  const [name, setName] = useState(''); const [tag, setTag] = useState(''); const [captain, setCaptain] = useState('');
  const [target, setTarget] = useState(teams[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); toast('ok', L('Saved', 'Збережено')); setSel([]); router.refresh(); } catch (e) { toast('error', (e as Error).message); } finally { setBusy(false); } };
  const sorted = [...agents].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.hours ?? 0) - (a.hours ?? 0));
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto scrollbar-thin">
        <table className="w-full min-w-[560px] text-sm">
          <thead><tr className="text-xs text-mute"><th className="w-8" /><th className="py-2 text-left font-medium">{L('Player', 'Гравець')}</th><th className="text-left font-medium">Steam</th><th className="text-right font-medium">{L('CS2 h', 'Годин CS2')}</th><th className="text-right font-medium">{L('Maps', 'Мапи')}</th><th className="text-right font-medium">{L('Rating', 'Рейтинг')}</th></tr></thead>
          <tbody>{sorted.map((a) => (
            <tr key={a.id} className={cx('cursor-pointer border-t border-frost/[0.06]', sel.includes(a.id) && 'bg-violet/10')} onClick={() => toggle(a.id)}>
              <td className="py-2 pl-2"><input type="checkbox" readOnly checked={sel.includes(a.id)} aria-label={a.nickname} /></td>
              <td className="py-2"><span className="font-medium">{a.nickname}</span> <span className="text-xs text-mute">{a.fullName}</span></td>
              <td><Badge tone={statusTone(a.steam)}>{a.steam.toLowerCase().replace(/_/g, ' ')}</Badge></td>
              <td className="nums text-right">{a.hours ?? '—'}</td><td className="nums text-right">{a.maps}</td><td className="nums text-right">{a.rating?.toFixed(2) ?? '—'}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {sel.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="tile space-y-3 p-4">
            <p className="text-sm font-medium">{L(`New team from ${sel.length} selected (needs ${teamSize} starters to be approved)`, `Нова команда з ${sel.length} вибраних (для схвалення потрібно ${teamSize} основних)`)}</p>
            <div className="grid gap-3 sm:grid-cols-[1fr_100px]"><Field label={L('Team name', 'Назва команди')}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label={L('Tag', 'Тег')}><Input value={tag} maxLength={5} onChange={(e) => setTag(e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase())} /></Field></div>
            <Field label={L('Captain', 'Капітан')}><Select value={captain} onChange={(e) => setCaptain(e.target.value)}><option value="">—</option>{sel.map((id) => <option key={id} value={id}>{agents.find((a) => a.id === id)?.nickname}</option>)}</Select></Field>
            <Button disabled={busy || !name || tag.length < 2 || !captain} onClick={() => run(() => adminAct('team.create_from_pool', { name, tag, playerIds: sel, captainId: captain, logoUrl: null }))}>{L('Create team', 'Створити команду')}</Button>
          </div>
          {teams.length > 0 && (
            <div className="tile space-y-3 p-4">
              <p className="text-sm font-medium">{L('Add or invite into an existing team', 'Додати або запросити в існуючу команду')}</p>
              <Field label={L('Team', 'Команда')}><Select value={target} onChange={(e) => setTarget(e.target.value)}>{teams.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.size}/{teamSize})</option>)}</Select></Field>
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy || !target} onClick={() => run(async () => { for (const id of sel) await adminAct('team.roster', { teamId: target, add: { playerId: id, role: 'STARTER' } }); })}>{L('Assign as starters', 'Додати в основу')}</Button>
                <Button variant="ghost" disabled={busy || !target} onClick={() => run(async () => { for (const id of sel) await adminAct('team.roster', { teamId: target, add: { playerId: id, role: 'SUBSTITUTE' } }); })}>{L('Assign as substitutes', 'Додати в запас')}</Button>
                <Button variant="ghost" disabled={busy || !target} onClick={() => run(async () => { for (const id of sel) await adminAct('team.invite', { teamId: target, playerId: id }); })}>{L('Send invitations', 'Надіслати запрошення')}</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
