'use client';
// Client-side express slip (kept in localStorage). One leg per match: adding another event from the same match replaces it.
import { useSyncExternalStore } from 'react';

export type SlipLeg = { key: string; matchId: string; market: 'MATCH_WINNER' | 'EXACT_SCORE' | 'MAP_WINNER' | 'PROP'; mapOrder?: number; propId?: string; selection: string; odds: number; title: string; pick: string };
const KEY = 'appex-express-v1';
let legs: SlipLeg[] = [];
let loaded = false;
const subs = new Set<() => void>();
const load = () => { if (loaded || typeof window === 'undefined') return; loaded = true; try { legs = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { legs = []; } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(legs)); } catch { /* ignore */ } subs.forEach((f) => f()); };

export const slip = {
  add(leg: SlipLeg): 'added' | 'replaced' | 'full' {
    load();
    const same = legs.findIndex((l) => l.matchId === leg.matchId);
    if (same >= 0) { legs = legs.map((l, i) => (i === same ? leg : l)); save(); return 'replaced'; }
    if (legs.length >= 6) return 'full';
    legs = [...legs, leg]; save(); return 'added';
  },
  remove(key: string) { load(); legs = legs.filter((l) => l.key !== key); save(); },
  clear() { legs = []; save(); },
};
const EMPTY: SlipLeg[] = [];
export function useSlip() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => { load(); return legs; }, () => EMPTY);
}
