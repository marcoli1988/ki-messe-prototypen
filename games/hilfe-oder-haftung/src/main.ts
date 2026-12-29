import './fx/fit.ts'; // zuerst: Maßstab und Anordnung setzen
/*
 * Hilfe oder Haftung? – Lecturio Messe-Spiel (Phase 1)
 * Prototyp – Inhalte sind Entwürfe und müssen fachlich (Compliance/Legal) geprüft werden.
 * Keine Netzwerk- oder Tracking-Aufrufe; Persistenz nur per localStorage.
 */
import { gsap } from 'gsap';
import rawCards from './data/cards.json';
import { validateCards } from './data/validate.ts';
import { CHAPTER_KEYS, type CardData } from './data/types.ts';
import { parseParams } from './game/params.ts';
import type { Mode, RoundSummary } from './game/session.ts';
import { getLeaderboard, getMuted, setMuted } from './game/storage.ts';
import { audio } from './fx/audio.ts';
import { motion } from './fx/motion.ts';
import { Particles } from './fx/particles.ts';
import { Tutorial } from './ui/tutorial.ts';
import { renderEnd, renderLeaderboard } from './ui/endScreen.ts';
import { GameController } from './ui/game.ts';
import { preloadMascot } from './ui/mascot.ts';
import { hydrateIcons, icon } from './ui/icons.ts';

hydrateIcons();

type ScreenId = 'screen-start' | 'screen-game' | 'screen-end';
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

// ---------- Daten laden & prüfen ----------
const { cards, errors, warnings } = validateCards(rawCards);
if (import.meta.env.DEV) {
  if (errors.length) console.warn(`[Karten] ${errors.length} Fehler – Karten verworfen:\n` + errors.join('\n'));
  if (warnings.length) console.warn(`[Karten] ${warnings.length} Hinweise:\n` + warnings.join('\n'));
  console.info(`[Karten] ${cards.length} gültige Karten geladen.`);
}

// ---------- Parameter ----------
const params = parseParams(location.search);
if (params.fast) motion.speed = 0.35;
if (params.kiosk) document.documentElement.classList.add('kiosk');
const DEFAULT_MODE: Mode = params.mode ?? 'classic';
let mode: Mode = params.mode ?? 'classic';

// ---------- Grafiken vorladen (Maskottchen + Themen-Illustrationen, zusammen ~140 KB) ----------
preloadMascot();
for (const src of new Set(cards.map((c) => c.image).filter((s): s is string => !!s))) {
  const i = new Image(); i.decoding = 'async'; i.src = src;
}

// ---------- Grundgerüst ----------
const particles = new Particles($<HTMLCanvasElement>('fx'));
const tutorial = new Tutorial({
  stage: $('tryStage'), msg: $('tryMsg'), step: $('tryStep'), guide: $<HTMLImageElement>('tryGuide'),
  fxLayer: $('overlay'), startBtn: $('startBtn'),
}, cards, particles);
let current: ScreenId = 'screen-start';
let lastInteraction = performance.now();

const game = new GameController({
  cards,
  params,
  particles,
  onEnd: (summary) => showEnd(summary, false),
});

function show(id: ScreenId): void {
  if (id === current) return;
  const from = $(current);
  const to = $(id);
  current = id;
  gsap.killTweensOf([from, to]);
  gsap.to(from, {
    opacity: 0, y: -12, duration: 0.18, ease: 'power2.in',
    onComplete: () => { from.classList.remove('active'); gsap.set(from, { clearProps: 'opacity,transform' }); },
  });
  to.classList.add('active');
  gsap.fromTo(to, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.3, delay: 0.12, ease: 'power2.out', clearProps: 'transform' });
  if (id === 'screen-start') { tutorial.start(); refreshStart(); } else tutorial.stop();
}

// ---------- Ton ----------
function syncMute(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-mute]').forEach((b) => {
    b.innerHTML = icon(audio.muted ? 'mute' : 'volume');
    b.setAttribute('aria-label', audio.muted ? 'Ton an' : 'Ton aus');
    b.setAttribute('aria-pressed', String(audio.muted));
  });
}
audio.setMuted(getMuted());
syncMute();
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('[data-mute]');
  if (!b) return;
  audio.unlock();
  audio.setMuted(!audio.muted);
  setMuted(audio.muted);
  syncMute();
});

// Audio erst nach erster Interaktion
const unlock = (): void => { audio.unlock(); lastInteraction = performance.now(); };
document.addEventListener('pointerdown', unlock, { passive: true });
document.addEventListener('keydown', unlock);

