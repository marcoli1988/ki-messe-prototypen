/* Test-Parameter aus der URL (siehe README) */
import type { CardType } from '../data/types.ts';
import type { ForceType, Mode } from './session.ts';

export interface Params {
  seed: number | null;
  mode: Mode | null;
  forceType: ForceType | null;
  time: number | null;
  end: boolean;
  fast: boolean;
  /** Messe-Betrieb: keine Links aus dem Spiel heraus */
  kiosk: boolean;
}

const TYPES: ForceType[] = ['standard', 'risk', 'rush', 'boss', 'trick', 'gold', 'consequence'];

export function parseParams(search: string): Params {
  const q = new URLSearchParams(search);
  const num = (k: string): number | null => {
    const v = q.get(k);
    if (v === null || v.trim() === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const t = q.get('type') as ForceType | null;
  const m = q.get('mode');
  const time = num('time');
  return {
    seed: num('seed'),
    mode: m === 'sudden' ? 'sudden' : m === 'classic' ? 'classic' : null,
    forceType: t && TYPES.includes(t) ? (t as CardType | 'consequence') : null,
    time: time !== null && time > 0 ? Math.min(time, 9999) : null,
    end: q.get('end') === '1',
    fast: q.get('fast') === '1',
    kiosk: q.get('kiosk') === '1',
  };
}
