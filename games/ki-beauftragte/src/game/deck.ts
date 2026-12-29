/* Reihenfolge der Anfragen: gemischt, ohne Wiederholung bis der Vorrat leer ist, mit Aufwärmphase und Eilanfragen. */
import type { Choice, RequestData } from '../data/types.ts';
import { RULES } from './config.ts';
import { weightedIndex, type Rng } from './rng.ts';

export type Kind = 'normal' | 'rush' | 'boss';
export interface Drawn { req: RequestData; kind: Kind }

/** Anteil der drei Antworttypen – „Mit Auflage“ ist der häufigste Fall */
const MIX: Record<Choice, number> = { F: 0.34, A: 0.4, V: 0.26 };
const TYPES: Choice[] = ['F', 'A', 'V'];

export class Deck {
  private readonly all: RequestData[];
  private readonly rng: Rng;
  private pool: RequestData[] = [];
  private last: RequestData[] = [];
  private lastRush = false;
  private count = 0;

  constructor(requests: RequestData[], rng: Rng) {
    if (!requests.length) throw new Error('Keine Anfragen');
    this.all = requests;
    this.rng = rng;
    this.pool = rng.shuffle(requests);
  }

  draw(): Drawn {
    const i = this.count++;
    if (!this.pool.length) this.pool = this.rng.shuffle(this.all.filter((r) => !this.last.includes(r)));
    if (!this.pool.length) this.pool = this.rng.shuffle(this.all);
    const prev = this.last[this.last.length - 1];
    const prev2 = this.last[this.last.length - 2];
    const ok = (r: RequestData, strict: boolean): boolean => {
      if (r.boss && i < RULES.bossFrom) return false;
      if (!strict) return true;
      if (prev && r.who === prev.who) return false;
      // nie drei gleiche Antworten hintereinander – sonst wird die Lösung erratbar
      if (prev && prev2 && prev.best === prev2.best && r.best === prev.best) return false;
      return true;
    };
    // Die erste Anfrage ist immer eine einfache Freigabe (Aufwärmen)
    const weights = TYPES.map((t) => (i === 0 ? (t === 'F' ? 1 : 0) : MIX[t]) * (this.pool.some((r) => r.best === t && ok(r, true)) ? 1 : 0));
    const ti = weightedIndex(weights, this.rng);
    let cand = ti >= 0 ? this.pool.filter((r) => r.best === TYPES[ti] && ok(r, true)) : [];
    if (!cand.length) cand = this.pool.filter((r) => ok(r, true));
    if (!cand.length) cand = this.pool.filter((r) => ok(r, false));
    if (!cand.length) cand = this.pool;
    const req = this.rng.pick(cand);
    this.pool.splice(this.pool.indexOf(req), 1);
    this.last.push(req);
    if (this.last.length > 6) this.last.shift();
    let kind: Kind = req.boss ? 'boss' : 'normal';
    if (kind === 'normal' && i >= RULES.rushFrom && !this.lastRush && this.rng() < RULES.rushChance) kind = 'rush';
    this.lastRush = kind === 'rush';
    return { req, kind };
  }
}
