/*
 * Datenmodell der Karten.
 * Prototyp – Inhalte sind Entwürfe und müssen fachlich (Compliance/Legal) geprüft werden.
 */

/** Kapitel der Unterweisung „KI-Anwendungen im Unternehmen“ */
export type Chapter = 'k1' | 'k2' | 'k3' | 'k4' | 'k5' | 'k6';

/** Kartentypen. „consequence“ entsteht nur zur Laufzeit (siehe consequenceText). */
export type CardType = 'standard' | 'risk' | 'rush' | 'boss' | 'trick' | 'gold';

export type BinaryAnswer = 'hilfe' | 'haftung';
export type RiskAnswer = 'verboten' | 'hoch' | 'transparenz' | 'minimal';
export type Answer = BinaryAnswer | RiskAnswer;

/** Wischrichtung */
export type Dir = 'left' | 'right' | 'up' | 'down';

export interface CardData {
  /** Eindeutige, sprechende ID, z. B. "k2-kundenliste" */
  id: string;
  type: CardType;
  chapter: Chapter;
  /** 1 = leicht … 3 = schwer */
  difficulty: 1 | 2 | 3;
  /** Kartentext (max. ~150 Zeichen) */
  text: string;
  /** Richtige Antwort: hilfe|haftung, bei Risikokarten verboten|hoch|transparenz|minimal */
  answer: Answer;
  /** Kurze Erklärung (max. ~140 Zeichen) */
  explain: string;
  /** Platzhalter-Illustration (Emoji), wird in Phase 2 durch Bilder ersetzt */
  icon?: string;
  /** Optionaler Bildpfad für Phase 2 (relativ zu /public), ersetzt das Emoji */
  image?: string;
  /** Hinweis für den Joker „Rechtsabteilung fragen“ (sonst wird explain gekürzt genutzt) */
  hint?: string;
  /** Rechtsquelle / Fundstelle für Compliance, z. B. "Art. 5 KI-VO" */
  source?: string;
  /** Trickkarte: verstecktes Detail, das per Gedrückthalten sichtbar wird */
  detail?: string;
  /** Chef:innen-Karte: Druck-Zettel, z. B. "Bis 12 Uhr!" */
  pressure?: string;
  /** Eilkarte: eigenes Zeitlimit in Sekunden (Standard 3) */
  timeLimit?: number;
  /** Zusatz-Label auf der Karte, z. B. "🔁 Gleiches Tool, anderer Zweck" */
  badge?: string;
  /** Paar-Gruppe: Karten mit gleicher pair-ID erscheinen direkt nacheinander (Reihenfolge wie in der Datei) */
  pair?: string;
  /** Wird die Karte falsch („durchgewunken“) beantwortet, kommt 4–8 Karten später diese Konsequenz */
  consequenceText?: string;
  /** Überschrift der Konsequenz-Karte, z. B. "Klage wegen Diskriminierung" */
  consequenceTitle?: string;
}

export interface CardFile {
  _hinweis?: string;
  version: number;
  cards: CardData[];
}

/** Laufzeit-Konsequenzkarte (verweist per consequenceOf auf die Ursprungskarte) */
export interface ConsequenceCard {
  id: string;
  type: 'consequence';
  consequenceOf: string;
  title: string;
  text: string;
  chapter: Chapter;
  base: CardData;
}

export const CHAPTERS: Record<Chapter, string> = {
  k1: 'Warum der EU AI Act wichtig ist',
  k2: 'Sicheres Prompten',
  k3: 'Risikoklassen & verbotene Praktiken',
  k4: 'Chancen & Risiken',
  k5: 'Ethik & Recht',
  k6: 'Handlungsempfehlungen & Richtlinien',
};

export const CHAPTER_KEYS = Object.keys(CHAPTERS) as Chapter[];

export const RISK_BY_DIR: Record<Dir, RiskAnswer> = {
  up: 'verboten',
  left: 'hoch',
  right: 'transparenz',
  down: 'minimal',
};

export const RISK_LABEL: Record<RiskAnswer, string> = {
  verboten: 'Verboten',
  hoch: 'Hochrisiko',
  transparenz: 'Transparenzpflicht',
  minimal: 'Minimales Risiko',
};

export const ANSWER_LABEL: Record<Answer, string> = {
  hilfe: 'Hilfe',
  haftung: 'Haftung',
  ...RISK_LABEL,
};

export const TYPE_LABEL: Record<CardType, string> = {
  standard: 'Hilfe oder Haftung?',
  risk: '⚠️ Risikoklasse?',
  rush: '⏱ Eilkarte',
  boss: '👔 Chef:innen-Karte',
  trick: '🔍 Trickkarte',
  gold: '⭐ Goldkarte',
};

/** Richtung → Antwort für eine bestimmte Karte */
export function answerForDir(card: CardData, dir: Dir): Answer | null {
  if (card.type === 'risk') return RISK_BY_DIR[dir];
  if (dir === 'right') return 'hilfe';
  if (dir === 'left') return 'haftung';
  return null;
}
