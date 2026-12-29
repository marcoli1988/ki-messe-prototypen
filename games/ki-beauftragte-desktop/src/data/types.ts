/* Datentypen der Anfragen */
export type Choice = 'F' | 'A' | 'V';
/** Programm, in dem eine Anfrage eingeht */
export type App = 'chat' | 'mail' | 'ticket' | 'call';

export const CHOICES: readonly Choice[] = ['F', 'A', 'V'];
export const LABEL: Record<Choice, string> = { F: 'Freigeben', A: 'Mit Auflage', V: 'Verbieten' };
export const STAMP: Record<Choice, string> = { F: 'Freigegeben', A: 'Mit Auflage', V: 'Verboten' };
export const APP_LABEL: Record<App, string> = { chat: 'Chat', mail: 'E-Mail', ticket: 'Board', call: 'Telefon' };

export interface RequestData {
  id: string;
  /** Kürzel der Person (Avatar: img/team-<who>.webp) */
  who: string;
  name: string;
  dept: string;
  best: Choice;
  /** Betreff (E-Mail) */
  subj: string;
  msg: string;
  /** Auflage, mit der die Anfrage in Ordnung ist (nur bei best = A) */
  au?: string;
  /** Erklärung */
  e: string;
  /** Anfrage der Geschäftsführung: doppelte Wirkung */
  boss: boolean;
}

export const avatarSrc = (who: string): string => `img/team-${who}.webp`;
