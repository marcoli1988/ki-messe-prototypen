/*
 * Spiel-Logik einer Schicht – ohne DOM, damit sie sich headless testen lässt.
 * Ablauf: next() → tick(dt) … → answer(choice | null) → takeEvent() → next() …; endet per Uhr oder wenn eine Anzeige 0 erreicht.
 */
import type { Choice, RequestData } from '../data/types.ts';
import { EFFECTS, RULES } from './config.ts';
import { Deck, type Kind } from './deck.ts';
import type { Rng } from './rng.ts';

export type EndReason = 'time' | 'compliance' | 'productivity';
export type Verdict = 'correct' | 'partial' | 'wrong' | 'timeout';

export interface Incoming {
  req: RequestData;
  kind: Kind;
  /** Geduld gesamt und verbleibend (s) */
  patience: number;
  left: number;
  index: number;
}

export interface AnswerResult {
  req: RequestData;
  kind: Kind;
  choice: Choice | null;
  verdict: Verdict;
  /** Änderung der Anzeigen (nach Begrenzung auf 0–100) */
  dc: number;
  dp: number;
  points: number;
  combo: number;
  comboUp: boolean;
  streak: number;
  /** Balance-Zustand nach der Antwort */
  balance: boolean;
  balanceChanged: boolean;
  end: EndReason | null;
}

export interface ShiftEvent {
  type: 'quarter' | 'audit';
  passed: boolean;
  points: number;
  value: number;
}

export interface LogEntry { req: RequestData; choice: Choice | null; verdict: Verdict }

export interface ShiftSummary {
  score: number;
  decisionPoints: number;
  eventPoints: number;
  bonus: number;
  compliance: number;
  productivity: number;
  answered: number;
  correct: number;
  accuracy: number;
  bestStreak: number;
  balanceTime: number;
  duration: number;
  endReason: EndReason;
  log: LogEntry[];
  events: ShiftEvent[];
}

const clamp = (v: number): number => Math.max(0, Math.min(100, v));

export function comboFor(streak: number): number {
  return Math.min(RULES.comboMax, 1 + Math.floor(streak / RULES.comboStep));
}

export class Shift {
  compliance = RULES.startCompliance;
  productivity = RULES.startProductivity;
  points = 0;
  eventPoints = 0;
  streak = 0;
  bestStreak = 0;
  elapsed = 0;
  balanceTime = 0;
  current: Incoming | null = null;
  endReason: EndReason | null = null;
  readonly shiftTime: number;
  readonly log: LogEntry[] = [];
  readonly events: ShiftEvent[] = [];
  private readonly deck: Deck;
  private drawn = 0;
  private quarterDone = false;
  private auditDone = false;

  constructor(requests: RequestData[], rng: Rng, shiftTime: number = RULES.shiftTime) {
    this.deck = new Deck(requests, rng);
    this.shiftTime = shiftTime;
  }

  get over(): boolean { return this.endReason !== null; }
  get timeLeft(): number { return Math.max(0, this.shiftTime - this.elapsed); }
  get balance(): boolean { return this.compliance >= RULES.balanceAt && this.productivity >= RULES.balanceAt; }
  get combo(): number { return comboFor(this.streak); }
  get danger(): boolean { return this.compliance < RULES.dangerAt || this.productivity < RULES.dangerAt; }
  /** Punkte ohne Schlussbonus */
  get score(): number { return this.points + this.eventPoints; }
  get endBonus(): number {
    return this.endReason === 'time' ? (this.compliance + this.productivity) * RULES.endBonusPerPoint : 0;
  }

  /** Nächste Anfrage öffnen */
  next(): Incoming | null {
    if (this.over) return null;
    const { req, kind } = this.deck.draw();
    const index = this.drawn++;
    const patience = kind === 'rush' ? RULES.rushPatience : Math.max(RULES.patienceMin, RULES.patienceStart - index * RULES.patienceStep);
    this.current = { req, kind, patience, left: patience, index };
    return this.current;
  }

