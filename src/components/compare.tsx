'use client';
// Two-player comparison: mirrored bars per statistic. Palette validated for CVD on the dark surface (#9b6cff / #c99335).
import { useState } from 'react';
import { useI18n } from './providers';
import { Avatar } from './ui/basic';
import { Select } from './ui/interactive';

export type ComparePlayer = { id: string; nickname: string; avatarUrl: string | null; team: string | null; stats: Record<string, number | null> };
const A = '#9b6cff', B = '#c99335';

export function Compare({ players, metrics }: { players: ComparePlayer[]; metrics: { key: string; label: string; digits?: number; suffix?: string }[] }) {
  const { t } = useI18n();
  const [a, setA] = useState(players[0]?.id ?? '');
  const [b, setB] = useState(players[1]?.id ?? '');
  const [hover, setHover] = useState<string | null>(null);
  const pa = players.find((p) => p.id === a), pb = players.find((p) => p.id === b);
  if (players.length < 2) return <p className="py-6 text-center text-sm text-mute">{t.stats.noData}</p>;
  const fmt = (v: number | null, m: (typeof metrics)[number]) => (v == null ? '—' : `${m.digits ? v.toFixed(m.digits) : Math.round(v)}${m.suffix ?? ''}`);
  return (
    <div>
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        {[[a, setA, A], [b, setB, B]].map(([v, set, color], i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="size-3 shrink-0 rounded-sm" style={{ background: color as string }} aria-hidden />
            <Select value={v as string} onChange={(e) => (set as (x: string) => void)(e.target.value)} aria-label={`${t.common.player} ${i + 1}`}>
              {players.map((p) => <option key={p.id} value={p.id}>{p.nickname}{p.team ? ` (${p.team})` : ''}</option>)}
            </Select>
          </div>
        ))}
      </div>
      {pa && pb && (
        <>
          <div className="mb-3 grid grid-cols-2 gap-3 text-sm">
            <div className="flex items-center gap-2"><Avatar src={pa.avatarUrl} name={pa.nickname} size={28} /><span className="font-medium">{pa.nickname}</span></div>
            <div className="flex items-center justify-end gap-2"><span className="font-medium">{pb.nickname}</span><Avatar src={pb.avatarUrl} name={pb.nickname} size={28} /></div>
          </div>
          <table className="w-full text-sm">
            <caption className="sr-only">{t.stats.compare}</caption>
            <thead className="sr-only"><tr><th>{pa.nickname}</th><th>{t.stats.title}</th><th>{pb.nickname}</th></tr></thead>
            <tbody>
              {metrics.map((m) => {
                const va = pa.stats[m.key], vb = pb.stats[m.key];
                const max = Math.max(Math.abs(va ?? 0), Math.abs(vb ?? 0)) || 1;
                return (
                  <tr key={m.key} onMouseEnter={() => setHover(m.key)} onMouseLeave={() => setHover(null)} className={hover === m.key ? 'bg-white/[0.03]' : ''}>
                    <td className="w-[42%] py-1.5">
                      <div className="flex items-center justify-end gap-2">
                        <span className="nums text-snow">{fmt(va, m)}</span>
                        <div className="flex h-3 w-[55%] justify-end"><div className="h-full rounded-l-[4px]" style={{ width: `${(Math.abs(va ?? 0) / max) * 100}%`, background: A }} /></div>
                      </div>
                    </td>
                    <th scope="row" className="px-2 text-center text-xs font-normal text-mute">{m.label}</th>
                    <td className="w-[42%] py-1.5">
                      <div className="flex items-center gap-2">
                        <div className="flex h-3 w-[55%]"><div className="h-full rounded-r-[4px]" style={{ width: `${(Math.abs(vb ?? 0) / max) * 100}%`, background: B }} /></div>
                        <span className="nums text-snow">{fmt(vb, m)}</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
