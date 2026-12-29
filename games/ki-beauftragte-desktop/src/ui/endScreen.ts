/* Endscreen: Schlagzeile (Zeitung), Punkte + Rang, Kacheln, nächster Schritt (Stand-Gespräch), Top 10, Fehler, CTA */
import { gsap } from 'gsap';
import { LABEL, type Choice } from '../data/types.ts';
import type { ShiftSummary } from '../game/desk.ts';
import { RANKS, RULES } from '../game/config.ts';
import { NAME_MAX, addToLeaderboard, getBest, getLeaderboard, submitBest, type LbEntry } from '../game/storage.ts';
import { audio } from '../fx/audio.ts';
import type { Particles } from '../fx/particles.ts';
import { dur, motion } from '../fx/motion.ts';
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

export interface Headline { title: string; sub: string; image: 'erfolg' | 'bussgeld' | 'stillstand' }

/** Schlagzeile je nach Zustand der Firma (Texte aus dem ersten Prototyp) */
export function headline(s: ShiftSummary): Headline {
  const c = s.compliance;
  const p = s.productivity;
  if (s.endReason === 'compliance') return { title: 'Bußgeldbescheid! Musterfirma verstößt gegen KI-Verordnung', sub: 'Aufsichtsbehörde prüft verbotene KI-Praktiken und Datenpannen.', image: 'bussgeld' };
  if (s.endReason === 'productivity') return { title: 'Musterfirma verschläft den KI-Wandel', sub: 'Frustrierte Mitarbeitende nutzen heimlich Schatten-KI – die Konkurrenz zieht davon.', image: 'stillstand' };
  if (c >= 60 && p >= 60) return { title: 'Musterfirma: produktiv UND rechtssicher mit KI', sub: 'Branche staunt über vorbildliche KI-Governance – ganz ohne Bußgeld.', image: 'erfolg' };
  if (c < 40) return { title: 'Datenpanne bei Musterfirma', sub: 'Aufsicht prüft den KI-Einsatz – Image angekratzt.', image: 'bussgeld' };
  if (p < 40) return { title: 'Musterfirma: Compliance top, Tempo flop', sub: 'Regeln eingehalten, aber Chancen der KI verschenkt.', image: 'stillstand' };
  return { title: 'Musterfirma auf gutem Weg', sub: 'Solide KI-Strategie – mit Luft nach oben.', image: 'erfolg' };
}

/** Antworttyp mit den meisten Fehlern – Aufhänger für das Gespräch am Stand */
export function weakest(s: ShiftSummary): Choice | null {
  const n: Record<Choice, number> = { F: 0, A: 0, V: 0 };
  s.log.forEach((l) => { if (l.verdict !== 'correct') n[l.req.best]++; });
  const order: Choice[] = ['V', 'A', 'F'];
  const best = order.reduce((a, b) => (n[b] > n[a] ? b : a));
  return n[best] > 0 ? best : null;
}
const WEAK_TEXT: Record<Choice, string> = {
  V: 'verbotene KI-Praktiken erkennen',
  A: 'die richtigen Auflagen kennen – Aufsicht, Transparenz, Datenschutz',
  F: 'unkritische KI-Einsätze erkennen und freigeben',
};

export interface EndOptions {
  demo: boolean;
  particles: Particles;
}

