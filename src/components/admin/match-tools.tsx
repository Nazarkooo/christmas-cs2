'use client';
// Match result tools: FastCup import (server fetch, pasted HTML or bookmarklet), manual map entry, stat corrections.
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { adminAct } from '@/lib/client';
import { useToast } from '../providers';
import { Button } from '../ui/basic';
import { Field, Input, Modal, Select, Textarea, Toggle } from '../ui/interactive';

type Roster = { id: string; nickname: string }[];

export function FastcupImport({ matchId }: { matchId: string }) {
  const toast = useToast(); const router = useRouter();
  const [url, setUrl] = useState(''); const [html, setHtml] = useState(''); const [swap, setSwap] = useState(false); const [busy, setBusy] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [bookmarklet, setBookmarklet] = useState('');
  useEffect(() => {
    const origin = window.location.origin;
    setBookmarklet(`javascript:(()=>{const S=${JSON.stringify(origin)};if(!/fastcup\\.net\\/cs2\\/matches\\/\\d+/.test(location.href)){alert('Open a FastCup match statistics page first');return}const w=window.open(S+'/admin/matches/${matchId}?import=1','fcimport');const d={type:'fc-import',url:location.href,html:document.documentElement.outerHTML};let n=0;const t=setInterval(()=>{try{w.postMessage(d,S)}catch(e){}if(++n>40)clearInterval(t)},500);addEventListener('message',e=>{if(e.origin===S&&e.data==='fc-ack')clearInterval(t)})})()`);
    // Receive a page sent by the bookmarklet from fastcup.net.
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== 'fc-import' || !/^https:\/\/(www\.)?fastcup\.net$/.test(e.origin)) return;
      (e.source as Window | null)?.postMessage('fc-ack', e.origin);
      setUrl(e.data.url); setHtml(e.data.html); setShowPaste(true);
      toast('ok', 'Сторінку FastCup отримано — натисніть «Імпорт»');
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [matchId, toast]);
  const run = async () => {
    setBusy(true);
    try {
      const r = await adminAct<{ map: string; scoreA: number; scoreB: number; recognised: number; unmatched: string[] }>('match.import_fastcup', { matchId, url, html: html || undefined, swap });
      toast('ok', `${r.map} ${r.scoreA}:${r.scoreB} imported · ${r.recognised}/10 players recognised${r.unmatched.length ? ` · unmatched: ${r.unmatched.join(', ')}` : ''}`);
      setUrl(''); setHtml(''); router.refresh();
    } catch (e) { toast('error', (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://fastcup.net/cs2/matches/123456 (?map=… for series)" aria-label="FastCup URL" />
        <Button className="shrink-0 whitespace-nowrap" disabled={busy || !url} onClick={run}>{busy ? 'Importing…' : 'Import map'}</Button>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <Toggle checked={swap} onChange={setSwap} label="Swap sides (if teams were detected the wrong way round)" />
        <button className="text-violet hover:underline" onClick={() => setShowPaste((s) => !s)}>Paste page HTML instead</button>
        {bookmarklet && <a href={bookmarklet} onClick={(e) => { e.preventDefault(); toast('ok', 'Перетягніть цю кнопку на панель закладок'); }} className="rounded-[10px] border border-frost/15 px-3 py-1.5 text-xs">⇢ To tournament (bookmarklet)</a>}
      </div>
      {showPaste && <Textarea value={html} onChange={(e) => setHtml(e.target.value)} placeholder="Open the FastCup stats page → View source → copy everything and paste here" className="min-h-[120px] font-mono text-xs" />}
      <p className="text-xs text-faint">FastCup has no public API, so the public stats page is parsed. If FastCup blocks the server, use the bookmarklet (drag it to the bookmarks bar, open the map on FastCup, click it) or paste the HTML.</p>
    </div>
  );
}

type StatInput = { playerId: string | null; side: 'A' | 'B'; nick: string; kills: number; deaths: number; assists: number; adr: number; hsPct: number; firstKills: number | null; clutchesWon: number | null; k2: number; k3: number; k4: number; k5: number; awpKills: number | null; utilityDamage: number | null };

export function ManualMap({ matchId, mapPool, rosterA, rosterB, teamA, teamB }: { matchId: string; mapPool: string[]; rosterA: Roster; rosterB: Roster; teamA: string; teamB: string }) {
  const toast = useToast(); const router = useRouter();
  const blank = (side: 'A' | 'B', p?: { id: string; nickname: string }): StatInput => ({ playerId: p?.id ?? null, side, nick: p?.nickname ?? '', kills: 0, deaths: 0, assists: 0, adr: 0, hsPct: 0, firstKills: null, clutchesWon: null, k2: 0, k3: 0, k4: 0, k5: 0, awpKills: null, utilityDamage: null });
  const initial = useMemo(() => [...rosterA.slice(0, 5).map((p) => blank('A', p)), ...rosterB.slice(0, 5).map((p) => blank('B', p))], [rosterA, rosterB]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState(false);
  const [map, setMap] = useState(mapPool[0] ?? 'Mirage');
  const [sA, setSA] = useState(13); const [sB, setSB] = useState(0);
  const [withStats, setWithStats] = useState(true);
  const [rows, setRows] = useState<StatInput[]>(initial);
  const [busy, setBusy] = useState(false);
  const set = (i: number, patch: Partial<StatInput>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const num = (v: string) => (v === '' ? 0 : Number(v));
  const save = async () => {
    setBusy(true);
    try {
      const stats = withStats ? rows.filter((r) => r.nick).map((r) => ({
        playerId: r.playerId, side: r.side, nick: r.nick, kills: r.kills, deaths: r.deaths, assists: r.assists, adr: r.adr, hsPct: r.hsPct,
        firstKills: r.firstKills, clutchesWon: r.clutchesWon, multiKills: [r.k5, r.k4, r.k3, r.k2, Math.max(0, r.kills - 5 * r.k5 - 4 * r.k4 - 3 * r.k3 - 2 * r.k2)],
        awpKills: r.awpKills, utilityDamage: r.utilityDamage,
      })) : [];
      await adminAct('match.manual_map', { matchId, mapName: map, scoreA: sA, scoreB: sB, stats });
      toast('ok', 'Мапу збережено'); setOpen(false); setRows(initial); router.refresh();
    } catch (e) { toast('error', (e as Error).message); } finally { setBusy(false); }
  };
  const cell = 'h-8 w-14 rounded-md border border-frost/12 bg-night/60 px-1.5 text-right text-xs';
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>Enter map manually</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Manual map entry" wide footer={<><Button variant="quiet" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={busy} onClick={save}>Save map</Button></>}>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Map"><Select value={map} onChange={(e) => setMap(e.target.value)}>{[...new Set([...mapPool, 'Mirage', 'Inferno', 'Dust II', 'Nuke', 'Ancient', 'Anubis', 'Train', 'Overpass', 'Vertigo'])].map((m) => <option key={m}>{m}</option>)}</Select></Field>
            <Field label={`${teamA} score`}><Input type="number" value={sA} onChange={(e) => setSA(num(e.target.value))} /></Field>
            <Field label={`${teamB} score`}><Input type="number" value={sB} onChange={(e) => setSB(num(e.target.value))} /></Field>
          </div>
          <Toggle checked={withStats} onChange={setWithStats} label="Enter player statistics (needed for awards and ratings)" />
          {withStats && (
            <div className="overflow-x-auto scrollbar-thin">
              <table className="text-xs">
                <thead><tr className="text-mute">{['Player', 'K', 'D', 'A', 'ADR', 'HS%', 'FK', 'Clutch', '2K', '3K', '4K', '5K', 'AWP', 'Util'].map((h) => <th key={h} className="px-1 py-1 text-left font-medium">{h}</th>)}</tr></thead>
                <tbody>{rows.map((r, i) => (
                  <tr key={i} className={i === 5 ? 'border-t border-frost/20' : ''}>
                    <td className="py-1 pr-1">
                      <select className="h-8 w-36 rounded-md border border-frost/12 bg-night/60 px-1 text-xs" value={r.playerId ?? ''} onChange={(e) => { const p = (r.side === 'A' ? rosterA : rosterB).find((x) => x.id === e.target.value); set(i, { playerId: p?.id ?? null, nick: p?.nickname ?? r.nick }); }}>
                        <option value="">(substitute)</option>{(r.side === 'A' ? rosterA : rosterB).map((p) => <option key={p.id} value={p.id}>{p.nickname}</option>)}
                      </select>
                    </td>
                    {(['kills', 'deaths', 'assists', 'adr', 'hsPct'] as const).map((k) => <td key={k} className="px-0.5"><input className={cell} type="number" value={r[k]} onChange={(e) => set(i, { [k]: num(e.target.value) })} /></td>)}
                    {(['firstKills', 'clutchesWon'] as const).map((k) => <td key={k} className="px-0.5"><input className={cell} type="number" value={r[k] ?? ''} placeholder="—" onChange={(e) => set(i, { [k]: e.target.value === '' ? null : Number(e.target.value) })} /></td>)}
                    {(['k2', 'k3', 'k4', 'k5'] as const).map((k) => <td key={k} className="px-0.5"><input className={cell} type="number" value={r[k]} onChange={(e) => set(i, { [k]: num(e.target.value) })} /></td>)}
                    {(['awpKills', 'utilityDamage'] as const).map((k) => <td key={k} className="px-0.5"><input className={cell} type="number" value={r[k] ?? ''} placeholder="—" onChange={(e) => set(i, { [k]: e.target.value === '' ? null : Number(e.target.value) })} /></td>)}
                  </tr>
                ))}</tbody>
              </table>
              <p className="mt-2 text-xs text-faint">Leave optional columns empty (—) when the data is unknown: awards that depend on them stay unavailable instead of being guessed.</p>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}

export function StatCorrection({ stat, roster }: { stat: { id: string; playerId: string | null; nick: string; kills: number; deaths: number; assists: number; adr: number; hsPct: number; awpKills: number | null; rifleKills: number | null; pistolKills: number | null; utilityDamage: number | null; clutchesWon: number | null; firstKills: number | null }; roster: Roster }) {
  const toast = useToast(); const router = useRouter();
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false);
  const [v, setV] = useState({ ...stat, reason: '' });
  const n = (x: string) => (x === '' ? null : Number(x));
  const save = async () => {
    setBusy(true);
    try {
      await adminAct('stats.correct', { statId: stat.id, reason: v.reason, patch: { playerId: v.playerId, isSubstitute: !v.playerId, kills: v.kills, deaths: v.deaths, assists: v.assists, adr: v.adr, hsPct: v.hsPct, awpKills: v.awpKills, rifleKills: v.rifleKills, pistolKills: v.pistolKills, utilityDamage: v.utilityDamage, clutchesWon: v.clutchesWon, firstKills: v.firstKills } });
      toast('ok', 'Виправлено'); setOpen(false); router.refresh();
    } catch (e) { toast('error', (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <>
      <button onClick={() => setOpen(true)} className="text-xs text-violet hover:underline">edit</button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Correct ${stat.nick}`} footer={<><Button variant="quiet" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={busy || !v.reason.trim()} onClick={save}>Save</Button></>}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Linked player" className="col-span-2"><Select value={v.playerId ?? ''} onChange={(e) => setV({ ...v, playerId: e.target.value || null })}><option value="">(substitute / not registered)</option>{roster.map((p) => <option key={p.id} value={p.id}>{p.nickname}</option>)}</Select></Field>
          {(['kills', 'deaths', 'assists', 'adr', 'hsPct', 'firstKills', 'clutchesWon', 'awpKills', 'rifleKills', 'pistolKills', 'utilityDamage'] as const).map((k) => (
            <Field key={k} label={k}><Input type="number" value={v[k] ?? ''} placeholder="—" onChange={(e) => setV({ ...v, [k]: ['kills', 'deaths', 'assists', 'adr', 'hsPct'].includes(k) ? Number(e.target.value || 0) : n(e.target.value) })} /></Field>
          ))}
          <Field label="Reason (audit log)" className="col-span-2"><Input value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} required /></Field>
        </div>
      </Modal>
    </>
  );
}
