/* Datentypen der Anfragen */
export type Choice = 'F' | 'A' | 'V';
/** Wischrichtung (drag.ts) */
export type Dir = 'left' | 'right' | 'up' | 'down';

export const CHOICES: readonly Choice[] = ['F', 'A', 'V'];
export const LABEL: Record<Choice, string> = { F: 'Freigeben', A: 'Mit Auflage', V: 'Verbieten' };
export const STAMP: Record<Choice, string> = { F: 'Freigegeben', A: 'Mit Auflage', V: 'Verboten' };
/** Wischrichtung je Entscheidung: links = Verbieten, oben = Mit Auflage, rechts = Freigeben */
export const DIR_CHOICE: Partial<Record<Dir, Choice>> = { left: 'V', up: 'A', right: 'F' };
export const CHOICE_DIR: Record<Choice, Dir> = { V: 'left', A: 'up', F: 'right' };

export interface RequestData {
  id: string;
  /** Kürzel der Person (Avatar: img/team-<who>.webp) */
  who: string;
  name: string;
  dept: string;
  best: Choice;
  msg: string;
  /** Auflage, mit der die Anfrage in Ordnung ist (nur bei best = A) */
  au?: string;
  /** Erklärung */
  e: string;
  /** Anfrage der Geschäftsführung: doppelte Wirkung */
  boss: boolean;
}

export const avatarSrc = (who: string): string => `img/team-${who}.webp`;
