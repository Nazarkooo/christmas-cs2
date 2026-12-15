'use client';
// Christmas soundtrack: an original synthesized arrangement of public-domain carols (Shchedryk / Carol of the Bells,
// Jingle Bells, We Wish You a Merry Christmas), or an admin-provided audio file. Never autoplays: it starts only after a click.
import { AnimatePresence, motion } from 'motion/react';
import { Music, Volume2, VolumeX } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../providers';
import { Button, cx } from '../ui/basic';

type N = [number, number]; // [midi, beats]; midi 0 = rest
const SHCHEDRYK: { bpm: number; root: number; notes: N[] } = {
  bpm: 150, root: 43,
  notes: [...Array(4).fill([[70, 1], [69, 0.5], [70, 0.5], [67, 1]]).flat(), ...Array(2).fill([[74, 1], [72, 0.5], [74, 0.5], [70, 1]]).flat(),
    [77, 1], [77, 0.5], [77, 0.5], [75, 1], [74, 1], [74, 0.5], [74, 0.5], [72, 1], [70, 1], [70, 0.5], [70, 0.5], [69, 1], [67, 3],
    ...Array(2).fill([[70, 1], [69, 0.5], [70, 0.5], [67, 1]]).flat(), [0, 3]] as N[],
};
const JINGLE: { bpm: number; root: number; notes: N[] } = {
  bpm: 168, root: 48,
  notes: ([[64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2], [64, 1], [67, 1], [60, 1.5], [62, 0.5], [64, 4],
    [65, 1], [65, 1], [65, 1.5], [65, 0.5], [65, 1], [64, 1], [64, 1], [64, 0.5], [64, 0.5], [64, 1], [62, 1], [62, 1], [64, 1], [62, 2], [67, 2],
    [64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2], [64, 1], [67, 1], [60, 1.5], [62, 0.5], [64, 4],
    [65, 1], [65, 1], [65, 1.5], [65, 0.5], [65, 1], [64, 1], [64, 1], [64, 0.5], [64, 0.5], [67, 1], [67, 1], [65, 1], [62, 1], [60, 4], [0, 2]] as N[]).map(([m, b]) => [m ? m + 12 : 0, b] as N),
};
const WE_WISH: { bpm: number; root: number; notes: N[] } = {
  bpm: 132, root: 43,
  notes: ([[62, 1], [67, 1], [67, 0.5], [69, 0.5], [67, 0.5], [66, 0.5], [64, 1], [64, 1], [64, 1], [69, 1], [69, 0.5], [71, 0.5], [69, 0.5], [67, 0.5], [66, 1], [62, 1], [62, 1],
    [71, 1], [71, 0.5], [72, 0.5], [71, 0.5], [69, 0.5], [67, 1], [64, 1], [62, 0.5], [62, 0.5], [64, 1], [69, 1], [66, 1], [67, 3], [0, 2]] as N[]).map(([m, b]) => [m ? m + 12 : 0, b] as N),
};
const PLAYLIST = [SHCHEDRYK, JINGLE, SHCHEDRYK, WE_WISH];

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

class CarolSynth {
  ctx: AudioContext; master: GainNode; timer: number | null = null; song = 0; idx = 0; next = 0;
  constructor() {
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;
    const delay = this.ctx.createDelay(); delay.delayTime.value = 0.28;
    const fb = this.ctx.createGain(); fb.gain.value = 0.28;
    this.master.connect(lp); lp.connect(this.ctx.destination); lp.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(this.ctx.destination);
  }
  bell(m: number, t: number, len: number) {
    for (const [mult, amp, type] of [[1, 0.22, 'sine'], [2, 0.07, 'triangle'], [3.01, 0.03, 'sine']] as const) {
      const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
      o.type = type; o.frequency.value = hz(m) * mult;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, t + Math.max(0.6, len * 2.2));
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + Math.max(0.7, len * 2.3));
    }
  }
  pad(m: number, t: number, len: number) {
    for (const off of [0, 7, 12]) {
      const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
      o.type = 'sine'; o.frequency.value = hz(m + off);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.035, t + 0.6); g.gain.linearRampToValueAtTime(0, t + len);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + len + 0.05);
    }
  }
  schedule = () => {
    while (this.next < this.ctx.currentTime + 0.4) {
      const song = PLAYLIST[this.song]; const beat = 60 / song.bpm;
      if (this.idx === 0) this.pad(song.root, this.next, song.notes.reduce((s, [, b]) => s + b, 0) * beat);
      const [m, b] = song.notes[this.idx];
      if (m) this.bell(m, this.next, b * beat);
      this.next += b * beat; this.idx++;
      if (this.idx >= song.notes.length) { this.idx = 0; this.song = (this.song + 1) % PLAYLIST.length; }
    }
  };
  async start(volume: number) {
    await this.ctx.resume(); this.setVolume(volume);
    this.next = this.ctx.currentTime + 0.1;
    if (!this.timer) this.timer = window.setInterval(this.schedule, 100);
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; this.ctx.suspend(); }
  setVolume(v: number) { this.master.gain.setTargetAtTime(v * 0.9, this.ctx.currentTime, 0.05); }
}