// ---------- Startscreen ----------
// Die erste Runde ist immer Klassik; den anderen Modus bietet erst der Endscreen an.
function setMode(m: Mode): void {
  mode = m;
  const other = m === 'classic';
  $('modeBtn').replaceChildren(
    Object.assign(document.createElement('b'), { textContent: other ? 'Sudden Death' : 'Klassik' }),
    Object.assign(document.createElement('small'), { textContent: other ? '3 Fehler = Schluss' : 'Spiel gegen die Uhr' }),
  );
  refreshStart();
}

function refreshStart(): void {
  $('startLbMode').textContent = mode === 'classic' ? 'Klassik' : 'Sudden Death';
  renderLeaderboard($('startLB'), getLeaderboard(mode), 5);
}

function startRound(): void {
  audio.unlock();
  show('screen-game');
  game.start(mode);
}
$('startBtn').addEventListener('click', startRound);

// ---------- Endscreen ----------
function showEnd(summary: RoundSummary, demo: boolean): void {
  renderEnd($('endScroll'), summary, { demo, particles });
  syncMute();
  show('screen-end');
}
$('againBtn').addEventListener('click', startRound);
$('modeBtn').addEventListener('click', () => { audio.click(); setMode(mode === 'classic' ? 'sudden' : 'classic'); startRound(); });
$('homeBtn').addEventListener('click', () => { game.cleanup(); setMode(DEFAULT_MODE); show('screen-start'); });

// ---------- Tastatur ----------
document.addEventListener('keydown', (e) => {
  if (current === 'screen-game') { game.onKey(e); return; }
  const onBody = document.activeElement === document.body || document.activeElement === null;
  if (current === 'screen-start' && onBody) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startRound(); }
  } else if (current === 'screen-end' && onBody && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    startRound();
  }
});

// ---------- Messe-Betrieb: nach 90 s Inaktivität zurück zum Start (nie während einer Runde) ----------
const IDLE_MS = 90_000;
window.setInterval(() => {
  if (current === 'screen-end' && !game.isRunning && performance.now() - lastInteraction > IDLE_MS) {
    setMode(DEFAULT_MODE);
    show('screen-start');
  }
  // angefangene Übungskarten für die nächste Person zurücksetzen
  if (current === 'screen-start' && tutorial.dirty && performance.now() - lastInteraction > 45_000) tutorial.start();
}, 1000);
document.addEventListener('scroll', () => { lastInteraction = performance.now(); }, { capture: true, passive: true });
document.addEventListener('input', () => { lastInteraction = performance.now(); });

window.addEventListener('resize', () => particles.resize());

// ---------- Boot ----------
setMode(mode);
$('screen-start').classList.add('active');
tutorial.start();

if (cards.length < 10) {
  $('startBtn').setAttribute('disabled', '');
  $('startBtn').textContent = 'Kartendatei fehlerhaft';
}

// ?end=1 → Endscreen mit Demodaten
if (params.end) showEnd(demoSummary(cards, mode), true);

function demoSummary(all: CardData[], m: Mode): RoundSummary {
  const pick = (id: string): CardData => all.find((c) => c.id === id) ?? all[0];
  const chapters = Object.fromEntries(CHAPTER_KEYS.map((k, i) => [k, { ok: [4, 5, 3, 4, 2, 5][i], n: [5, 6, 5, 4, 4, 5][i] }])) as RoundSummary['chapters'];
  const boss = pick('k5-boss-bewerbungstool');
  const kl = pick('k2-kundenliste');
  return {
    mode: m,
    score: 7350,
    answered: 29,
    correct: 23,
    accuracy: 23 / 29,
    bestStreak: 9,
    flowTime: 34,
    duration: 96,
    endReason: m === 'sudden' ? 'strikes' : 'time',
    chapters,
    mistakes: [{ card: boss, choice: 'hilfe' }, { card: kl, choice: 'hilfe' }, { card: pick('k3-befoerderung'), choice: 'minimal' }],
    liabilities: [
      { id: boss.id, title: boss.consequenceTitle ?? 'Haftungsfall', text: boss.consequenceText ?? '', chapter: boss.chapter },
      { id: kl.id, title: kl.consequenceTitle ?? 'Haftungsfall', text: kl.consequenceText ?? '', chapter: kl.chapter },
    ],
    jokerUsed: true,
  };
}
