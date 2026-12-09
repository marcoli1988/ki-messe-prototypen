/* Zentrale Spielregeln – hier lassen sich Balancing-Werte anpassen. */
import type { CardType } from '../data/types.ts';

export const RULES = {
  /** Startzeit im Klassik-Modus (s) */
  startTime: 60,
  /** Harte Obergrenze der Rundendauer (s) – Messe-Durchsatz */
  maxDuration: 150,
  /** Zeitgutschrift bei richtiger Antwort (s) */
  timeCorrect: 1,
  timeCorrectRisk: 1.5,
  timeCorrectGold: 3,
  /** Zeitabzug (s) */
  timeWrong: -2,
  timeConsequence: -5,
  timeJoker: -5,
  /** Sudden Death: Punktabzug statt Zeitabzug */
  suddenStrikes: 3,
  suddenConsequencePoints: -300,
  suddenJokerPoints: -150,
  /** Eilkarte: Standard-Zeitlimit (s); beim ersten Auftauchen gibt es Bonus für den Tooltip */
  rushLimit: 3,
  rushFirstBonus: 1.5,
  /** Flow ab so vielen richtigen Antworten in Folge */
  flowAt: 5,
  flowMultiplier: 2,
  /** Combo-Multiplikator: +1 je 3 in Folge, max. ×4 */
  comboStep: 3,
  comboMax: 4,
  /** Konsequenz-Karte erscheint nach 4–8 weiteren Karten */
  consequenceMin: 4,
  consequenceMax: 8,
};

/** Grundpunkte je Kartentyp (+25 je Schwierigkeitsstufe über 1) */
export const BASE_POINTS: Record<CardType, number> = {
  standard: 100,
  risk: 150,
  rush: 150,
  boss: 250,
  trick: 200,
  gold: 100,
};
/**
 * Ränge auf dem Endscreen (ab Punktzahl). Kalibriert an einer Simulation mit 1500 Runden je Spielertyp
 * (Median Klassik: Neuling ~750, Durchschnitt ~1650, gut ~3900, sehr gut ~8800, Experte ~18400) –
 * die Spielertypen sind Annahmen; nach den ersten echten Runden nachjustieren.
 */
export const RANKS: [number, string][] = [
  [0, 'KI-Neuling'],
  [600, 'KI-Anwender:in'],
  [2000, 'Compliance-Kenner:in'],
  [5000, 'Compliance-Profi'],
  [10000, 'KI-Beauftragte:r'],
  [18000, 'Compliance-Legende'],
];
export const GOLD_FACTOR = 3;
export const DIFFICULTY_BONUS = 25;
