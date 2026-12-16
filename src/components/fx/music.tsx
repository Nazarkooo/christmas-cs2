'use client';
// Christmas soundtrack. On by default at a low volume: browsers only allow sound after the visitor's first
// click/tap/key press, so playback starts then. The toggle and volume are remembered per browser.
// Default soundtrack: only "Щедрик" (Leontovych), played live with Web Audio. Admins may still add their own licensed tracks.
import { Music, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Track } from '@/lib/tracks';
import { useI18n } from '../providers';
import { cx } from '../ui/basic';

// ---- "Щедрик" (M. Leontovych, 1916 — public domain), played live with Web Audio ----
// The famous 3/4 four-note ostinato with a descending bass, a lifted middle phrase and a high bell layer.
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
type Ev = { at: number; m: number; len: number; v: 'bell' | 'high' | 'bass' };
const OST = (base: [number, number, number, number]) => [[base[0], 1], [base[1], 0.5], [base[2], 0.5], [base[3], 1]] as [number, number][];
function score(): { ev: Ev[]; beats: number } {
  const ev: Ev[] = []; let t = 0;
  const bar = (notes: [number, number][], extra?: (t0: number) => void) => { const t0 = t; for (const [m, d] of notes) { ev.push({ at: t, m, len: d, v: 'bell' }); t += d; } extra?.(t0); };
  const low = [67, 65, 63, 62]; // G F E♭ D — the descending line under the ostinato
  for (let i = 0; i < 4; i++) bar(OST([70, 69, 70, 67]));
  for (let i = 0; i < 4; i++) bar(OST([70, 69, 70, 67]), (t0) => ev.push({ at: t0, m: low[i] - 24, len: 3, v: 'bass' }));
  for (let i = 0; i < 4; i++) bar(OST([74, 72, 74, 70]), (t0) => ev.push({ at: t0, m: low[i] - 24, len: 3, v: 'bass' }));
  for (let i = 0; i < 4; i++) bar(OST([70, 69, 70, 67]), (t0) => { ev.push({ at: t0, m: low[i] - 24, len: 3, v: 'bass' }); ev.push({ at: t0, m: [82, 81, 82, 79][i % 4], len: 3, v: 'high' }); });
  for (let i = 0; i < 2; i++) bar(OST([70, 69, 70, 67]));
  ev.push({ at: t, m: 43, len: 6, v: 'bass' }); t += 6; // breath before the loop
  return { ev, beats: t };
}
const SCORE = score();
class Synth {
  ctx = new AudioContext(); gain = this.ctx.createGain(); wet = this.ctx.createGain(); timer: number | null = null; i = 0; loopStart = 0; beat = 0.36;
  constructor() {
    // small hall: generated impulse response
    const len = this.ctx.sampleRate * 2.6, ir = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let k = 0; k < len; k++) d[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / len, 3); }
    const rev = this.ctx.createConvolver(); rev.buffer = ir;
    this.wet.gain.value = 0.32; this.gain.connect(this.ctx.destination); this.gain.connect(rev); rev.connect(this.wet); this.wet.connect(this.ctx.destination);
  }
  voice(e: Ev, t: number) {
    const f = hz(e.m), out = this.ctx.createGain(); out.connect(this.gain);
    const partials: [number, number][] = e.v === 'bass' ? [[1, 0.5], [2, 0.12]] : e.v === 'high' ? [[1, 0.06], [3.01, 0.02]] : [[1, 0.2], [2.0, 0.07], [3.01, 0.035], [4.2, 0.015]];
    const dur = e.v === 'bass' ? e.len * this.beat + 0.6 : e.v === 'high' ? 2.4 : 1.6;
    for (const [mul, amp] of partials) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = e.v === 'bass' ? 'triangle' : 'sine'; o.frequency.value = f * mul;
      if (e.v === 'bass') { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(amp, t + 0.25); g.gain.setTargetAtTime(0.0001, t + e.len * this.beat * 0.8, 0.3); }
      else { g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur / (mul > 1 ? mul * 0.6 : 1)); }
      o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.1);
    }
  }
  tick = () => {
    const ahead = this.ctx.currentTime + 0.5;
    for (;;) {
      const e = SCORE.ev[this.i], at = this.loopStart + e.at * this.beat;
      if (at > ahead) break;
      this.voice(e, at);
      this.i++;
      if (this.i >= SCORE.ev.length) { this.i = 0; this.loopStart += SCORE.beats * this.beat; }
    }
  };
  async start(v: number) { await this.ctx.resume(); this.setVolume(v); if (this.timer == null) { this.i = 0; this.loopStart = this.ctx.currentTime + 0.15; this.timer = window.setInterval(this.tick, 120); } }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; this.ctx.suspend(); }
  setVolume(v: number) { this.gain.gain.value = v; }
}

type Pref = { on: boolean; vol: number };
const KEY = 'appex-music-v2';
const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

type Ctx = { on: boolean; vol: number; title: string | null; toggle: () => void; setVol: (v: number) => void; next: () => void; enabled: boolean };
const MusicCtx = createContext<Ctx>({ on: false, vol: 0.15, title: null, toggle: () => undefined, setVol: () => undefined, next: () => undefined, enabled: false });
export const useMusic = () => useContext(MusicCtx);

