/*
 * Spiel-Logik einer Schicht am Desktop – ohne DOM, damit sie sich headless testen lässt.
 * Anders als in der Wisch-Version sind mehrere Anfragen gleichzeitig offen (Chat, E-Mail, Anruf);
 * die Geduld jeder Anfrage läuft ab Eingang. Ablauf: tick(dt) liefert neue und abgelaufene Anfragen,
 * answer(id, choice) entscheidet eine offene Anfrage. Ende per Uhr oder wenn eine Anzeige 0 erreicht.
 */
import type { App, Choice, RequestData } from '../data/types.ts';
import { EFFECTS, RULES } from './config.ts';
import { Deck, type Kind } from './deck.ts';
import type { Rng } from './rng.ts';

export type EndReason = 'time' | 'compliance' | 'productivity';
export type Verdict = 'correct' | 'partial' | 'wrong' | 'timeout';

export interface Item {
  id: number;
  req: RequestData;
  kind: Kind;
  app: App;
  /** Geduld gesamt und verbleibend (s) */
  patience: number;
  left: number;
  /** Als To-do aufs Board gelegt: neue Frist, kein Tempo-Bonus mehr */
  deferred: boolean;
}

export interface AnswerResult {
  item: Item;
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
  /** To-dos, die bei Schichtende noch auf dem Board lagen, und der Abzug dafür */
  backlog: RequestData[];
  backlogPenalty: number;
}

export interface TickResult {
  arrived: Item[];
  /** Anfragen, deren Geduld abgelaufen ist (die Person hat es einfach selbst gemacht) */
  expired: AnswerResult[];
  timeUp: boolean;
}

const clamp = (v: number): number => Math.max(0, Math.min(100, v));

export function comboFor(streak: number): number {
  return Math.min(RULES.comboMax, 1 + Math.floor(streak / RULES.comboStep));
}

export class Desk {
  compliance = RULES.startCompliance;
  productivity = RULES.startProductivity;
  points = 0;
  eventPoints = 0;
  streak = 0;
  bestStreak = 0;
  elapsed = 0;
  balanceTime = 0;
  endReason: EndReason | null = null;
  /** Offene Anfragen in der Reihenfolge ihres Eingangs */
  readonly items: Item[] = [];
  readonly shiftTime: number;
  readonly log: LogEntry[] = [];
  readonly events: ShiftEvent[] = [];
  private readonly deck: Deck;
  private readonly rng: Rng;
  private nextId = 1;
  private nextIn = 0;
  private backlog: RequestData[] = [];
  private quarterDone = false;
  private auditDone = false;

  constructor(requests: RequestData[], rng: Rng, shiftTime: number = RULES.shiftTime) {
    this.deck = new Deck(requests, rng);
    this.rng = rng;
    this.shiftTime = shiftTime;
  }

  get over(): boolean { return this.endReason !== null; }
  get timeLeft(): number { return Math.max(0, this.shiftTime - this.elapsed); }
  get progress(): number { return Math.min(1, this.elapsed / this.shiftTime); }
  get balance(): boolean { return this.compliance >= RULES.balanceAt && this.productivity >= RULES.balanceAt; }
  get combo(): number { return comboFor(this.streak); }
  get danger(): boolean { return this.compliance < RULES.dangerAt || this.productivity < RULES.dangerAt; }
  /** Punkte ohne Schlussbonus */
  get score(): number { return this.points + this.eventPoints; }
  get endBonus(): number {
    return this.endReason === 'time' ? (this.compliance + this.productivity) * RULES.endBonusPerPoint : 0;
  }
  find(id: number): Item | undefined { return this.items.find((i) => i.id === id); }
  /** Anfragen im Posteingang (ohne Board) */
  get inbox(): Item[] { return this.items.filter((i) => !i.deferred); }
  get board(): Item[] { return this.items.filter((i) => i.deferred); }
  get boardFree(): number { return RULES.boardSlots - this.board.length; }

