/* Endscreen: Ergebnis + Rang, Kacheln, nächster Schritt (Stand-Gespräch), Top 10, Kapitel-Auswertung, Haftungsfälle, Fehler, CTA */
import { gsap } from 'gsap';
import { CHAPTERS, CHAPTER_KEYS, ANSWER_LABEL, type Chapter } from '../data/types.ts';
import type { RoundSummary } from '../game/session.ts';
import { NAME_MAX, addToLeaderboard, getBest, getLeaderboard, submitBest, type LbEntry } from '../game/storage.ts';
import { audio } from '../fx/audio.ts';
import type { Particles } from '../fx/particles.ts';
import { dur, motion } from '../fx/motion.ts';
import { RANKS } from '../game/config.ts';
import { createCheerLayer, playCheer, poseSrc, type Pose } from './mascot.ts';
import { icon } from './icons.ts';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const fmt = (n: number): string => Math.round(n).toLocaleString('de-DE');

export function renderLeaderboard(ol: HTMLElement, list: LbEntry[], top: number, meIdx = -1): void {
  ol.replaceChildren();
  if (!list.length) {
    ol.append(h('li', 'empty', 'Noch keine Einträge – sei die oder der Erste!'));
    return;
  }
  const row = (e: LbEntry, i: number): HTMLLIElement => {
    const li = h('li', i === meIdx ? 'me' : '');
    li.append(h('span', 'rk', `${i + 1}.`), h('span', 'nm', e.name), h('span', 'sc', fmt(e.score)));
    return li;
  };
  list.slice(0, top).forEach((e, i) => ol.append(row(e, i)));
  if (meIdx >= top) {
    ol.append(h('li', 'empty', '…'));
    ol.append(row(list[meIdx], meIdx));
  }
}

/** Schwächstes Kapitel (niedrigste Quote, bei Gleichstand mehr Karten) */
export function weakestChapter(s: RoundSummary): Chapter | null {
  let best: Chapter | null = null;
  let bestRatio = 2;
  for (const k of CHAPTER_KEYS) {
    const c = s.chapters[k];
    if (!c.n) continue;
    const r = c.ok / c.n;
    if (r < bestRatio || (r === bestRatio && best && c.n > s.chapters[best].n)) { best = k; bestRatio = r; }
  }
  return best && bestRatio < 1 ? best : null;
}

export interface EndOptions {
  demo: boolean;
  particles: Particles;
}