export function MusicProvider({ enabled, tracks: custom, defaultOn, defaultVolume, children }: { enabled: boolean; tracks: { title: string; url: string }[]; defaultOn: boolean; defaultVolume: number; children: ReactNode }) {
  const [pref, setPref] = useState<Pref>({ on: defaultOn, vol: defaultVolume });
  const [playing, setPlaying] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const synth = useRef<Synth | null>(null);
  const queue = useRef<Track[]>([]);
  const pos = useRef(0);
  const failures = useRef(0);
  const prefRef = useRef(pref);
  prefRef.current = pref;

  useEffect(() => {
    try { const saved = JSON.parse(localStorage.getItem(KEY) || 'null'); if (saved) setPref({ on: !!saved.on, vol: Number(saved.vol) || defaultVolume }); } catch { /* storage unavailable */ }
  }, [defaultVolume]);
  const save = (p: Pref) => { setPref(p); try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* ignore */ } };

  const playTrack = useCallback(async (i: number, src = 0): Promise<void> => {
    const list = queue.current;
    if (!list.length) return;
    const track = list[i % list.length];
    if (src >= track.sources.length) {
      failures.current++;
      if (failures.current >= list.length) { // nothing playable: soft synth fallback
        synth.current ||= new Synth(); await synth.current.start(prefRef.current.vol * 0.6); setTitle('Щедрик — М. Леонтович'); setPlaying(true); return;
      }
      pos.current = i + 1; return playTrack(pos.current);
    }
    const a = (audio.current ||= new Audio());
    a.preload = 'auto';
    a.volume = prefRef.current.vol;
    a.src = track.sources[src];
    a.onended = () => { failures.current = 0; pos.current = i + 1; playTrack(pos.current); };
    a.onerror = () => { playTrack(i, src + 1); };
    try { await a.play(); setTitle(track.title); setPlaying(true); failures.current = 0; } catch (e) {
      if ((e as DOMException).name === 'NotAllowedError') { setPlaying(false); return; } // waits for a user gesture
      return playTrack(i, src + 1);
    }
  }, []);

  const start = useCallback(() => {
    if (!queue.current.length) {
      if (!custom.length) { // default: Shchedryk only
        synth.current ||= new Synth(); synth.current.start(prefRef.current.vol * 0.6).then(() => { setTitle('Щедрик — М. Леонтович'); setPlaying(true); }).catch(() => undefined); return;
      }
      queue.current = shuffle(custom.map((t) => ({ title: t.title, sources: [t.url] })));
      pos.current = 0;
    }
    if (audio.current?.src && audio.current.paused && !synth.current) { audio.current.volume = prefRef.current.vol; audio.current.play().then(() => setPlaying(true)).catch(() => undefined); return; }
    if (synth.current) { synth.current.start(prefRef.current.vol * 0.6); setPlaying(true); return; }
    playTrack(pos.current);
  }, [custom, playTrack]);
  const stop = useCallback(() => { audio.current?.pause(); synth.current?.stop(); setPlaying(false); }, []);

  // Default on: start at the visitor's first interaction (browsers block sound before it).
  useEffect(() => {
    if (!enabled || !pref.on || playing) return;
    const go = () => { remove(); start(); };
    const remove = () => ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.removeEventListener(ev, go));
    ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, go, { once: true, passive: true }));
    return remove;
  }, [enabled, pref.on, playing, start]);
  useEffect(() => () => stop(), [stop]);

  const toggle = () => { if (playing) { stop(); save({ ...pref, on: false }); } else { save({ ...pref, on: true }); start(); } };
  const setVol = (v: number) => { save({ ...pref, vol: v }); if (audio.current) audio.current.volume = v; synth.current?.setVolume(v * 0.6); };
  const next = () => { if (synth.current) return; audio.current?.pause(); pos.current += 1; save({ ...pref, on: true }); playTrack(pos.current); };

  return <MusicCtx.Provider value={{ on: playing, vol: pref.vol, title, toggle, setVol, next, enabled }}>{children}</MusicCtx.Provider>;
}

export function MusicControl() {
  const { t } = useI18n();
  const m = useMusic();
  const [open, setOpen] = useState(false);
  if (!m.enabled) return null;
  return (
    <div className="relative" onMouseLeave={() => setOpen(false)}>
      <button onClick={m.toggle} onFocus={() => setOpen(true)} onMouseEnter={() => setOpen(true)} aria-pressed={m.on} aria-label={m.on ? t.music.on : t.music.off}
        className={cx('grid size-9 place-items-center rounded-[10px] transition-colors', m.on ? 'bg-violet/15 text-violet' : 'text-mute hover:bg-white/5 hover:text-snow')}>
        {m.on ? <Volume2 className="size-[18px]" /> : <VolumeX className="size-[18px]" />}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 pt-2">
          <div className="panel w-64 space-y-2.5 px-3 py-3">
            <div className="flex items-center gap-2 text-xs">
              <Music className="size-3.5 shrink-0 text-violet" />
              <span className="min-w-0 flex-1 truncate text-mute">{m.on && m.title ? m.title : m.on ? '…' : t.music.off}</span>
              {m.on && !m.title?.startsWith('Щедрик') && <button onClick={m.next} className="rounded p-1 text-mute hover:text-snow" aria-label="Next track"><SkipForward className="size-3.5" /></button>}
            </div>
            <label className="sr-only" htmlFor="vol">{t.music.volume}</label>
            <input id="vol" type="range" min={0} max={1} step={0.05} value={m.vol} onChange={(e) => m.setVol(Number(e.target.value))} className="w-full accent-[#a274ff]" />
          </div>
        </div>
      )}
    </div>
  );
}
