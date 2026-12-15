'use client';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState } from 'react';
import { adminAct } from '@/lib/client';
import { useToast } from '../providers';
import { Button, TeamLogo } from '../ui/basic';
import { Input, Select, Toggle } from '../ui/interactive';

type Team = { id: string; name: string; tag: string; logoUrl: string | null };

function useRun() {
  const toast = useToast(); const router = useRouter(); const [busy, setBusy] = useState(false);
  return { busy, run: async (fn: () => Promise<unknown>, ok = 'Saved') => { setBusy(true); try { await fn(); toast('ok', ok); router.refresh(); } catch (e) { toast('error', (e as Error).message); } finally { setBusy(false); } } };
}

export function SeedEditor({ teams }: { teams: Team[] }) {
  const [order, setOrder] = useState(teams);
  const { busy, run } = useRun();
  const move = (i: number, d: number) => setOrder((o) => { const n = [...o]; const j = i + d; if (j < 0 || j >= n.length) return o; [n[i], n[j]] = [n[j], n[i]]; return n; });
  return (
    <div className="space-y-3">
      <ol className="space-y-1.5">{order.map((t, i) => (
        <li key={t.id} className="tile flex items-center gap-3 px-3 py-2 text-sm">
          <span className="nums w-6 text-mute">#{i + 1}</span><TeamLogo team={t} size={24} /><span className="font-medium">{t.name}</span>
          <span className="ml-auto flex gap-1"><Button size="sm" variant="quiet" onClick={() => move(i, -1)} aria-label="Up"><ArrowUp className="size-4" /></Button><Button size="sm" variant="quiet" onClick={() => move(i, 1)} aria-label="Down"><ArrowDown className="size-4" /></Button></span>
        </li>
      ))}</ol>
      <div className="flex gap-2">
        <Button disabled={busy} onClick={() => run(() => adminAct('tournament.seeds', { teamIds: order.map((t) => t.id) }))}>Save seeds</Button>
        <Button variant="ghost" onClick={() => setOrder((o) => [...o].sort(() => Math.random() - 0.5))}>Random draw</Button>
      </div>
    </div>
  );
}

type Pair = { teamA: string; teamB: string; bo: number; pool: string; scheduledAt?: string | null };
export function SwissRound({ round, pairings, teams }: { round: number; pairings: Pair[]; teams: Team[] }) {
  const [rows, setRows] = useState<Pair[]>(pairings.map((p) => ({ ...p, scheduledAt: null })));
  const [override, setOverride] = useState(false);
  const { busy, run } = useRun();
  const set = (i: number, patch: Partial<Pair>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const opts = teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>);
  return (
    <div className="space-y-3">
      <p className="text-sm text-mute">Round {round}: generated pairings (same record, no rematches). Review, adjust and confirm. Матчі створюються лише після підтвердження.</p>
      {rows.map((p, i) => (
        <div key={i} className="tile grid items-center gap-2 p-3 text-sm sm:grid-cols-[60px_1fr_auto_1fr_90px_200px]">
          <span className="text-xs text-mute">{p.pool}</span>
          <Select value={p.teamA} onChange={(e) => set(i, { teamA: e.target.value })}>{opts}</Select>
          <span className="text-center text-faint">vs</span>
          <Select value={p.teamB} onChange={(e) => set(i, { teamB: e.target.value })}>{opts}</Select>
          <Select value={p.bo} onChange={(e) => set(i, { bo: Number(e.target.value) })}>{[1, 3, 5].map((b) => <option key={b} value={b}>BO{b}</option>)}</Select>
          <Input type="datetime-local" aria-label="Start" onChange={(e) => set(i, { scheduledAt: e.target.value ? new Date(e.target.value).toISOString() : null })} />
        </div>
      ))}
      <Toggle checked={override} onChange={setOverride} label="Allow overrides (rematches or cross-record pairs)" />
      <Button disabled={busy} onClick={() => run(() => adminAct('swiss.confirm', { round, override, pairings: rows.map(({ pool: _p, ...r }) => r) }), 'Round published')}>Confirm round {round}</Button>
    </div>
  );
}