export function renderEnd(root: HTMLElement, s: ShiftSummary, opts: EndOptions): void {
  root.replaceChildren();
  const prevBest = getBest();
  const record = opts.demo ? s.score > prevBest : submitBest(s.score);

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
  const title = s.endReason === 'compliance' ? 'Bußgeld – Schicht vorzeitig beendet' : s.endReason === 'productivity' ? 'Stillstand – Schicht vorzeitig beendet' : 'Deine Amtszeit ist vorbei';
  const t = h('h2', '', title);
  t.id = 't-end';

  // Zeitung
  const hl = headline(s);
  const news = h('div', 'news');
  const mast = h('div', 'news-mast');
  mast.append(h('span', '', 'Wirtschafts-Kurier'), h('span', '', new Date().toLocaleDateString('de-DE')));
  const body = h('div', 'news-body');
  const txt = h('div');
  txt.append(h('h3', '', hl.title), h('p', '', hl.sub));
  const pic = h('img');
  pic.src = `img/news-${hl.image}.webp`;
  pic.alt = '';
  body.append(txt, pic);
  news.append(mast, body);

  const big = h('div', 'bigscore', '0');
  const sub = h('div', 'muted small', 'Punkte');
  const parts = [`Entscheidungen ${fmt(s.decisionPoints)}`];
  if (s.eventPoints) parts.push(`Ereignisse ${fmt(s.eventPoints)}`);
  parts.push(s.endReason === 'time' ? `Firmenzustand ${fmt(s.bonus)}` : 'kein Bonus für den Firmenzustand');
  const breakdown = h('div', 'breakdown', parts.join(' + ') + (s.backlogPenalty ? ` − ${fmt(s.backlogPenalty)} für ${s.backlog.length} offene${s.backlog.length === 1 ? 's' : ''} To-do${s.backlog.length === 1 ? '' : 's'}` : ''));
  const rec = h('div', 'record', 'Neuer Rekord');
  if (!(record && s.score > 0)) rec.hidden = true;
  const gap = prevBest - s.score;
  const bestLine = h('div', 'best-line', record || prevBest <= 0 ? '' : gap > 0 ? `Noch ${fmt(gap)} Punkte bis zum Bestwert auf diesem Gerät (${fmt(prevBest)})` : `Bestwert eingestellt: ${fmt(prevBest)}`);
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
  const good = s.endReason === 'time' && s.compliance >= RULES.balanceAt && s.productivity >= RULES.balanceAt;
  const pose: Pose = s.endReason !== 'time' ? 'shock' : record || good ? (s.accuracy >= 0.9 ? 'cool' : 'happy') : 'explain';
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
  head.append(mascot, t, news, big, sub, breakdown, rec, rank, prog, goal, bestLine);
  root.append(head);

  // Kacheln
  const tiles = h('div', 'tiles');
  const tileData: [number, string, (n: number) => string, boolean][] = [
    [s.correct, 'optimal ent&shy;schieden', (n) => `${Math.round(n)}/${s.answered}`, false],
    [s.bestStreak, 'Beste Serie', (n) => `${Math.round(n)}`, false],
    [s.compliance, 'Compli&shy;ance', (n) => `${Math.round(n)}`, s.compliance < 40],
    [s.productivity, 'Produk&shy;tivität', (n) => `${Math.round(n)}`, s.productivity < 40],
  ];
  const tileEls = tileData.map(([, label, , low]) => {
    const tile = h('div', `tile${low ? ' low' : ''}`);
    const b = h('b', '', '0');
    const sp = h('span');
    sp.innerHTML = label; // statischer Text mit &shy;
    tile.append(b, sp);
    tiles.append(tile);
    return { tile, b };
  });
  root.append(tiles);

  // Nächster Schritt
  const hook = h('div', 'hook');
  const hookIco = h('span', 'hook-ico');
  hookIco.innerHTML = icon('flag');
  const hookTxt = h('p');
  const weak = weakest(s);
  if (weak) hookTxt.append(document.createTextNode('Ausbaufähig: '), h('b', '', WEAK_TEXT[weak]), document.createTextNode(' – genau das trainiert die Unterweisung. '), h('b', '', 'Sprich uns am Stand an!'));
  else if (s.answered) hookTxt.append(document.createTextNode('Alle Entscheidungen optimal – stark! Die Unterweisung macht dein ganzes Team so fit. '), h('b', '', 'Sprich uns am Stand an!'));
  else hookTxt.append(document.createTextNode('Die Lecturio-Unterweisung macht dein Team KI-kompetent. '), h('b', '', 'Sprich uns am Stand an!'));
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
  renderLeaderboard(ol, getLeaderboard(), 10);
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
    if (opts.demo) { note.textContent = 'Demo – nicht gespeichert.'; return; }
    const { rank: place, list } = addToLeaderboard(name, s.score, s.accuracy * 100);
    renderLeaderboard(ol, list, 10, place);
    note.textContent = place < 10 ? `Platz ${place + 1}!` : `Platz ${place + 1} – knapp an den Top 10 vorbei.`;
    audio.pling(place < 3 ? 8 : 4);
  });

  // Fehler zum Nachlesen
  const misses = s.log.filter((l) => l.verdict !== 'correct');
  if (misses.length || s.backlog.length) {
    const det = h('details', 'card-box');
    det.append(h('summary', '', `Hier wäre mehr drin gewesen (${misses.length + s.backlog.length})`));
    s.backlog.forEach((r) => {
      const d = h('div', 'mistake');
      d.append(h('span', 'q', `${r.name} · ${r.dept}: ${r.msg}`));
      d.append(h('span', 'w', 'Auf dem Board liegen geblieben. '), h('span', 'a', `Richtig wäre: ${LABEL[r.best]}. `));
      d.append(document.createTextNode((r.best === 'A' && r.au ? `Ja, aber ${r.au} ` : '') + r.e));
      det.append(d);
    });
    misses.forEach((m) => {
      const d = h('div', 'mistake');
      d.append(h('span', 'q', `${m.req.name} · ${m.req.dept}: ${m.req.msg}`));
      d.append(h('span', 'w', `Deine Wahl: ${m.choice ? LABEL[m.choice] : 'keine Antwort'}. `), h('span', 'a', `Besser: ${LABEL[m.req.best]}. `));
      d.append(document.createTextNode((m.req.best === 'A' && m.req.au ? `Ja, aber ${m.req.au} ` : '') + m.req.e));
      det.append(d);
    });
    root.append(det);
  }

  // CTA
  const cta = h('div', 'cta');
  cta.append(
    h('h3', '', 'KI-Governance braucht kompetente Teams.'),
    h('p', '', 'Mit der Lecturio-Unterweisung „KI-Anwendungen im Unternehmen“ und der Führungskräfte-Version „KI-Verordnung“ kennen Mitarbeitende und Führungskräfte Risikoklassen, Verbote und Pflichten – inklusive Nachweis nach Art. 4 KI-Verordnung. Sprich uns hier am Stand an!'),
  );
  root.append(cta);
  root.append(h('p', 'fineprint', 'Prototyp – Inhalte sind Entwürfe und werden fachlich (Compliance/Legal) geprüft. Keine Rechtsberatung.'));

  // ---------- Sequenz: Zeitung wirbelt herein, Punkte zählen hoch, Rang stempelt ----------
  root.scrollTop = 0;
  const rm = motion.reduced;
  const tl = gsap.timeline({ delay: 0.2 });
  tl.fromTo(mascot, { y: 30, opacity: 0, scale: 0.8 }, { y: 0, opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(2)' });
  tl.fromTo(news, { scale: rm ? 1 : 0.05, rotation: rm ? 0 : -720, opacity: 0 }, {
    scale: 1, rotation: -1.5, opacity: 1, duration: rm ? 0.2 : dur(0.75), ease: 'power2.out',
    onStart: () => audio.whoosh(),
    onComplete: () => {
      audio.stamp('plain');
      if (s.endReason !== 'time' || rm) return;
      const r = news.getBoundingClientRect();
      opts.particles.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 30, speed: 420 });
    },
  }, '-=0.3');
  const sc = { v: 0 };
  tl.to(sc, {
    v: s.score, duration: dur(1.3), ease: 'power2.out',
    onUpdate: () => { big.textContent = fmt(sc.v); },
    onStart: () => audio.countUp(dur(1.3)),
  }, '+=0.1');
  tl.fromTo(big, { scale: 1 }, { scale: 1.12, duration: 0.12, yoyo: true, repeat: 1 });
  tl.fromTo(breakdown, { opacity: 0 }, { opacity: 1, duration: 0.25 }, '<');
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
  tileEls.forEach(({ tile, b }, i) => {
    const [val, , f] = tileData[i];
    const o = { v: 0 };
    tl.to(tile, { opacity: 1, y: 0, duration: 0.25, ease: 'back.out(2)', onStart: () => audio.click() }, i === 0 ? '-=0.2' : '-=0.1');
    tl.to(o, { v: val, duration: dur(0.45), ease: 'power1.out', onUpdate: () => { b.textContent = f(o.v); } }, '<');
  });
  tl.fromTo(hook, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out' }, '>-0.1');
  if (!record && s.score > 0) tl.call(() => audio.endJingle());
}