  /** Uhr weiterlaufen lassen: Geduld aller offenen Anfragen sinkt, neue Anfragen gehen ein. */
  tick(dt: number): TickResult {
    const out: TickResult = { arrived: [], expired: [], timeUp: false };
    if (this.over || dt <= 0) return out;
    this.elapsed += dt;
    if (this.balance) this.balanceTime += dt;
    if (this.elapsed >= this.shiftTime) {
      this.elapsed = this.shiftTime;
      this.finish('time');
      out.timeUp = true;
      return out;
    }
    for (const it of this.items.slice()) {
      it.left = Math.max(0, it.left - dt);
      if (it.left > 0) continue;
      const res = this.resolve(it, null);
      out.expired.push(res);
      if (this.over) return out;
    }
    this.nextIn -= dt;
    const waiting = this.inbox.length;
    if (!waiting) this.nextIn = Math.min(this.nextIn, RULES.idleGap);
    if (this.nextIn <= 0 && waiting < RULES.maxOpen) {
      out.arrived.push(this.spawn());
      this.nextIn = RULES.arrivalStart + (RULES.arrivalEnd - RULES.arrivalStart) * this.progress;
    }
    return out;
  }

  private spawn(): Item {
    const drawn = this.deck.draw();
    let kind = drawn.kind;
    // Nie zwei Anrufe gleichzeitig
    if (kind === 'rush' && this.inbox.some((i) => i.app === 'call')) kind = 'normal';
    const first = this.nextId === 1;
    const roll = this.rng();
    const app: App = kind === 'rush' ? 'call' : kind === 'boss' ? 'mail' : first || roll < RULES.chatShare ? 'chat' : roll < RULES.chatShare + RULES.ticketShare ? 'ticket' : 'mail';
    const base = app === 'call' ? RULES.patienceCall : app === 'chat' ? RULES.patienceChat : app === 'ticket' ? RULES.patienceTicket : RULES.patienceMail;
    const patience = base * (1 - RULES.patienceShrink * this.progress);
    const item: Item = { id: this.nextId++, req: drawn.req, kind, app, patience, left: patience, deferred: false };
    this.items.push(item);
    return item;
  }

  /** Anfrage als To-do aufs Board legen: neue Frist, dafür kein Tempo-Bonus. Geht nur einmal je Anfrage und solange Platz ist. */
  defer(id: number): Item | null {
    const item = this.find(id);
    if (this.over || !item || item.deferred || this.boardFree <= 0) return null;
    item.deferred = true;
    item.patience = RULES.boardTime;
    item.left = RULES.boardTime;
    return item;
  }

  /** Entscheidung für eine offene Anfrage */
  answer(id: number, choice: Choice): AnswerResult | null {
    const item = this.find(id);
    if (this.over || !item) return null;
    return this.resolve(item, choice);
  }

  /** choice = null: Geduld abgelaufen (die Person macht es einfach selbst = Freigabe ohne Punkte) */
  private resolve(item: Item, choice: Choice | null): AnswerResult {
    this.items.splice(this.items.indexOf(item), 1);
    const { req, kind } = item;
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
      const speed = item.deferred ? 0 : Math.round(RULES.speedBonus * (item.left / item.patience));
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
      item, req, kind, choice, verdict,
      dc: this.compliance - c0, dp: this.productivity - p0,
      points, combo: this.combo, comboUp: this.combo > prevCombo, streak: this.streak,
      balance: this.balance, balanceChanged: this.balance !== wasBalance,
      end: this.endReason,
    };
  }

  /** Fälliges Ereignis (höchstens eines je Aufruf) */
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
    if (reason === 'time') this.backlog = this.board.map((i) => i.req);
    this.items.length = 0;
  }

  summary(): ShiftSummary {
    const answered = this.log.length;
    const correct = this.log.filter((l) => l.verdict === 'correct').length;
    const bonus = this.endBonus;
    const backlogPenalty = Math.min(bonus, this.backlog.length * RULES.backlogPenalty);
    return {
      score: this.points + this.eventPoints + bonus - backlogPenalty,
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
      backlog: this.backlog.slice(),
      backlogPenalty,
    };
  }
}
