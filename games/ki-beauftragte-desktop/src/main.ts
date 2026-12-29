import './fx/fit.ts'; // zuerst: Maßstab und Anordnung setzen
/*
 * KI-Beauftragte:r für 90 Sekunden – Lecturio Messe-Spiel (PRO)
 * Prototyp – Inhalte sind Entwürfe und müssen fachlich (Compliance/Legal) geprüft werden.
 * Keine Netzwerk- oder Tracking-Aufrufe; Persistenz nur per localStorage.
 */
import { gsap } from 'gsap';
import rawRequests from './data/requests.json';
import { validateRequests } from './data/validate.ts';
import { avatarSrc, type RequestData } from './data/types.ts';
import { parseParams } from './game/params.ts';
import type { ShiftSummary } from './game/desk.ts';
import { getLeaderboard, getMuted, setMuted } from './game/storage.ts';
import { audio } from './fx/audio.ts';
import { motion } from './fx/motion.ts';
import { Particles } from './fx/particles.ts';
import { renderEnd, renderLeaderboard } from './ui/endScreen.ts';
import { DesktopController } from './ui/desktop.ts';
import { preloadMascot } from './ui/mascot.ts';
import { hydrateIcons, icon } from './ui/icons.ts';

hydrateIcons();

type ScreenId = 'screen-start' | 'screen-game' | 'screen-end';
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

// ---------- Daten laden & prüfen ----------
const { requests, people, errors } = validateRequests(rawRequests);
if (import.meta.env.DEV) {
  if (errors.length) console.warn(`[Anfragen] ${errors.length} Fehler – Einträge verworfen:\n` + errors.join('\n'));
  console.info(`[Anfragen] ${requests.length} gültige Anfragen geladen.`);
}

// ---------- Parameter ----------
const params = parseParams(location.search);
if (params.fast) motion.speed = 0.35;
if (params.kiosk) document.documentElement.classList.add('kiosk');

// ---------- Grafiken vorladen (Figur, Avatare, Zeitungsbilder) ----------
preloadMascot();
for (const src of [...people.map(avatarSrc), 'img/news-erfolg.webp', 'img/news-bussgeld.webp', 'img/news-stillstand.webp', 'img/wallpaper.webp']) {
  const i = new Image(); i.decoding = 'async'; i.src = src;
}

// ---------- Grundgerüst ----------
const particles = new Particles($<HTMLCanvasElement>('fx'));
let current: ScreenId = 'screen-start';
let lastInteraction = performance.now();

const game = new DesktopController({
  requests,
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
  if (id === 'screen-start') refreshStart();
  // Musik: Titel und Auswertung mit Gesang, vor der Runde ausblenden (die Runde startet ihr Instrumental selbst)
  audio.setScene(id === 'screen-start' ? 'title' : id === 'screen-end' ? 'end' : 'countdown');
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
function refreshStart(): void {
  renderLeaderboard($('startLB'), getLeaderboard(), 5);
}

function startRound(): void {
  audio.unlock();
  audio.setScene('countdown');
  show('screen-game');
  game.start();
}
$('startBtn').addEventListener('click', startRound);

// ---------- Endscreen ----------
function showEnd(summary: ShiftSummary, demo: boolean): void {
  renderEnd($('endScroll'), summary, { demo, particles });
  syncMute();
  show('screen-end');
}
$('againBtn').addEventListener('click', startRound);
$('homeBtn').addEventListener('click', () => { game.cleanup(); show('screen-start'); });

// ---------- Tastatur ----------
document.addEventListener('keydown', (e) => {
  if (current === 'screen-game') { game.onKey(e); return; }
  const onBody = document.activeElement === document.body || document.activeElement === null;
  if (onBody && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); startRound(); }
});

// ---------- Messe-Betrieb: nach 90 s Inaktivität zurück zum Start (nie während einer Runde) ----------
const IDLE_MS = 90_000;
window.setInterval(() => {
  if (current === 'screen-end' && !game.isRunning && performance.now() - lastInteraction > IDLE_MS) show('screen-start');
}, 1000);
document.addEventListener('scroll', () => { lastInteraction = performance.now(); }, { capture: true, passive: true });
document.addEventListener('input', () => { lastInteraction = performance.now(); });

window.addEventListener('resize', () => { particles.resize(); game.layout(); });

// ---------- Boot ----------
$('screen-start').classList.add('active');
refreshStart();

if (requests.length < 12) {
  $('startBtn').setAttribute('disabled', '');
  $('startBtn').textContent = 'Anfragedatei fehlerhaft';
}

// ?end=1 → Endscreen mit Demodaten
if (params.end) showEnd(demoSummary(requests), true);

function demoSummary(all: RequestData[]): ShiftSummary {
  const pick = (id: string): RequestData => all.find((r) => r.id === id) ?? all[0];
  return {
    score: 6840, decisionPoints: 5590, eventPoints: 500, bonus: 750,
    compliance: 68, productivity: 82,
    answered: 15, correct: 12, accuracy: 12 / 15, bestStreak: 7, balanceTime: 41, duration: 90,
    endReason: 'time',
    log: [
      { req: pick('a-bewerbungen'), choice: 'F', verdict: 'wrong' },
      { req: pick('f-notizen'), choice: 'A', verdict: 'partial' },
      { req: pick('v-emotion'), choice: null, verdict: 'timeout' },
    ],
    events: [
      { type: 'quarter', passed: true, points: 200, value: 74 },
      { type: 'audit', passed: true, points: 300, value: 63 },
    ],
    backlog: [],
    backlogPenalty: 0,
  };
}
