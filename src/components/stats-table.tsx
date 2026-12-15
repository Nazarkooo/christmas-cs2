'use client';
import Link from 'next/link';
import { ArrowUpDown, Search } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { useI18n } from './providers';
import { Avatar, cx } from './ui/basic';
import { Input } from './ui/interactive';

export type PlayerRow = {
  id: string; nickname: string; avatarUrl: string | null; team: string; maps: number; rating: number | null; kd: number | null; adr: number | null; hs: number | null;
  kills: number | null; deaths: number | null; assists: number | null; fk: number | null; clutches: number | null; winRate: number | null;
};
type Key = keyof Omit<PlayerRow, 'id' | 'avatarUrl'>;

// Sortable, searchable player statistics table.
export function PlayerTable({ rows }: { rows: PlayerRow[] }) {
  const { t } = useI18n();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ k: Key; dir: 1 | -1 }>({ k: 'rating', dir: -1 });
  const cols: { k: Key; label: string; fmt?: (v: number) => string }[] = [
    { k: 'maps', label: t.stats.mapsPlayed }, { k: 'rating', label: t.stats.rating, fmt: (v) => v.toFixed(2) }, { k: 'kd', label: t.stats.kd, fmt: (v) => v.toFixed(2) },
    { k: 'adr', label: t.stats.adr }, { k: 'hs', label: t.stats.hs, fmt: (v) => `${v}%` }, { k: 'kills', label: t.common.kills }, { k: 'deaths', label: t.common.deaths },
    { k: 'assists', label: t.common.assists }, { k: 'fk', label: t.stats.fk }, { k: 'clutches', label: t.stats.clutches }, { k: 'winRate', label: t.stats.winRate, fmt: (v) => `${v}%` },
  ];
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => !s || r.nickname.toLowerCase().includes(s) || r.team.toLowerCase().includes(s)).sort((a, b) => {
      const x = a[sort.k], y = b[sort.k];
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      return (typeof x === 'string' ? x.localeCompare(String(y)) : (x as number) - (y as number)) * sort.dir;
    });
  }, [rows, q, sort]);
  const th = (k: Key, label: string, left?: boolean) => (
    <th className={cx('whitespace-nowrap px-2 py-2.5 font-medium', left ? 'text-left' : 'text-right')} aria-sort={sort.k === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : -1 }))} className={cx('inline-flex items-center gap-1 hover:text-snow', sort.k === k && 'text-violet')}>
        {label}<ArrowUpDown className="size-3 opacity-50" />
      </button>
    </th>
  );
  return (
    <div>
      <div className="relative mb-3 max-w-xs">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.common.search} className="pl-9" aria-label={t.common.search} />
      </div>
      <div className="overflow-x-auto scrollbar-thin">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="text-xs text-mute"><tr>{th('nickname', t.common.player, true)}{th('team', t.common.team, true)}{cols.map((c) => <Fragment key={c.k}>{th(c.k, c.label)}</Fragment>)}</tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id} className="border-t border-frost/[0.06] hover:bg-white/[0.02]">
                <td className="px-2 py-2"><Link href={`/players/${r.id}`} className="flex items-center gap-2.5 font-medium hover:text-violet"><Avatar src={r.avatarUrl} name={r.nickname} size={28} />{r.nickname}</Link></td>
                <td className="max-w-[160px] truncate px-2 py-2 text-mute">{r.team}</td>
                {cols.map((c) => {
                  const v = r[c.k] as number | null;
                  return <td key={c.k} className={cx('nums px-2 py-2 text-right', c.k === 'rating' && v != null && (v >= 1.1 ? 'text-win' : v < 0.9 ? 'text-loss' : ''))}>{v == null ? '—' : c.fmt ? c.fmt(v) : v}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