  /** Uhr weiterlaufen lassen. withPatience = false: Anfrage wird gerade eingeblendet, ihre Geduld läuft noch nicht. */
  tick(dt: number, withPatience = true): { expired: boolean; timeUp: boolean } {
    if (this.over || dt <= 0) return { expired: false, timeUp: false };
    this.elapsed += dt;
    if (this.balance) this.balanceTime += dt;
    let expired = false;
    if (this.current && withPatience) {
      this.current.left = Math.max(0, this.current.left - dt);
      expired = this.current.left <= 0;
    }
    const timeUp = this.elapsed >= this.shiftTime;
    if (timeUp) { this.elapsed = this.shiftTime; this.finish('time'); }
    return { expired: expired && !timeUp, timeUp };
  }

  /** Entscheidung; null = Zeit abgelaufen (die Person macht es einfach selbst = Freigabe ohne Punkte) */
  answer(choice: Choice | null): AnswerResult | null {
    const cur = this.current;
    if (this.over || !cur) return null;
    this.current = null;
    const { req, kind } = cur;
    const effective: Choice = choice ?? 'F';
    const [rawC, rawP, base] = EFFECTS[req.best][effective];
    const k = kind === 'boss' ? RULES.bossEffect : 1;
    const verdict: Verdict = choice === null ? 'timeout' : choice === req.best ? 'correct' : base > 0 ? 'partial' : 'wrong';
    const wasBalance = this.balance;
    const prevCombo = this.combo;

    let points = 0;
    if (verdict === 'correct') {
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      const speed = Math.round(RULES.speedBonus * (cur.left / cur.patience));
      const raw = base * (kind === 'boss' ? RULES.bossPoints : 1) + (kind === 'rush' ? RULES.rushPoints : 0) + speed;
      points = Math.round(raw * this.combo * (wasBalance ? RULES.balanceMultiplier : 1));
    } else {
      this.streak = 0;
      if (verdict === 'partial') points = base;
    }
    this.points += points;

    const c0 = this.compliance;
    const p0 = this.productivity;
    this.compliance = clamp(Math.round(c0 + rawC * k));
    this.productivity = clamp(Math.round(p0 + rawP * k));
    this.log.push({ req, choice, verdict });

    if (this.compliance <= 0) this.finish('compliance');
    else if (this.productivity <= 0) this.finish('productivity');

    return {
      req, kind, choice, verdict,
      dc: this.compliance - c0, dp: this.productivity - p0,
      points, combo: this.combo, comboUp: this.combo > prevCombo, streak: this.streak,
      balance: this.balance, balanceChanged: this.balance !== wasBalance,
      end: this.endReason,
    };
  }

  /** Fälliges Ereignis zwischen zwei Anfragen (höchstens eines je Aufruf) */
  takeEvent(): ShiftEvent | null {
    if (this.over) return null;
    let ev: ShiftEvent | null = null;
    if (!this.quarterDone && this.elapsed >= RULES.quarterAt && this.shiftTime > RULES.quarterAt) {
      this.quarterDone = true;
      const passed = this.productivity >= RULES.quarterNeed;
      ev = { type: 'quarter', passed, points: passed ? RULES.quarterPoints : 0, value: this.productivity };
    } else if (!this.auditDone && this.elapsed >= RULES.auditAt && this.shiftTime > RULES.auditAt) {
      this.auditDone = true;
      const passed = this.compliance >= RULES.auditNeed;
      ev = { type: 'audit', passed, points: passed ? RULES.auditPoints : 0, value: this.compliance };
    }
    if (ev) { this.eventPoints += ev.points; this.events.push(ev); }
    return ev;
  }

  private finish(reason: EndReason): void {
    if (this.endReason) return;
    this.endReason = reason;
    this.current = null;
  }

  summary(): ShiftSummary {
    const answered = this.log.length;
    const correct = this.log.filter((l) => l.verdict === 'correct').length;
    const bonus = this.endBonus;
    return {
      score: this.points + this.eventPoints + bonus,
      decisionPoints: this.points,
      eventPoints: this.eventPoints,
      bonus,
      compliance: this.compliance,
      productivity: this.productivity,
      answered, correct,
      accuracy: answered ? correct / answered : 0,
      bestStreak: this.bestStreak,
      balanceTime: this.balanceTime,
      duration: this.elapsed,
      endReason: this.endReason ?? 'time',
      log: this.log.slice(),
      events: this.events.slice(),
    };
  }
}
