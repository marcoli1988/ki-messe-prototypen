/*
 * Validierung der Kartendatei. Liefert Fehler (Karte wird verworfen) und Warnungen (nur Hinweis).
 * Rein funktional – wird im Spiel (Dev-Warnungen) und im Node-Test genutzt.
 */
import type { CardData, CardType, Chapter } from './types.ts';

const TYPES: CardType[] = ['standard', 'risk', 'rush', 'boss', 'trick', 'gold'];
const CHAPS: Chapter[] = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6'];
const BIN = ['hilfe', 'haftung'];
const RISK = ['verboten', 'hoch', 'transparenz', 'minimal'];

export const LIMITS = { text: 160, explain: 140, detail: 110, consequence: 190 };

export interface ValidationResult {
  cards: CardData[];
  errors: string[];
  warnings: string[];
}

export function validateCards(input: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const cards: CardData[] = [];
  const list = Array.isArray(input) ? input : (input as { cards?: unknown })?.cards;
  if (!Array.isArray(list)) {
    return { cards, errors: ['Kartendatei: Feld "cards" fehlt oder ist keine Liste.'], warnings };
  }
  const ids = new Set<string>();
  const pairs = new Map<string, number>();

  list.forEach((raw, i) => {
    const c = raw as Partial<CardData>;
    const where = `Karte #${i + 1} (${c?.id ?? 'ohne id'})`;
    const err: string[] = [];
    if (!c || typeof c !== 'object') { errors.push(`${where}: kein Objekt`); return; }
    if (typeof c.id !== 'string' || !c.id) err.push('id fehlt');
    else if (ids.has(c.id)) err.push(`id doppelt: ${c.id}`);
    if (!TYPES.includes(c.type as CardType)) err.push(`type ungültig: ${String(c.type)}`);
    if (!CHAPS.includes(c.chapter as Chapter)) err.push(`chapter ungültig: ${String(c.chapter)}`);
    if (![1, 2, 3].includes(c.difficulty as number)) err.push(`difficulty muss 1–3 sein`);
    if (typeof c.text !== 'string' || !c.text.trim()) err.push('text fehlt');
    if (typeof c.explain !== 'string' || !c.explain.trim()) err.push('explain fehlt');
    if (c.type === 'risk') {
      if (!RISK.includes(c.answer as string)) err.push(`answer bei Risikokarte muss ${RISK.join('|')} sein`);
    } else if (!BIN.includes(c.answer as string)) err.push(`answer muss hilfe|haftung sein`);
    if (c.type === 'trick' && (typeof c.detail !== 'string' || !c.detail)) err.push('Trickkarte braucht "detail"');
    if (c.consequenceText !== undefined && typeof c.consequenceText !== 'string') err.push('consequenceText muss Text sein');
    if (c.timeLimit !== undefined && (typeof c.timeLimit !== 'number' || c.timeLimit < 1.5 || c.timeLimit > 10)) err.push('timeLimit 1,5–10 s');

    if (err.length) { errors.push(`${where}: ${err.join('; ')}`); return; }
    const card = c as CardData;
    ids.add(card.id);

    // Weiche Prüfungen
    if (card.text.length > LIMITS.text) warnings.push(`${where}: text ist ${card.text.length} Zeichen (empfohlen ≤ ${LIMITS.text})`);
    if (card.explain.length > LIMITS.explain) warnings.push(`${where}: explain ist ${card.explain.length} Zeichen (empfohlen ≤ ${LIMITS.explain})`);
    if (card.detail && card.detail.length > LIMITS.detail) warnings.push(`${where}: detail ist lang (${card.detail.length})`);
    if (card.consequenceText && card.consequenceText.length > LIMITS.consequence) warnings.push(`${where}: consequenceText ist lang (${card.consequenceText.length})`);
    if (card.consequenceText && card.answer !== 'haftung') warnings.push(`${where}: Konsequenz bei answer≠haftung wird nur bei Fehlern ausgelöst`);
    if (card.detail && card.type !== 'trick') warnings.push(`${where}: detail wird nur bei Trickkarten angezeigt`);
    if (card.pressure && card.type !== 'boss') warnings.push(`${where}: pressure wird nur bei Chef:innen-Karten angezeigt`);
    if (card.pair) pairs.set(card.pair, (pairs.get(card.pair) ?? 0) + 1);
    cards.push(card);
  });

  pairs.forEach((n, p) => { if (n < 2) warnings.push(`Paar "${p}" hat nur eine Karte`); });
  return { cards, errors, warnings };
}
