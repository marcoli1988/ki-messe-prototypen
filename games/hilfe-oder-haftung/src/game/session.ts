/*
 * Spielrunde als reine Logik (ohne DOM/Animation) – headless testbar.
 * Die UI ruft next() → answer()/acknowledge() und tick(dt) im Takt auf.
 * Prototyp – Inhalte sind Entwürfe und müssen fachlich (Compliance/Legal) geprüft werden.
 */
import type { Answer, CardData, CardType, Chapter, ConsequenceCard } from '../data/types.ts';
import { CHAPTER_KEYS } from '../data/types.ts';
import { RULES } from './config.ts';
import { Deck } from './deck.ts';
import { createRng, type Rng } from './rng.ts';
import { comboMultiplier, isFlow, pointsFor, timeDeltaFor } from './scoring.ts';

export type Mode = 'classic' | 'sudden';
export type ForceType = CardType | 'consequence';
export type EndReason = 'time' | 'strikes' | 'cap';

export interface SessionOptions {
  mode: Mode;
  seed: number;
  startTime?: number;
  maxDuration?: number;
  forceType?: ForceType | null;
}

export type Active =
  | { kind: 'card'; card: CardData; resolved: boolean; rushLeft: number | null; rushTotal: number | null; revealed: boolean }
  | { kind: 'consequence'; card: ConsequenceCard; resolved: boolean };

export interface AnswerResult {
  card: CardData;
  choice: Answer | null; // null = Eilkarte abgelaufen
  correct: boolean;
  points: number;
  timeDelta: number;
  multiplier: number;
  streak: number;
  flowStarted: boolean;
  flowBroken: boolean;
  strikes: number;
  consequenceScheduled: boolean;
  ended: boolean;
}

export interface ConsequenceResult {
  card: ConsequenceCard;
  timeDelta: number;
  points: number;
  ended: boolean;
}

export interface Mistake {
  card: CardData;
  choice: Answer | null;
}

export interface Liability {
  id: string;
  title: string;
  text: string;
  chapter: Chapter;
}

export interface RoundSummary {
  mode: Mode;
  score: number;
  answered: number;
  correct: number;
  accuracy: number; // 0..1
  bestStreak: number;
  flowTime: number; // s
  duration: number; // s
  endReason: EndReason;
  chapters: Record<Chapter, { ok: number; n: number }>;
  mistakes: Mistake[];
  liabilities: Liability[];
  jokerUsed: boolean;
}

export class GameSession {
  readonly mode: Mode;
  readonly rng: Rng;
  readonly deck: Deck;
  readonly maxDuration: number;
  readonly forceType: ForceType | null;
  private readonly consequencePool: CardData[];

  timeLeft: number;
  elapsed = 0;
  score = 0;
  streak = 0;
  bestStreak = 0;
  flow = false;
  flowTime = 0;
  strikes = 0;
  jokerUsed = false;
  answered = 0;
  correctCount = 0;
  ended = false;
  endReason: EndReason | null = null;
  current: Active | null = null;
  chapters: Record<Chapter, { ok: number; n: number }>;
  mistakes: Mistake[] = [];
  liabilities: Liability[] = [];
  pending: { card: ConsequenceCard; dueAt: number }[] = [];
  /** Bereits gesehene Sonderkarten-Typen (für Tooltips / Eil-Bonus) */
  readonly seenTypes = new Set<string>();

  constructor(cards: CardData[], opts: SessionOptions) {
    this.mode = opts.mode;
    this.rng = createRng(opts.seed);
    this.forceType = opts.forceType ?? null;
    const deckForce = this.forceType && this.forceType !== 'consequence' ? this.forceType : null;
    this.deck = new Deck(cards, this.rng, { forceType: deckForce });
    this.timeLeft = opts.startTime ?? RULES.startTime;
    this.maxDuration = Math.max(opts.maxDuration ?? RULES.maxDuration, this.timeLeft);
    this.chapters = Object.fromEntries(CHAPTER_KEYS.map((k) => [k, { ok: 0, n: 0 }])) as GameSession['chapters'];
    this.consequencePool = cards.filter((c) => c.consequenceText);
    // ?type=consequence → gleich als zweite Karte eine Konsequenz einplanen
    if (this.forceType === 'consequence' && this.consequencePool.length) {
      this.schedule(this.rng.pick(this.consequencePool), 1);
    }
  }

