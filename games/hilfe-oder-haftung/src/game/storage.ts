/* Persistenz nur lokal (localStorage): Bestenliste, Bestwert, Ton an/aus. Keine Netzwerkaufrufe. */
import type { Mode } from './session.ts';

export interface LbEntry {
  name: string;
  score: number;
  acc: number; // Trefferquote in %
  ts: number;
}

const PREFIX = 'lec_hoh_pro_';
export const NAME_MAX = 12;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* Speicher voll oder gesperrt – ignorieren */
  }
}

/** Name bereinigen: Steuerzeichen raus, max. 12 Zeichen */
export function cleanName(name: string): string {
  return Array.from(name.replace(/[\u0000-\u001f\u007f<>]/g, '').trim()).slice(0, NAME_MAX).join('');
}

export function getLeaderboard(mode: Mode): LbEntry[] {
  const lb = read<LbEntry[]>(`lb_${mode}`, []);
  return Array.isArray(lb) ? lb.filter((e) => e && typeof e.score === 'number' && typeof e.name === 'string') : [];
}

/** Trägt ein und gibt den Rang (0-basiert) zurück */
export function addToLeaderboard(mode: Mode, name: string, score: number, acc: number): { rank: number; list: LbEntry[] } {
  const list = getLeaderboard(mode);
  const entry: LbEntry = { name: cleanName(name) || 'Anonym', score: Math.round(score), acc: Math.round(acc), ts: Date.now() };
  list.push(entry);
  list.sort((a, b) => b.score - a.score || a.ts - b.ts);
  const trimmed = list.slice(0, 50);
  write(`lb_${mode}`, trimmed);
  return { rank: trimmed.indexOf(entry), list: trimmed };
}

export function getBest(mode: Mode): number {
  const v = read<number>(`best_${mode}`, 0);
  return typeof v === 'number' ? v : 0;
}

/** Speichert den Bestwert; true = neuer Rekord */
export function submitBest(mode: Mode, score: number): boolean {
  const best = getBest(mode);
  if (score > best) {
    write(`best_${mode}`, score);
    return best > 0 || score > 0;
  }
  return false;
}

export function getMuted(): boolean {
  return read<boolean>('muted', false) === true;
}

export function setMuted(m: boolean): void {
  write('muted', m);
}
