/* Zentrale Spielregeln – hier lassen sich Balancing-Werte anpassen. */
import type { CardType } from '../data/types.ts';

export const RULES = {
  /** Startzeit im Klassik-Modus (s) */
  startTime: 45,
  /** Harte Obergrenze der Rundendauer (s) – Messe-Durchsatz */
  maxDuration: 150,
  /** Zeitgutschrift bei richtiger Antwort (s) */
  timeCorrect: 1,
  timeCorrectRisk: 1.5,
  timeCorrectGold: 3,
  /** Zeitabzug (s) */
  timeWrong: -3,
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
 * (Median Klassik: Neuling ~450, Durchschnitt ~950, gut ~2300, sehr gut ~5600, Experte ~12700) –
 * die Spielertypen sind Annahmen; nach echten Messe-Runden nachjustieren.
 */
export const RANKS: [number, string][] = [
  [0, 'KI-Neuling'],
  [600, 'KI-Anwender:in'],
  [1500, 'Compliance-Kenner:in'],
  [3500, 'Compliance-Profi'],
  [8000, 'KI-Beauftragte:r'],
  [15000, 'Compliance-Legende'],
];
export const GOLD_FACTOR = 3;
export const DIFFICULTY_BONUS = 25;
