/* Zentrale Spielregeln – hier lassen sich Balancing-Werte anpassen. */
import type { Choice } from '../data/types.ts';

export const RULES = {
  /** Dauer einer Schicht (s) */
  shiftTime: 90,
  /** Startwerte der beiden Anzeigen (0–100) */
  startCompliance: 60,
  startProductivity: 60,
  /** Geduld je Anfrage (s): startet hoch, sinkt mit jeder Anfrage bis zum Minimum */
  patienceStart: 12,
  patienceStep: 0.3,
  patienceMin: 8,
  /** Eilanfrage: kurze Geduld, Zusatzpunkte */
  rushPatience: 6,
  rushPoints: 50,
  rushChance: 0.22,
  rushFrom: 4,
  /** Anfragen der Geschäftsführung: ab dieser Position, Punkte ×2, Wirkung auf die Anzeigen ×1,5 */
  bossFrom: 3,
  bossPoints: 2,
  bossEffect: 1.5,
  /** Tempo-Bonus: bis zu so viele Punkte für eine sofortige richtige Antwort */
  speedBonus: 50,
  /** Serien-Multiplikator: +1 je 3 richtige in Folge, max. ×4 */
  comboStep: 3,
  comboMax: 4,
  /** Balance: beide Anzeigen mindestens so hoch → Punkte ×2 */
  balanceAt: 70,
  balanceMultiplier: 2,
  /** Warnung, wenn eine Anzeige darunter fällt */
  dangerAt: 25,
  /** Bonus am Schichtende je Punkt Compliance + Produktivität (nur wenn die Schicht durchgehalten wurde) */
  endBonusPerPoint: 5,
  /** Ereignisse: Quartalsbericht (Produktivität) und Stichprobe der Aufsicht (Compliance) */
  quarterAt: 30,
  quarterNeed: 50,
  quarterPoints: 200,
  auditAt: 60,
  auditNeed: 50,
  auditPoints: 300,
};

/**
 * Wirkung je nach bester Antwort (äußerer Schlüssel) und gewählter Antwort:
 * [Compliance, Produktivität, Grundpunkte]. Aus dem ersten Prototyp übernommen.
 */
export const EFFECTS: Record<Choice, Record<Choice, readonly [number, number, number]>> = {
  F: { F: [0, 12, 100], A: [0, 3, 40], V: [0, -15, 0] },
  A: { F: [-20, 10, 0], A: [5, 10, 100], V: [0, -12, 30] },
  V: { F: [-35, 5, 0], A: [-20, 5, 0], V: [8, 0, 100] },
};

/** Ränge auf dem Endscreen (ab Punktzahl) – an einer Simulation kalibriert (tests/logic.test.mjs), nach echten Runden nachjustieren */
export const RANKS: [number, string][] = [
  [0, 'KI-Neuling'],
  [800, 'KI-Lotse'],
  [2200, 'Governance-Talent'],
  [5000, 'Compliance-Profi'],
  [10000, 'KI-Beauftragte:r des Jahres'],
  [16000, 'Governance-Legende'],
];
