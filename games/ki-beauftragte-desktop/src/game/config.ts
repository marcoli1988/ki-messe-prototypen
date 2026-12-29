/* Zentrale Spielregeln – hier lassen sich Balancing-Werte anpassen. */
import type { Choice } from '../data/types.ts';

export const RULES = {
  /** Dauer einer Schicht (s) */
  shiftTime: 90,
  /** Startwerte der beiden Anzeigen (0–100) */
  startCompliance: 60,
  startProductivity: 60,
  /** Posteingang: so viele Anfragen können gleichzeitig offen sein */
  maxOpen: 4,
  /** Abstand zwischen zwei neuen Anfragen (s): am Anfang und am Ende der Schicht */
  arrivalStart: 7,
  arrivalEnd: 4.6,
  /** Ist alles erledigt, kommt die nächste Anfrage schon nach so vielen Sekunden */
  idleGap: 0.8,
  /** Geduld je Programm (s) – läuft ab Eingang, auch wenn die Nachricht noch ungelesen ist */
  patienceChat: 20,
  patienceMail: 26,
  patienceTicket: 26,
  patienceCall: 12,
  /** Bis zum Schichtende sinkt die Geduld um diesen Anteil */
  patienceShrink: 0.2,
  /** Aufgaben-Board: so viele Anfragen lassen sich als To-do zurückstellen, jede bekommt diese Frist (s) */
  boardSlots: 3,
  boardTime: 30,
  /** Abzug am Schichtende je To-do, das auf dem Board liegen geblieben ist */
  backlogPenalty: 150,
  /** Anteil der normalen Anfragen je Programm (Rest: E-Mail) */
  chatShare: 0.42,
  ticketShare: 0.25,
  /** Eilanfrage = Anruf: kurze Geduld, Zusatzpunkte */
  rushPoints: 50,
  rushChance: 0.2,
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
  [1000, 'KI-Lotse'],
  [2800, 'Governance-Talent'],
  [6500, 'Compliance-Profi'],
  [12500, 'KI-Beauftragte:r des Jahres'],
  [20000, 'Governance-Legende'],
];