  /** Angezeigte Restzeit (Klassik), berücksichtigt die Höchstdauer */
  get displayTime(): number {
    const cap = this.maxDuration - this.elapsed;
    return Math.max(0, this.mode === 'classic' ? Math.min(this.timeLeft, cap) : cap);
  }

  get multiplier(): number {
    return comboMultiplier(this.streak);
  }

  /** Nächste Karte (Konsequenz hat Vorrang, wenn fällig) */
  next(): Active {
    if (this.ended) throw new Error('Runde ist beendet');
    const due = this.pending.findIndex((p) => p.dueAt <= this.deck.drawnCount);
    if (due >= 0) {
      const [p] = this.pending.splice(due, 1);
      this.current = { kind: 'consequence', card: p.card, resolved: false };
      return this.current;
    }
    const card = this.deck.draw();
    let rushTotal: number | null = null;
    if (card.type === 'rush') {
      rushTotal = card.timeLimit ?? RULES.rushLimit;
      if (!this.seenTypes.has('rush')) rushTotal += RULES.rushFirstBonus;
    }
    this.seenTypes.add(card.type);
    this.current = { kind: 'card', card, resolved: false, rushLeft: rushTotal, rushTotal, revealed: false };
    return this.current;
  }

  /** Antwort auf die aktuelle Karte. Gibt null zurück, wenn gerade nicht entschieden werden darf. */
  answer(choice: Answer | null): AnswerResult | null {
    const cur = this.current;
    if (this.ended || !cur || cur.kind !== 'card' || cur.resolved) return null;
    cur.resolved = true;
    const card = cur.card;
    const correct = choice !== null && choice === card.answer;
    const ch = this.chapters[card.chapter];
    ch.n++;
    this.answered++;
    let points = 0;
    let timeDelta = 0;
    let flowStarted = false;
    let flowBroken = false;
    let consequenceScheduled = false;

    if (correct) {
      ch.ok++;
      this.correctCount++;
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      if (!this.flow && isFlow(this.streak)) { this.flow = true; flowStarted = true; }
      points = pointsFor(card, this.streak, this.flow);
      this.score += points;
      if (this.mode === 'classic') timeDelta = timeDeltaFor(card, true);
    } else {
      flowBroken = this.flow;
      this.flow = false;
      this.streak = 0;
      this.mistakes.push({ card, choice });
      if (this.mode === 'classic') timeDelta = timeDeltaFor(card, false);
      else this.strikes++;
      // Konsequenz nur, wenn etwas „durchgewunken“ wurde (bzw. bei Risikokarten jede falsche Antwort)
      const wavedThrough = card.type === 'risk' ? choice !== null : choice === 'hilfe';
      if (card.consequenceText && wavedThrough) {
        const fast = this.forceType === 'consequence';
        this.schedule(card, fast ? this.rng.int(1, 2) : this.rng.int(RULES.consequenceMin, RULES.consequenceMax));
        consequenceScheduled = true;
      }
    }
    this.timeLeft += timeDelta;
    this.checkEnd();
    return {
      card, choice, correct, points, timeDelta,
      multiplier: comboMultiplier(this.streak),
      streak: this.streak,
      flowStarted, flowBroken,
      strikes: this.strikes,
      consequenceScheduled,
      ended: this.ended,
    };
  }

  /** Konsequenz-Karte bestätigen (Antippen = verstanden) */
  acknowledge(): ConsequenceResult | null {
    const cur = this.current;
    if (this.ended || !cur || cur.kind !== 'consequence' || cur.resolved) return null;
    cur.resolved = true;
    const c = cur.card;
    this.liabilities.push({ id: c.consequenceOf, title: c.title, text: c.text, chapter: c.chapter });
    let timeDelta = 0;
    let points = 0;
    if (this.mode === 'classic') {
      timeDelta = RULES.timeConsequence;
      this.timeLeft += timeDelta;
    } else {
      points = Math.max(RULES.suddenConsequencePoints, -this.score);
      this.score += points;
    }
    this.checkEnd();
    return { card: c, timeDelta, points, ended: this.ended };
  }

