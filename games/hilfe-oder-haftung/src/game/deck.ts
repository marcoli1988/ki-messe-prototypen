/*
 * Deck-Builder: zieht Karten nach und nach (nicht vorab gemischt), damit
 *  – die Schwierigkeit mit der Zeit steigt,
 *  – Kartentypen gut verteilt sind (keine zwei Sonderkarten direkt nacheinander),
 *  – die Runde mit einer Aufwärmphase beginnt (WARMUP leichte Standardkarten),
 *  – anspruchsvolle Typen (Risiko, Trick) erst ab Karte 10 kommen – Einsteiger sehen sie selten, Könner regelmäßig,
 *  – Paar-Karten („Gleiches Tool, anderer Zweck“) direkt nacheinander erscheinen.
 */
import type { CardData, CardType } from '../data/types.ts';
import { weightedIndex, type Rng } from './rng.ts';

const SPECIAL: CardType[] = ['rush', 'boss', 'trick', 'gold'];

/** Grundgewicht und frühester Kartenindex je Typ */
const TYPE_RULES: Record<CardType, { weight: number; from: number }> = {
  standard: { weight: 1, from: 0 },
  risk: { weight: 0.45, from: 10 },
  rush: { weight: 0.16, from: 7 },
  boss: { weight: 0.14, from: 8 },
  trick: { weight: 0.16, from: 10 },
  gold: { weight: 0.12, from: 5 },
};

/** So viele leichte Standardkarten zum Einstieg – genug, um den ersten Flow (5 in Folge) erreichen zu können */
export const WARMUP = 5;

export interface DeckOptions {
  /** Erzwingt diesen Typ als erste Karte und macht ihn danach häufiger (?type=…) */
  forceType?: CardType | null;
}

/** Ziel-Schwierigkeit für den n-ten Kartenzug (1 → ~2,9) */
export function targetDifficulty(index: number): number {
  return 1 + Math.min(1.9, index / 14);
}

export class Deck {
  private readonly cards: CardData[];
  private readonly rng: Rng;
  private readonly forceType: CardType | null;
  private readonly followers = new Set<string>();
  private used = new Set<string>();
  private queue: CardData[] = [];
  readonly history: CardData[] = [];

  constructor(cards: CardData[], rng: Rng, opts: DeckOptions = {}) {
    if (!cards.length) throw new Error('Deck: keine Karten');
    this.cards = cards;
    this.rng = rng;
    this.forceType = opts.forceType ?? null;
    // Paar-Folgekarten nicht zufällig ziehen – sie folgen ihrer ersten Karte
    const seen = new Set<string>();
    for (const c of cards) {
      if (!c.pair) continue;
      if (seen.has(c.pair)) this.followers.add(c.id);
      else seen.add(c.pair);
    }
  }

  get drawnCount(): number {
    return this.history.length;
  }

  draw(): CardData {
    const card = this.queue.shift() ?? this.pick();
    this.used.add(card.id);
    this.history.push(card);
    if (card.pair && !this.followers.has(card.id)) {
      this.queue.push(...this.cards.filter((c) => c.pair === card.pair && c.id !== card.id && !this.used.has(c.id)));
    }
    return card;
  }

  private pick(): CardData {
    const i = this.history.length;
    let card = this.pickWith(i);
    if (!card) {
      // Pool erschöpft → neu auffüllen, die letzten 12 Karten aber nicht sofort wiederholen
      const recent = new Set(this.history.slice(-12).map((c) => c.id));
      this.used = recent;
      card = this.pickWith(i);
    }
    if (!card) {
      this.used.clear();
      card = this.pickWith(i) ?? this.rng.pick(this.cards);
    }
    return card;
  }

  private available(type: CardType): CardData[] {
    return this.cards.filter((c) => c.type === type && !this.used.has(c.id) && !this.followers.has(c.id));
  }

  private pickWith(i: number): CardData | null {
    const prev = this.history[i - 1];
    const prev2 = this.history[i - 2];
    const forced = this.forceType;

    // Erste Karte bei ?type=… erzwingen
    if (i === 0 && forced) {
      const pool = this.available(forced);
      if (pool.length) return this.rng.pick(pool);
    }

    const types = Object.keys(TYPE_RULES) as CardType[];
    const weights = types.map((t) => {
      const rule = TYPE_RULES[t];
      let w = rule.weight;
      if (t === forced) w *= 5;
      else if (i < rule.from) return 0;
      if (i < WARMUP && t !== 'standard' && t !== forced) return 0;
      if (SPECIAL.includes(t) && prev && SPECIAL.includes(prev.type)) return 0;
      if (t === 'risk' && prev?.type === 'risk' && prev2?.type === 'risk') return 0;
      if (t === 'gold' && this.history.slice(t === forced ? -2 : -8).some((c) => c.type === 'gold')) return 0;
      return this.available(t).length ? w : 0;
    });
    let ti = weightedIndex(weights, this.rng);
    if (ti < 0) {
      // Weiche Regeln zu streng → jeden verfügbaren Typ erlauben, aber nie zwei Sonderkarten in Folge
      const relaxed = types.map((t) =>
        this.available(t).length && !(SPECIAL.includes(t) && prev && SPECIAL.includes(prev.type)) ? TYPE_RULES[t].weight : 0);
      ti = weightedIndex(relaxed, this.rng);
      if (ti < 0) return null; // → Pool wird neu aufgefüllt
    }
    let pool = this.available(types[ti]);
    // Aufwärmphase: leichte Karten
    if (i < WARMUP && pool.some((c) => c.difficulty === 1)) pool = pool.filter((c) => c.difficulty === 1);
    const target = targetDifficulty(i);
    const dw = pool.map((c) => {
      let w = Math.exp(-((c.difficulty - target) ** 2) / 0.6);
      if (prev && c.chapter === prev.chapter) w *= 0.5;
      return w;
    });
    const ci = weightedIndex(dw, this.rng);
    return pool[ci < 0 ? 0 : ci];
  }
}
