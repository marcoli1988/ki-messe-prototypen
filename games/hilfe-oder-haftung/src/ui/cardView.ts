/* Karten-DOM: gut lesbarer Text, Illustrations-Slot (Phase 2: Bilder), Stempel, Glow, Typ-Extras */
import type { CardData, Chapter } from '../data/types.ts';
import { CHAPTERS, TYPE_LABEL } from '../data/types.ts';
import { gsap } from 'gsap';

export interface CardRefs {
  root: HTMLElement;
  stampYes: HTMLElement;
  stampNo: HTMLElement;
  stampRisk: HTMLElement;
  glowYes: HTMLElement;
  glowNo: HTMLElement;
  glowRisk: HTMLElement;
  detail: HTMLElement | null;
  holdRing: HTMLElement | null;
  ringFg: SVGCircleElement | null;
  ringText: SVGTextElement | null;
}

const TINT: Record<Chapter, string> = {
  k1: '#e7f4df',
  k2: '#fff3da',
  k3: '#fde6c4',
  k4: '#fdf0c4',
  k5: '#fbe3e1',
  k6: '#dff0ea',
};

export const RING_C = 2 * Math.PI * 19;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function createCardView(card: CardData): CardRefs {
  const root = el('article', `card t-${card.type}`);
  root.setAttribute('aria-roledescription', 'Karte');
  root.setAttribute('aria-label', `${TYPE_LABEL[card.type]}: ${card.text}`);

  const head = el('header', 'card-head');
  head.append(el('span', 'card-type', TYPE_LABEL[card.type]), el('span', 'card-chap', CHAPTERS[card.chapter]));
  root.append(head);

  // Illustrations-Slot: Emoji-Platzhalter auf getöntem Feld, später Bild (card.image)
  const illu = el('div', 'illu');
  illu.style.setProperty('--tint', TINT[card.chapter]);
  if (card.image) {
    const img = el('img');
    img.src = card.image;
    img.alt = '';
    img.decoding = 'async';
    illu.append(img);
  } else {
    illu.append(el('span', 'illu-emoji', card.icon ?? (card.type === 'boss' ? '👔' : '🤖')));
  }
  root.append(illu);

  if (card.badge) root.append(el('div', 'badge', card.badge));
  root.append(el('p', 'card-text', card.text));

  const hints: Record<string, string> = {
    risk: 'In die passende Richtung wischen',
    trick: '🔍 Gedrückt halten = genauer hinsehen',
    boss: '← Haftung · Hilfe →  (Druck hin oder her)',
  };
  root.append(el('footer', 'card-hint', hints[card.type] ?? '← Haftung · Hilfe →'));

  let detail: HTMLElement | null = null;
  let holdRing: HTMLElement | null = null;
  if (card.type === 'trick' && card.detail) {
    detail = el('div', 'detail', card.detail);
    detail.setAttribute('aria-hidden', 'true');
    holdRing = el('div', 'hold-ring');
    root.append(detail, holdRing);
  }
  if (card.type === 'boss' && card.pressure) root.append(el('div', 'pressure', `⏰ ${card.pressure}`));

  let ringFg: SVGCircleElement | null = null;
  let ringText: SVGTextElement | null = null;
  if (card.type === 'rush') {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 46 46');
    svg.setAttribute('class', 'rush-ring');
    svg.setAttribute('aria-hidden', 'true');
    const bg = document.createElementNS(ns, 'circle');
    bg.setAttribute('class', 'bg');
    ringFg = document.createElementNS(ns, 'circle');
    ringFg.setAttribute('class', 'fg');
    for (const c of [bg, ringFg]) { c.setAttribute('cx', '23'); c.setAttribute('cy', '23'); c.setAttribute('r', '19'); }
    ringFg.setAttribute('stroke-dasharray', String(RING_C));
    ringText = document.createElementNS(ns, 'text');
    ringText.setAttribute('x', '23');
    ringText.setAttribute('y', '24');
    svg.append(bg, ringFg, ringText);
    root.append(svg);
  }

  const glowYes = el('div', 'glow glow-yes');
  const glowNo = el('div', 'glow glow-no');
  const glowRisk = el('div', 'glow glow-risk');
  const stampYes = el('div', 'stamp stamp-yes', 'HILFE ✓');
  const stampNo = el('div', 'stamp stamp-no', 'HAFTUNG ⚖');
  const stampRisk = el('div', 'stamp stamp-risk', '');
  root.append(glowYes, glowNo, glowRisk, stampYes, stampNo, stampRisk);
  gsap.set(stampRisk, { xPercent: -50, rotation: -8 });

  return { root, stampYes, stampNo, stampRisk, glowYes, glowNo, glowRisk, detail, holdRing, ringFg, ringText };
}

/** Rush-Ring aktualisieren (0..1 verbleibend) */
export function updateRushRing(refs: CardRefs, left: number, total: number): void {
  if (!refs.ringFg || !refs.ringText) return;
  const k = Math.max(0, Math.min(1, left / total));
  refs.ringFg.setAttribute('stroke-dashoffset', String(RING_C * (1 - k)));
  refs.ringText.textContent = String(Math.ceil(Math.max(0, left)));
}