export function renderEnd(root: HTMLElement, s: RoundSummary, opts: EndOptions): void {
  root.replaceChildren();
  const prevBest = getBest(s.mode);
  const record = opts.demo ? s.score > prevBest : submitBest(s.mode, s.score);

  // Kopf
  const top = h('header', 'topbar');
  const brand = h('img', 'brand');
  brand.src = 'img/lecturio-logo.svg';
  brand.alt = 'Lecturio';
  const mute = h('button', 'icon-btn');
  mute.innerHTML = icon('volume');
  mute.type = 'button';
  mute.dataset.mute = '';
  mute.setAttribute('aria-label', 'Ton aus');
  top.append(brand, mute);
  root.append(top);

  const head = h('div', 'end-head');
  const title = s.endReason === 'strikes' ? 'Drei Abmahnungen' : s.endReason === 'cap' ? 'Feierabend' : 'Zeit um';
  const t = h('h2', '', title);
  t.id = 't-end';
  const big = h('div', 'bigscore', '0');
  const sub = h('div', 'muted small', 'Punkte');
  const rec = h('div', 'record', 'Neuer Rekord');
  if (!(record && s.score > 0)) rec.hidden = true;
  const gap = prevBest - s.score;
  const bestLine = h('div', 'best-line', record || prevBest <= 0 ? '' : gap > 0 ? `Noch ${fmt(gap)} Punkte bis zum Bestwert auf diesem Gerät (${fmt(prevBest)})` : `Bestwert eingestellt: ${fmt(prevBest)}`);
  // Rang + nächstes Ziel: gibt dem Ergebnis einen Namen und einen Grund für die nächste Runde
  const ri = RANKS.reduce((acc, [min], i) => (s.score >= min ? i : acc), 0);
  const nextRank = RANKS[ri + 1];
  const rank = h('div', 'rank');
  rank.append(h('span', 'rank-lbl', 'Dein Rang'), h('b', '', RANKS[ri][1]));
  const prog = h('div', 'rank-prog');
  const progFill = h('div');
  prog.append(progFill);
  const rankRatio = nextRank ? (s.score - RANKS[ri][0]) / (nextRank[0] - RANKS[ri][0]) : 1;
  const goal = h('div', 'rank-goal', nextRank ? `Noch ${fmt(nextRank[0] - s.score)} Punkte bis „${nextRank[1]}“` : 'Höchster Rang erreicht');
  // Die Guide-Figur reagiert auf das Ergebnis
  const pose: Pose = record || s.accuracy >= 0.85 ? (s.flowTime > 0 ? 'cool' : 'happy') : s.accuracy < 0.5 ? 'shock' : 'explain';
  const mascot = h('div', 'mascot-end');
  const mascotImg = h('img');
  mascotImg.src = poseSrc(pose);
  mascotImg.alt = '';
  mascot.append(mascotImg);
  if (pose === 'happy' && !motion.reduced) {
    const cheer = createCheerLayer();
    mascot.append(cheer);
    mascot.classList.add('cheering');
    playCheer(cheer, 0.7);
  }
  head.append(mascot, t, big, sub, rec, rank, prog, goal, bestLine);
  gsap.fromTo(mascot, { y: 30, opacity: 0, scale: 0.8 }, { y: 0, opacity: 1, scale: 1, duration: 0.6, delay: 0.2, ease: 'back.out(2)' });
  root.append(head);

  // Kacheln
  const tiles = h('div', 'tiles');
  const tileData: [number, string, (n: number) => string][] = [
    [Math.round(s.accuracy * 100), 'Treffer&shy;quote', (n) => `${Math.round(n)} %`],
    [s.bestStreak, 'Beste Combo', (n) => `${Math.round(n)}`],
    [Math.round(s.flowTime), 'Sek. im Flow', (n) => `${Math.round(n)}`],
    [s.answered, 'Karten', (n) => `${Math.round(n)}`],
  ];
  const tileEls = tileData.map(([, label]) => {
    const tile = h('div', 'tile');
    const b = h('b', '', '0');
    const sp = h('span');
    sp.innerHTML = label; // statischer Text mit &shy;
    tile.append(b, sp);
    tiles.append(tile);
    return { tile, b };
  });
  root.append(tiles);

  // Kapitel-Auswertung
  const bars = h('div', 'card-box bars');
  bars.append(h('div', 'section-title', 'Deine KI-Kompetenz nach Kapitel'));
  const weak = weakestChapter(s);
  const fills: { el: HTMLElement; v: number }[] = [];
  CHAPTER_KEYS.forEach((k, i) => {
    const c = s.chapters[k];
    if (!c.n) return;
    const row = h('div', `row${k === weak ? ' weak' : ''}`);
    const bar = h('div', 'bar');
    const fill = h('div');
    bar.append(fill);
    row.append(h('span', 'lbl', `${i + 1}. ${CHAPTERS[k]}`), bar, h('span', 'val', `${c.ok}/${c.n}`));
    bars.append(row);
    fills.push({ el: fill, v: c.ok / c.n });
  });
  if (!fills.length) bars.append(h('p', 'small muted', 'Noch keine Karten beantwortet.'));

  // Nächster Schritt: das schwächste Kapitel als Aufhänger für das Gespräch am Stand – direkt unter den Kacheln
  const hook = h('div', 'hook');
  const hookIco = h('span', 'hook-ico');
  hookIco.innerHTML = icon('flag');
  const hookTxt = h('p');
  if (weak) {
    const n = CHAPTER_KEYS.indexOf(weak) + 1;
    hookTxt.append(document.createTextNode('Ausbaufähig: '), h('b', '', CHAPTERS[weak]), document.createTextNode(` – genau dazu gibt’s in der Unterweisung Kapitel ${n}. `), h('b', '', 'Sprich uns am Stand an!'));
  } else if (fills.length) {
    hookTxt.append(document.createTextNode('Alle Kapitel fehlerfrei – stark! Die Unterweisung macht dein ganzes Team so fit. '), h('b', '', 'Sprich uns am Stand an!'));
  } else {
    hookTxt.append(document.createTextNode('Die Lecturio-Unterweisung macht dein Team KI-kompetent. '), h('b', '', 'Sprich uns am Stand an!'));
  }
  const hookBody = h('div');
  hookBody.append(h('b', 'hook-title', 'Dein nächster Schritt'), hookTxt);
  hook.append(hookIco, hookBody);
  root.append(hook);

  // Bestenliste
  const lbBox = h('div', 'card-box');
  lbBox.append(h('div', 'section-title', 'Bestenliste (Top 10)'));
  const form = h('form', 'nameform');
  form.autocomplete = 'off';
  const input = h('input');
  input.maxLength = NAME_MAX;
  input.placeholder = 'Dein Spitzname';
  input.setAttribute('aria-label', 'Spitzname für die Bestenliste');
  input.enterKeyHint = 'done';
  const save = h('button', 'btn', 'Eintragen');
  save.type = 'submit';
  form.append(input, save);
  const note = h('div', 'muted small', opts.demo ? 'Demo-Daten – Eintrag wird nicht gespeichert.' : `Max. ${NAME_MAX} Zeichen. Nur ein Spitzname – bleibt auf diesem Gerät.`);
  const ol = h('ol', 'lb');
  renderLeaderboard(ol, getLeaderboard(s.mode), 10);
  lbBox.append(form, note, ol);
  root.append(lbBox);
  let saved = false;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (saved) return;
    const name = input.value.trim();
    if (!name) { input.focus(); return; }
    saved = true;
    input.disabled = true;
    save.disabled = true;
    input.blur();
    if (opts.demo) {
      note.textContent = 'Demo – nicht gespeichert.';
      return;
    }
    const { rank, list } = addToLeaderboard(s.mode, name, s.score, s.accuracy * 100);
    renderLeaderboard(ol, list, 10, rank);
    note.textContent = rank < 10 ? `Platz ${rank + 1}!` : `Platz ${rank + 1} – knapp an den Top 10 vorbei.`;
    audio.pling(rank < 3 ? 8 : 4);
  });

  root.append(bars);

  // Haftungsfälle
  const cases = h('div', 'card-box');
  cases.append(h('div', 'section-title', 'Deine Haftungsfälle'));
  if (s.liabilities.length) {
    s.liabilities.forEach((l) => {
      const c = h('div', 'case');
      c.append(h('b', '', l.title), document.createTextNode(l.text));
      cases.append(c);
    });
  } else {
    cases.append(h('p', 'small', s.mistakes.length ? 'Glück gehabt: Keiner deiner Fehler ist (noch) zum Haftungsfall geworden.' : 'Keine Haftungsfälle – sauber gearbeitet!'));
  }
  root.append(cases);

  // Fehler zum Nachlesen
  if (s.mistakes.length) {
    const det = h('details', 'card-box');
    det.append(h('summary', '', `Das lief schief (${s.mistakes.length})`));
    s.mistakes.forEach((m) => {
      const d = h('div', 'mistake');
      d.append(h('span', 'q', m.card.text));
      const a = h('span', 'a', `Richtig: ${ANSWER_LABEL[m.card.answer]}. `);
      d.append(a, document.createTextNode(m.card.explain));
      det.append(d);
    });
    root.append(det);
  }

  // CTA
  const cta = h('div', 'cta');
  cta.append(
    h('h3', '', 'KI-Anwendungen im Unternehmen – Unterweisung'),
    h('p', '', 'Die Lecturio-Unterweisung macht dein ganzes Team KI-kompetent – inklusive Teilnahmenachweis für die KI-Kompetenzpflicht nach Art. 4 KI-Verordnung. Sprich uns hier am Stand an!'),
  );
  const chips = h('div', 'chips');
  CHAPTER_KEYS.forEach((k, i) => chips.append(h('span', '', `${i + 1} · ${CHAPTERS[k]}`)));
  cta.append(chips);
  root.append(cta);
  root.append(h('p', 'fineprint', 'Prototyp – Inhalte sind Entwürfe und werden fachlich (Compliance/Legal) geprüft. Keine Rechtsberatung.'));

  // ---------- Hochzähl-Sequenz ----------
  root.scrollTop = 0;
  const tl = gsap.timeline({ delay: 0.25 });
  const sc = { v: 0 };
  tl.to(sc, {
    v: s.score, duration: dur(1.3), ease: 'power2.out',
    onUpdate: () => { big.textContent = fmt(sc.v); },
    onStart: () => audio.countUp(dur(1.3)),
  });
  tl.fromTo(big, { scale: 1 }, { scale: 1.12, duration: 0.12, yoyo: true, repeat: 1 });
  if (record && s.score > 0) {
    tl.to(rec, { opacity: 1, scale: 1, duration: 0.45, ease: 'back.out(3)', onStart: () => {
      audio.fanfare();
      const r = big.getBoundingClientRect();
      opts.particles.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 90, speed: 700 });
      window.setTimeout(() => opts.particles.burst(r.left + r.width * 0.2, r.top, { count: 40 }), 250);
      window.setTimeout(() => opts.particles.burst(r.left + r.width * 0.8, r.top, { count: 40 }), 450);
    } });
    tl.to(rec, { scale: 1.08, duration: 0.5, yoyo: true, repeat: 3, ease: 'sine.inOut' }, '>');
  }
  tl.fromTo(rank, { scale: 2.4, opacity: 0, rotation: -8 }, { scale: 1, opacity: 1, rotation: 0, duration: 0.24, ease: 'power4.in', onComplete: () => {
    audio.pling(ri * 2 + 2);
    const r = rank.getBoundingClientRect();
    opts.particles.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 26 + ri * 8, speed: 420, colors: ['#ffb30f', '#ffd375', '#ffffff'] });
  } });
  tl.fromTo(rank, { y: 0 }, { y: -4, duration: 0.1, yoyo: true, repeat: 1 });
  tl.to(progFill, { scaleX: Math.max(0.02, rankRatio), duration: 0.7, ease: 'power2.out' }, '<');
  tl.fromTo(goal, { opacity: 0 }, { opacity: 1, duration: 0.3 }, '<0.2');
  tl.fromTo(hook, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out' }, '>-0.1');
  tileEls.forEach(({ tile, b }, i) => {
    const [val, , f] = tileData[i];
    const o = { v: 0 };
    tl.to(tile, { opacity: 1, y: 0, duration: 0.25, ease: 'back.out(2)', onStart: () => audio.click() }, i === 0 ? '-=0.2' : '-=0.1');
    tl.to(o, { v: val, duration: dur(0.45), ease: 'power1.out', onUpdate: () => { b.textContent = f(o.v); } }, '<');
  });
  fills.forEach((f, i) => tl.to(f.el, { scaleX: f.v, duration: 0.5, ease: 'power2.out' }, i === 0 ? '-=0.1' : '-=0.4'));
  if (!record && s.score > 0) tl.call(() => audio.endJingle());
}
