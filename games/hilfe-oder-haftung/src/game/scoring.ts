/* Punkte- und Zeitberechnung – reine Funktionen (headless testbar). */
import type { CardData } from '../data/types.ts';
import { BASE_POINTS, DIFFICULTY_BONUS, GOLD_FACTOR, RULES } from './config.ts';

/** Combo-Multiplikator bei aktueller Serie (Serie inkl. der gerade richtigen Antwort) */
export function comboMultiplier(streak: number): number {
  return Math.min(RULES.comboMax, 1 + Math.floor(Math.max(0, streak) / RULES.comboStep));
}

export function isFlow(streak: number): boolean {
  return streak >= RULES.flowAt;
}

/** Punkte für eine richtige Antwort */
export function pointsFor(card: CardData, streak: number, flow: boolean): number {
  const base = BASE_POINTS[card.type] + (card.difficulty - 1) * DIFFICULTY_BONUS;
  const gold = card.type === 'gold' ? GOLD_FACTOR : 1;
  return base * comboMultiplier(streak) * (flow ? RULES.flowMultiplier : 1) * gold;
}

/** Zeitänderung (s) im Klassik-Modus */
export function timeDeltaFor(card: CardData, correct: boolean): number {
  if (!correct) return RULES.timeWrong;
  if (card.type === 'gold') return RULES.timeCorrectGold;
  if (card.type === 'risk') return RULES.timeCorrectRisk;
  return RULES.timeCorrect;
}