  /** Joker „Rechtsabteilung fragen“ – 1× pro Runde */
  useJoker(): { hint: string; timeDelta: number; points: number } | null {
    const cur = this.current;
    if (this.ended || this.jokerUsed || !cur || cur.kind !== 'card' || cur.resolved) return null;
    this.jokerUsed = true;
    const card = cur.card;
    let timeDelta = 0;
    let points = 0;
    if (this.mode === 'classic') {
      timeDelta = RULES.timeJoker;
      this.timeLeft += timeDelta;
    } else {
      points = Math.max(RULES.suddenJokerPoints, -this.score);
      this.score += points;
    }
    const hint = card.hint ?? (card.source ? `Schau mal in: ${card.source}` : card.explain);
    this.checkEnd();
    return { hint, timeDelta, points };
  }

  /** Trickkarte aufgedeckt (nur Statistik) */
  reveal(): void {
    if (this.current?.kind === 'card') this.current.revealed = true;
  }

  /**
   * Zeit fortschreiben. Gibt ggf. das Ergebnis einer abgelaufenen Eilkarte zurück.
   * Die Session selbst pausiert nie; die UI ruft tick() während der Fehler-Erklärung nicht auf (Uhr steht).
   */
  tick(dt: number): { rushTimeout: AnswerResult | null; ended: boolean } {
    if (this.ended || dt <= 0) return { rushTimeout: null, ended: this.ended };
    this.elapsed += dt;
    if (this.flow) this.flowTime += dt;
    if (this.mode === 'classic') this.timeLeft -= dt;
    let rushTimeout: AnswerResult | null = null;
    const cur = this.current;
    if (cur && cur.kind === 'card' && !cur.resolved && cur.rushLeft !== null) {
      cur.rushLeft -= dt;
      if (cur.rushLeft <= 0) {
        cur.rushLeft = 0;
        rushTimeout = this.answer(null);
      }
    }
    this.checkEnd();
    return { rushTimeout, ended: this.ended };
  }

  /** Runde von außen beenden (z. B. Abbruch) */
  forceEnd(reason: EndReason = 'time'): void {
    if (!this.ended) { this.ended = true; this.endReason = reason; }
  }

  summary(): RoundSummary {
    return {
      mode: this.mode,
      score: this.score,
      answered: this.answered,
      correct: this.correctCount,
      accuracy: this.answered ? this.correctCount / this.answered : 0,
      bestStreak: this.bestStreak,
      flowTime: this.flowTime,
      duration: this.elapsed,
      endReason: this.endReason ?? 'time',
      chapters: structuredCloneSafe(this.chapters),
      mistakes: this.mistakes.slice(),
      liabilities: this.liabilities.slice(),
      jokerUsed: this.jokerUsed,
    };
  }

  private schedule(card: CardData, delay: number): void {
    if (this.pending.some((p) => p.card.consequenceOf === card.id)) return;
    if (this.liabilities.some((l) => l.id === card.id)) return;
    this.pending.push({
      dueAt: this.deck.drawnCount + delay,
      card: {
        id: `${card.id}--folge`,
        type: 'consequence',
        consequenceOf: card.id,
        title: card.consequenceTitle ?? 'Haftungsfall',
        text: card.consequenceText ?? '',
        chapter: card.chapter,
        base: card,
      },
    });
  }

  private checkEnd(): void {
    if (this.ended) return;
    if (this.mode === 'sudden' && this.strikes >= RULES.suddenStrikes) {
      this.ended = true; this.endReason = 'strikes';
    } else if (this.elapsed >= this.maxDuration) {
      this.ended = true; this.endReason = 'cap';
    } else if (this.mode === 'classic' && this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.ended = true; this.endReason = 'time';
    }
  }
}

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