type Pref = { on: boolean; vol: number; asked: boolean };
const KEY = 'appex-music';
const load = (def: number): Pref => { try { return { on: false, vol: def, asked: false, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { on: false, vol: def, asked: false }; } };
const save = (p: Pref) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage unavailable */ } };

const Ctx = createContext<{ on: boolean; vol: number; toggle: () => void; setVol: (v: number) => void; enabled: boolean }>({ on: false, vol: 0.35, toggle: () => undefined, setVol: () => undefined, enabled: false });
export const useMusic = () => useContext(Ctx);

export function MusicProvider({ enabled, url, defaultVolume, children }: { enabled: boolean; url: string | null; defaultVolume: number; children: ReactNode }) {
  const { t } = useI18n();
  const [pref, setPref] = useState<Pref>({ on: false, vol: defaultVolume, asked: true });
  const [playing, setPlaying] = useState(false);
  const synth = useRef<CarolSynth | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => { const p = load(defaultVolume); setPref({ ...p, on: false }); }, [defaultVolume]);
  // Browsers block audio until a user gesture: a remembered "on" preference resumes on the first click anywhere.
  useEffect(() => {
    if (!enabled) return;
    const p = load(defaultVolume);
    if (!p.on) return;
    const resume = () => { start(p.vol); document.removeEventListener('pointerdown', resume); };
    document.addEventListener('pointerdown', resume, { once: true });
    return () => document.removeEventListener('pointerdown', resume);
  }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = useCallback(async (vol: number) => {
    try {
      if (url) {
        audio.current ||= Object.assign(new Audio(url), { loop: true });
        audio.current.volume = vol; await audio.current.play();
      } else {
        synth.current ||= new CarolSynth();
        await synth.current.start(vol);
      }
      setPlaying(true);
    } catch { setPlaying(false); }
  }, [url]);
  const stop = useCallback(() => { synth.current?.stop(); audio.current?.pause(); setPlaying(false); }, []);

  const update = (p: Partial<Pref>) => setPref((cur) => { const n = { ...cur, ...p }; save(n); return n; });
  const toggle = () => { if (playing) { stop(); update({ on: false, asked: true }); } else { start(pref.vol); update({ on: true, asked: true }); } };
  const setVol = (v: number) => { update({ vol: v }); synth.current?.setVolume(v); if (audio.current) audio.current.volume = v; };
  useEffect(() => () => stop(), [stop]);

  return (
    <Ctx.Provider value={{ on: playing, vol: pref.vol, toggle, setVol, enabled }}>
      {children}
      <AnimatePresence>
        {enabled && !pref.asked && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0, transition: { delay: 1.2 } }} exit={{ opacity: 0, y: 10 }}
            className="panel panel-frost fixed bottom-4 left-4 z-[60] flex w-[min(92vw,340px)] items-start gap-3 p-4" role="dialog" aria-label={t.music.prompt}>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-violet/15 text-violet"><Music className="size-4" /></span>
            <div className="min-w-0">
              <p className="text-sm font-semibold">{t.music.prompt}</p>
              <p className="mt-0.5 text-xs text-mute">{t.music.lead}</p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={() => { start(pref.vol); update({ on: true, asked: true }); }}>{t.music.play}</Button>
                <Button size="sm" variant="quiet" onClick={() => update({ asked: true })}>{t.music.notNow}</Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Ctx.Provider>
  );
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
          <div className="panel flex w-44 items-center gap-2 px-3 py-2.5">
            <label className="sr-only" htmlFor="vol">{t.music.volume}</label>
            <input id="vol" type="range" min={0} max={1} step={0.05} value={m.vol} onChange={(e) => m.setVol(Number(e.target.value))} className="w-full accent-[#a274ff]" />
          </div>
        </div>
      )}
    </div>
  );
}
