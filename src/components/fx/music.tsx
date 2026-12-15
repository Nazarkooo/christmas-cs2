'use client';
// Christmas soundtrack. On by default at a low volume: browsers only allow sound after the visitor's first
// click/tap/key press, so playback starts then. The toggle and volume are remembered per browser.
// Plays a shuffled playlist of real recordings; if none can be loaded it falls back to a soft synthesized carol.
import { Music, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_TRACKS, type Track } from '@/lib/tracks';
import { useI18n } from '../providers';
import { cx } from '../ui/basic';

// ---- Fallback synth (Shchedryk ostinato), used only when no recording can play ----
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const MELODY: [number, number][] = [...Array(4).fill([[70, 1], [69, 0.5], [70, 0.5], [67, 1]]).flat(), ...Array(2).fill([[74, 1], [72, 0.5], [74, 0.5], [70, 1]]).flat(), [0, 3]] as [number, number][];
class Synth {
  ctx = new AudioContext(); gain = this.ctx.createGain(); timer: number | null = null; i = 0; next = 0;
  constructor() { this.gain.connect(this.ctx.destination); }
  bell(m: number, t: number) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = hz(m); g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    o.connect(g); g.connect(this.gain); o.start(t); o.stop(t + 1.3);
  }
  tick = () => { while (this.next < this.ctx.currentTime + 0.4) { const [m, b] = MELODY[this.i]; if (m) this.bell(m, this.next); this.next += b * 0.4; this.i = (this.i + 1) % MELODY.length; } };
  async start(v: number) { await this.ctx.resume(); this.setVolume(v); this.next = this.ctx.currentTime + 0.1; this.timer ??= window.setInterval(this.tick, 100); }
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
        synth.current ||= new Synth(); await synth.current.start(prefRef.current.vol * 0.6); setTitle('Shchedryk'); setPlaying(true); return;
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
      const list: Track[] = custom.length ? custom.map((t) => ({ title: t.title, sources: [t.url] })) : DEFAULT_TRACKS;
      queue.current = shuffle(list);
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
              {m.on && <button onClick={m.next} className="rounded p-1 text-mute hover:text-snow" aria-label="Next track"><SkipForward className="size-3.5" /></button>}
            </div>
            <label className="sr-only" htmlFor="vol">{t.music.volume}</label>
            <input id="vol" type="range" min={0} max={1} step={0.05} value={m.vol} onChange={(e) => m.setVol(Number(e.target.value))} className="w-full accent-[#a274ff]" />
          </div>
        </div>
      )}
    </div>
  );
}
