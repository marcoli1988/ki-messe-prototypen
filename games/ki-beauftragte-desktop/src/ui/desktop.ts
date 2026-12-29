/*
 * Spielsteuerung der Desktop-Variante: verbindet die Logik (game/desk.ts) mit Oberfläche, Effekten und Ton.
 * Der Bildschirm ist ein Arbeitsplatz: Anfragen gehen in den Programmen Chat und E-Mail ein (Anrufe klingeln von selbst).
 * Programm öffnen → Nachricht wählen → entscheiden. Mehrere Anfragen sind gleichzeitig offen, ihre Geduld läuft ab Eingang.
 * Phasen: countdown → play ⇄ paused (Erklärung oder Ereignis: Uhr steht) → ending
 */
import { gsap } from 'gsap';
import { APP_LABEL, LABEL, STAMP, avatarSrc, type Choice } from '../data/types.ts';
import { RULES } from '../game/config.ts';
import { createRng } from '../game/rng.ts';
import { Desk, type AnswerResult, type Item, type ShiftEvent, type ShiftSummary } from '../game/desk.ts';
import type { RequestData } from '../data/types.ts';
import type { Params } from '../game/params.ts';
import { getBest } from '../game/storage.ts';
import { audio } from '../fx/audio.ts';
import { banner, flash, ring, type Tone } from '../fx/celebrate.ts';
import { vibrate } from '../fx/haptics.ts';
import { dur, motion } from '../fx/motion.ts';
import type { Particles } from '../fx/particles.ts';
import { shake } from '../fx/shake.ts';
import { iconEl, type IconName } from './icons.ts';
import { Mascot } from './mascot.ts';

export interface GameDeps {
  requests: RequestData[];
  params: Params;
  particles: Particles;
  onEnd(summary: ShiftSummary): void;
}

type Phase = 'idle' | 'countdown' | 'play' | 'paused' | 'ending';
type MeterKey = 'c' | 'p';
type WinApp = 'chat' | 'mail' | 'board';
/** Symbole im Dock: die drei Fenster-Programme und das Telefon */
type DockApp = WinApp | 'phone';

/** Alles, was zu einer offenen Anfrage auf dem Bildschirm gehört */
interface ItemView {
  item: Item;
  row: HTMLElement | null;
  bar: HTMLElement | null;
  /** Geöffnete Nachricht im Fenster bzw. Anruf-Karte */
  host: HTMLElement | null;
  dim: HTMLElement | null;
  /** Klingel-Leiste eines noch nicht angenommenen Anrufs */
  ring: HTMLElement | null;
  lastRing: number;
  ringFg: SVGCircleElement | null;
  done: boolean;
  lastHurry: number;
}

interface MeterView {
  el: HTMLElement;
  fill: HTMLElement;
  lag: HTMLElement;
  val: HTMLElement;
  shown: number;
}

interface Point { x: number; y: number }

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const fmt = (n: number): string => Math.round(n).toLocaleString('de-DE');
const centerOf = (el: Element): Point => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};
const RING_R = 31;
const RING_C = 2 * Math.PI * RING_R;
const WIN_APPS: WinApp[] = ['chat', 'mail', 'board'];
const SOURCE_ICON: Record<string, IconName> = { chat: 'chat', mail: 'mail', ticket: 'board', call: 'phone' };
const TONE: Record<Choice, Tone> = { F: 'green', A: 'amber', V: 'rose' };
const COLORS: Record<Choice, string[]> = {
  F: ['#59a731', '#e6f3de', '#ffd375', '#ffffff'],
  A: ['#ffb30f', '#ffd375', '#fff3da', '#ffffff'],
  V: ['#d98282', '#fbeaea', '#6182b6', '#ffffff'],
};
const CHOICE_CLASS: Record<Choice, string> = { F: 'f', A: 'a', V: 'v' };
const CHOICE_ICON: Record<Choice, IconName> = { F: 'check', A: 'clipboard', V: 'ban' };
const REPLY: Record<Choice, string> = { F: 'Passt – freigegeben.', A: 'Nur mit Auflage.', V: 'Nein, das geht so nicht.' };
const KEYS: Record<string, Choice> = { ArrowLeft: 'V', ArrowUp: 'A', ArrowRight: 'F', '1': 'V', '2': 'A', '3': 'F' };

export class DesktopController {
  private readonly deps: GameDeps;
  private readonly app = $('app');
  private readonly screen = $('screen-game');
  private readonly desktop = $('desktop');
  private readonly overlay = $('overlay');
  private readonly ticker = $('ticker');
  private readonly toasts = $('toasts');
  private readonly hint = $('deskHint');
  private readonly live = $('live');
  private readonly vignette = $('vignette');
  private readonly critVignette = $('critVignette');
  private readonly timerPill = $('timerPill');
  private readonly timeVal = $('timeVal');
  private readonly timerBar = $('timerBar');
  private readonly timerFill = $('timerFill');
  private readonly dayClock = $('dayClock');
  private readonly comboEl = $('combo');
  private readonly streakEl = $('streak');
  private readonly flowBadge = $('flowBadge');
  private readonly scoreEl = $('score');
  private readonly bestEl = $('best');
  private readonly scaleEl = $('scale');
  private readonly wins: Record<WinApp, HTMLElement> = { chat: $('win-chat'), mail: $('win-mail'), board: $('win-board') };
  private readonly boardTodo = $('boardTodo');
  private readonly boardDone = $('boardDone');
  private readonly boardCount = $('boardCount');
  private slot: Record<WinApp, 'l' | 'r'> = { chat: 'l', mail: 'r', board: 'r' };
  private readonly lists: Record<WinApp, HTMLElement>;
  private readonly details: Record<WinApp, HTMLElement>;
  private readonly appButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#screen-game button[data-app]'));
  private readonly badges = Array.from(document.querySelectorAll<HTMLElement>('#screen-game [data-badge]'));
  private readonly meters: Record<MeterKey, MeterView>;
  private readonly mascot: Mascot;

  private desk: Desk | null = null;
  private phase: Phase = 'idle';
  private gen = 0;
  private wide = false;
  private readonly views = new Map<number, ItemView>();
  private open: WinApp[] = [];
  private shown: Record<WinApp, number | null> = { chat: null, mail: null, board: null };
  private lastOpened: number | null = null;
  private sheet: HTMLElement | null = null;
  private sheetFor: ItemView | null = null;
  private sheetTimer: gsap.core.Tween | null = null;
  private sheetOpenedAt = 0;
  private countdownTl: gsap.core.Timeline | null = null;
  private endTimer: number | null = null;
  private lastSecond = -1;
  private beatAcc = 0;
  private best = 0;
  private bestBeaten = false;
  private shownScore = 0;
  private ticking = false;
  private everOpened = false;

  constructor(deps: GameDeps) {
    this.deps = deps;
    const meter = (id: string, valId: string): MeterView => {
      const el = $(id);
      return { el, fill: el.querySelector('.m-fill') as HTMLElement, lag: el.querySelector('.m-lag') as HTMLElement, val: $(valId), shown: RULES.startCompliance };
    };
    this.meters = { c: meter('meterC', 'cVal'), p: meter('meterP', 'pVal') };
    this.lists = { chat: this.wins.chat.querySelector('.win-list') as HTMLElement, mail: this.wins.mail.querySelector('.win-list') as HTMLElement, board: $('boardNew') };
    this.details = { chat: this.wins.chat.querySelector('.win-detail') as HTMLElement, mail: this.wins.mail.querySelector('.win-detail') as HTMLElement, board: this.wins.board.querySelector('.win-detail') as HTMLElement };
    this.mascot = new Mascot(this.screen);
    this.appButtons.forEach((b) => b.addEventListener('click', () => this.toggleApp(b.dataset.app as DockApp)));
    this.screen.querySelectorAll<HTMLButtonElement>('[data-close]').forEach((b) => b.addEventListener('click', () => { audio.click(); this.closeApp(b.dataset.close as WinApp); }));
    this.screen.querySelectorAll<HTMLButtonElement>('[data-back]').forEach((b) => b.addEventListener('click', () => { audio.click(); this.back(b.dataset.back as WinApp); }));
  }

  get isRunning(): boolean {
    return this.phase !== 'idle';
  }

  /** Breite Bildschirme zeigen Chat und E-Mail nebeneinander, schmale ein Fenster zur Zeit */
  layout(): void {
    const wide = this.app.clientWidth >= 760;
    if (wide === this.wide) return;
    this.wide = wide;
    this.screen.classList.toggle('wide', wide);
    if (!wide && this.open.length > 1) this.closeApp(this.open[0]);
  }

  // ======================================================================
  // Start, Countdown, Aufräumen
  // ======================================================================
  start(): void {
    this.cleanup();
    this.layout();
    const seed = this.deps.params.seed ?? (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0;
    this.desk = new Desk(this.deps.requests, createRng(seed), this.deps.params.time ?? RULES.shiftTime);
    this.best = getBest();
    this.bestBeaten = false;
    this.shownScore = 0;
    this.everOpened = false;
    this.scoreEl.textContent = '0';
    this.bestEl.textContent = this.best > 0 ? `Bestwert ${fmt(this.best)}` : '';
    this.bestEl.classList.remove('beaten');
    this.resetMeter('c', RULES.startCompliance);
    this.resetMeter('p', RULES.startProductivity);
    this.paintCombo(1, 0);
    this.paintClock();
    this.paintBadges();
    this.hint.textContent = 'Gleich geht’s los …';
    gsap.set(this.hint, { opacity: 1 });
    audio.setIntensity(0, false);
    if (!this.ticking) { gsap.ticker.add(this.tick); this.ticking = true; }
    this.countdown();
  }

  private countdown(): void {
    this.phase = 'countdown';
    const wrap = h('div', 'countdown');
    const num = h('div', 'num');
    wrap.append(num);
    this.overlay.append(wrap);
    const tl = gsap.timeline({ onComplete: () => { wrap.remove(); this.countdownTl = null; audio.startMusic(); this.phase = 'play'; } });
    this.countdownTl = tl;
    ['3', '2', '1', 'Los!'].forEach((s, i) => {
      const last = i === 3;
      tl.call(() => {
        num.textContent = s;
        num.classList.toggle('go', last);
        audio.beep(last);
        if (last) vibrate(20);
      });
      tl.fromTo(num, { scale: 2.2, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.28, ease: 'back.out(2.5)' });
      tl.to(num, { scale: last ? 1.6 : 0.6, opacity: 0, duration: last ? 0.35 : 0.3, ease: 'power2.in' }, last ? '+=0.15' : '+=0.32');
    });
    tl.to(wrap, { opacity: 0, duration: 0.2 }, '-=0.2');
  }

  /** Alles zurücksetzen (Nochmal / Abbruch) */
  cleanup(): void {
    this.gen++;
    this.phase = 'idle';
    this.desk = null;
    if (this.ticking) { gsap.ticker.remove(this.tick); this.ticking = false; }
    this.countdownTl?.kill(); this.countdownTl = null;
    if (this.endTimer !== null) { window.clearTimeout(this.endTimer); this.endTimer = null; }
    gsap.globalTimeline.timeScale(1);
    this.sheetTimer?.kill(); this.sheetTimer = null;
    this.sheet = null;
    this.sheetFor = null;
    this.views.clear();
    this.open = [];
    this.shown = { chat: null, mail: null, board: null };
    this.boardTodo.replaceChildren();
    this.boardDone.replaceChildren();
    this.desktop.querySelectorAll('.ringbar').forEach((n) => n.remove());
    this.lastOpened = null;
    this.overlay.replaceChildren();
    this.toasts.replaceChildren();
    this.desktop.querySelectorAll('.call-dim').forEach((n) => n.remove());
    for (const a of WIN_APPS) {
      gsap.killTweensOf(this.wins[a]);
      gsap.set(this.wins[a], { clearProps: 'all' });
      this.wins[a].hidden = true;
      this.wins[a].classList.remove('has-detail');
      this.lists[a].replaceChildren();
      this.details[a].replaceChildren();
    }
    this.appButtons.forEach((b) => b.classList.remove('open', 'urgent', 'ping'));
    this.screen.classList.remove('flow');
    this.timerPill.classList.remove('crit', 'paused');
    this.timerBar.classList.remove('warn', 'crit');
    gsap.killTweensOf([this.vignette, this.critVignette, this.ticker, this.flowBadge, this.app, this.hint]);
    gsap.set([this.vignette, this.critVignette, this.ticker], { opacity: 0 });
    gsap.set(this.flowBadge, { opacity: 0, scale: 0.6 });
    gsap.set(this.app, { x: 0, y: 0, rotation: 0 });
    gsap.set(this.scaleEl, { rotation: 0 });
    this.deps.particles.clear();
    this.mascot.reset();
    audio.stopMusic(0.2);
    this.lastSecond = -1;
    this.beatAcc = 0;
  }

  // ======================================================================
  // Uhr
  // ======================================================================
  private tick = (_t: number, deltaMs: number): void => {
    const d = this.desk;
    if (!d || d.over || this.phase !== 'play') return;
    const dt = Math.min(0.1, deltaMs / 1000);
    const r = d.tick(dt);
    this.paintClock();
    if (r.timeUp) { this.endRound(); return; }
    r.expired.forEach((res) => this.onExpire(res));
    if (d.over) { this.later(dur(0.9), () => this.endRound()); return; }
    r.arrived.forEach((it) => this.onArrive(it));
    this.paintPatience();
    const ev = d.takeEvent();
    if (ev) { this.showEvent(ev); return; }
    // Eine Anzeige im roten Bereich: Herzschlag
    if (d.danger) {
      this.beatAcc += dt;
      if (this.beatAcc >= 0.85) { this.beatAcc = 0; audio.heartbeat(); }
    }
  };

  private paintClock(): void {
    const d = this.desk;
    const left = d ? d.timeLeft : RULES.shiftTime;
    const total = d ? d.shiftTime : RULES.shiftTime;
    const sec = Math.ceil(left);
    this.timerFill.style.transform = `scaleX(${Math.max(0, left / total)})`;
    if (sec === this.lastSecond) return;
    this.lastSecond = sec;
    this.timeVal.textContent = String(sec);
    // Bürouhr: die Schicht dauert im Spiel von 9 bis 17 Uhr
    const min = 9 * 60 + Math.round(((1 - left / total) * 480) / 5) * 5;
    this.dayClock.textContent = `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
    const crit = sec <= 10;
    this.timerPill.classList.toggle('crit', crit);
    this.timerBar.classList.toggle('crit', crit);
    this.timerBar.classList.toggle('warn', !crit && sec <= 30);
    if (!d || this.phase !== 'play') return;
    if (sec === 15) audio.setTension(true);
    if (crit && sec > 0) {
      audio.tick();
      if (!motion.reduced) gsap.fromTo(this.timerPill, { scale: 1.18 }, { scale: 1, duration: 0.3, ease: 'power2.out' });
      if (sec === 10) banner(this.overlay, 'NOCH 10 SEKUNDEN', { tone: 'rose', small: true, at: 0.55 });
    }
  }

  /** Geduld aller offenen Anfragen: Balken in der Liste, Ring in der geöffneten Nachricht, Warnung im Dock */
  private paintPatience(): void {
    const urgent: Record<DockApp, boolean> = { chat: false, mail: false, board: false, phone: false };
    for (const v of this.views.values()) {
      if (v.done) continue;
      const { item } = v;
      const k = Math.max(0, item.left / item.patience);
      const warn = k < 0.5;
      const hurry = item.left <= 4;
      if (v.bar) v.bar.style.transform = `scaleX(${k})`;
      if (v.row) { v.row.classList.toggle('warn', warn); v.row.classList.toggle('hurry', hurry); }
      if (v.ringFg) v.ringFg.style.strokeDashoffset = String(RING_C * (1 - k));
      if (v.host) { v.host.classList.toggle('warn', warn); v.host.classList.toggle('hurry', hurry); }
      const p = this.place(v);
      if (hurry || (p === 'phone' && !v.host)) urgent[p] = true;
      // Nicht angenommener Anruf klingelt weiter
      if (v.ring) {
        const beat = Math.floor(item.left / 1.1);
        if (beat !== v.lastRing) { v.lastRing = beat; audio.beep(false); vibrate(30); }
      }
      if (item.left <= 3) {
        const sec = Math.ceil(item.left);
        if (sec !== v.lastHurry) { v.lastHurry = sec; if (sec > 0) { audio.tick(); vibrate(8); } }
      }
    }
    this.appButtons.forEach((b) => b.classList.toggle('urgent', urgent[b.dataset.app as DockApp]));
  }

  private paintBadges(): void {
    const n: Record<DockApp, number> = { chat: 0, mail: 0, board: 0, phone: 0 };
    let deferred = 0;
    for (const v of this.views.values()) {
      if (v.done) continue;
      const p = this.place(v);
      if (p === 'phone' && v.host) continue; // angenommener Anruf klingelt nicht mehr
      n[p]++;
      if (v.item.deferred) deferred++;
    }
    this.badges.forEach((b) => { b.textContent = n[b.dataset.badge as DockApp] ? String(n[b.dataset.badge as DockApp]) : ''; });
    this.boardCount.textContent = `${deferred}/${RULES.boardSlots}`;
    // Solange noch kein Programm geöffnet wurde: Symbol mit neuer Nachricht winkt
    this.appButtons.forEach((b) => b.classList.toggle('ping', !this.everOpened && n[b.dataset.app as DockApp] > 0));
  }

  // ======================================================================
  // Eingang
  // ======================================================================
  private onArrive(item: Item): void {
    const v: ItemView = { item, row: null, bar: null, host: null, dim: null, ring: null, lastRing: -1, ringFg: null, done: false, lastHurry: -1 };
    this.views.set(item.id, v);
    if (item.app === 'call') { this.ringCall(v); return; }
    const app = this.place(v) as WinApp;
    this.buildRow(v);
    this.paintBadges();
    audio.whoosh(app === 'chat' ? -0.4 : 0.4);
    audio.click();
    if (item.kind === 'boss') {
      audio.reveal();
      banner(this.overlay, 'GESCHÄFTSFÜHRUNG', { sub: 'doppelte Wirkung', tone: 'amber', small: true, at: 0.55, hold: 0.6 });
    }
    // Symbol im Dock hüpft
    if (!motion.reduced) {
      this.appButtons.filter((b) => b.dataset.app === app).forEach((b) => {
        const tile = b.querySelector('.app-tile');
        if (tile) gsap.fromTo(tile, { y: -12 }, { y: 0, duration: 0.5, ease: 'bounce.out' });
      });
    }
    this.say(`Neue Nachricht im Programm ${APP_LABEL[item.app]} von ${item.req.name}.`);
    if (!this.everOpened) {
      this.hint.textContent = `Neue Nachricht! Öffne „${APP_LABEL[item.app]}“.`;
      return;
    }
    // Liste gerade nicht zu sehen → Hinweis, der direkt zur Nachricht führt
    const listVisible = this.open.includes(app) && this.shown[app] === null;
    if (!listVisible) this.toast(item.req, `${APP_LABEL[item.app]} · ${item.req.name}`, app === 'chat' ? item.req.msg : item.req.subj, () => this.openItem(item.id), 'info', app);
  }

  private buildRow(v: ItemView): void {
    const { item } = v;
    const { req } = item;
    const app = this.place(v) as WinApp;
    const row = h('button', `row${item.kind === 'boss' ? ' t-boss' : ''}${app === 'board' ? ' ticket' : ''}`);
    row.type = 'button';
    const img = h('img');
    img.src = avatarSrc(req.who);
    img.alt = '';
    const mid = h('span', 'r-mid');
    const top = h('span', 'r-top');
    top.append(h('b', '', req.name), h('small', '', req.dept));
    mid.append(top);
    if (app !== 'chat') mid.append(h('span', 'r-sub', req.subj));
    mid.append(h('span', 'r-prev', req.msg));
    const side = h('span', 'r-side');
    if (item.kind === 'boss') {
      const chip = h('span', 'r-chip');
      chip.append(iconEl('flag'), 'Wichtig');
      side.append(chip);
    }
    if (app === 'board') {
      const key = h('span', 'r-key');
      key.append(iconEl(SOURCE_ICON[item.app]), `KI-${100 + item.id}`);
      side.append(key);
    }
    side.append(h('i', 'unread'));
    const pbar = h('span', 'pbar');
    const bar = h('i');
    pbar.append(bar);
    row.append(img, mid, side, pbar);
    row.addEventListener('click', () => this.openItem(item.id));
    (item.deferred ? this.boardTodo : this.lists[app]).prepend(row);
    v.row = row;
    v.bar = bar;
    if (!motion.reduced) gsap.fromTo(row, { x: 40, opacity: 0 }, { x: 0, opacity: 1, duration: 0.3, ease: 'back.out(1.6)', clearProps: 'transform' });
  }

  private removeRow(v: ItemView, missed = false): void {
    const row = v.row;
    if (!row) return;
    v.row = null;
    v.bar = null;
    row.style.pointerEvents = 'none';
    row.classList.remove('warn', 'hurry');
    if (missed) row.classList.add('missed');
    gsap.to(row, { height: 0, paddingTop: 0, paddingBottom: 0, opacity: 0, duration: 0.28, delay: missed ? 0.45 : 0.05, ease: 'power2.in', onComplete: () => row.remove() });
  }

  /** Kurzer Hinweis oben rechts; Antippen führt zur Nachricht */
  private toast(req: RequestData, title: string, text: string, onTap: (() => void) | null, tone: 'info' | 'miss' = 'info', app = ''): void {
    while (this.toasts.children.length >= 3) this.toasts.firstElementChild?.remove();
    const t = h(onTap ? 'button' : 'div', `toast ${tone}`);
    t.dataset.for = app;
    if (t instanceof HTMLButtonElement) t.type = 'button';
    const img = h('img');
    img.src = avatarSrc(req.who);
    img.alt = '';
    const txt = h('span', 't-txt');
    txt.append(h('b', '', title), h('span', '', text));
    t.append(img, txt);
    this.toasts.append(t);
    const kill = (): void => { gsap.killTweensOf(t); gsap.to(t, { x: 60, opacity: 0, duration: 0.2, onComplete: () => t.remove() }); };
    if (onTap) t.addEventListener('click', () => { kill(); onTap(); });
    gsap.fromTo(t, { x: 80, opacity: 0 }, { x: 0, opacity: 1, duration: 0.3, ease: 'back.out(1.5)' });
    gsap.delayedCall(tone === 'miss' ? 4.2 : 3.2, () => { if (t.isConnected) kill(); });
  }

  // ======================================================================
  // Programme und Fenster
  // ======================================================================
  private toggleApp(app: DockApp): void {
    if (this.phase !== 'play') return;
    audio.click();
    if (app === 'phone') {
      const ringing = Array.from(this.views.values()).find((v) => v.ring && !v.done);
      if (ringing) this.acceptCall(ringing);
      else if (!this.desktop.querySelector('.call-dim')) banner(this.overlay, 'Gerade ruft niemand an', { tone: 'slate', small: true, at: 0.5, hold: 0.5 });
      return;
    }
    if (this.open.includes(app)) this.closeApp(app);
    else this.openApp(app);
  }

  private openApp(app: WinApp): void {
    if (this.open.includes(app)) return;
    if (!this.wide) this.open.slice().forEach((o) => this.closeApp(o));
    else if (this.open.length >= 2) this.closeApp(this.open[0]);
    // Breite Bildschirme: zwei Fenster nebeneinander, das neue nimmt den freien Platz
    const side = this.open.some((o) => this.slot[o] === 'l') ? 'r' : 'l';
    this.slot[app] = side;
    this.wins[app].classList.toggle('slot-l', side === 'l');
    this.wins[app].classList.toggle('slot-r', side === 'r');
    this.open.push(app);
    this.everOpened = true;
    // Hinweise auf dieses Programm haben sich erledigt
    this.toasts.querySelectorAll(`[data-for="${app}"]`).forEach((n) => n.remove());
    gsap.to(this.hint, { opacity: 0, duration: 0.2 });
    const win = this.wins[app];
    win.hidden = false;
    audio.whoosh();
    gsap.killTweensOf(win);
    if (motion.reduced) gsap.set(win, { opacity: 1 });
    else gsap.fromTo(win, { scale: 0.86, y: 40, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 0.26, ease: 'back.out(1.5)', clearProps: 'transform' });
    this.paintDock();
    this.paintBadges();
    // Liegt genau eine Nachricht vor, wird sie gleich geöffnet
    const waiting = Array.from(this.views.values()).filter((v) => !v.done && this.place(v) === app);
    if (waiting.length === 1) this.openItem(waiting[0].item.id);
  }

  private closeApp(app: WinApp): void {
    if (!this.open.includes(app)) return;
    this.back(app);
    this.open = this.open.filter((o) => o !== app);
    const win = this.wins[app];
    gsap.killTweensOf(win);
    gsap.to(win, { scale: 0.9, y: 30, opacity: 0, duration: 0.16, ease: 'power2.in', onComplete: () => { win.hidden = true; gsap.set(win, { clearProps: 'all' }); } });
    this.paintDock();
  }

  private paintDock(): void {
    this.appButtons.forEach((b) => b.classList.toggle('open', this.open.includes(b.dataset.app as WinApp)));
  }

  /** Programm, in dem die Anfrage gerade liegt */
  private place(v: ItemView): DockApp {
    const { item } = v;
    if (item.deferred || item.app === 'ticket') return 'board';
    return item.app === 'call' ? 'phone' : item.app;
  }

  /** Nachricht öffnen (aus der Liste oder über einen Hinweis) */
  private openItem(id: number): void {
    const v = this.views.get(id);
    if (!v || v.done || this.phase !== 'play') return;
    const app = this.place(v);
    if (app === 'phone') return;
    if (!this.open.includes(app)) {
      // openApp öffnet eine einzelne Nachricht selbst – sonst hier weiter
      this.openApp(app);
      if (this.shown[app] === id) return;
    }
    if (this.shown[app] !== null && this.shown[app] !== id) this.back(app);
    if (this.shown[app] === id) return;
    this.shown[app] = id;
    this.lastOpened = id;
    v.row?.classList.add('read');
    const host = app === 'chat' ? this.buildChat(v) : app === 'mail' ? this.buildMail(v) : this.buildTicket(v);
    v.host = host;
    v.ringFg = host.querySelector('.fg');
    this.details[app].replaceChildren(host);
    this.wins[app].classList.add('has-detail');
    audio.grab();
    if (!motion.reduced) gsap.fromTo(host, { x: 40, opacity: 0 }, { x: 0, opacity: 1, duration: 0.22, ease: 'power2.out', clearProps: 'transform' });
    this.say(`${v.item.req.name}, ${v.item.req.dept}: ${v.item.req.msg}`);
  }

  /** Zurück zur Liste */
  private back(app: WinApp): void {
    const id = this.shown[app];
    if (id === null) return;
    this.shown[app] = null;
    const v = this.views.get(id);
    if (v) {
      v.host = null;
      v.ringFg = null;
      if (v.done) this.views.delete(id);
    }
    if (this.lastOpened === id) this.lastOpened = null;
    this.wins[app].classList.remove('has-detail');
    this.details[app].replaceChildren();
  }

  private avatar(req: RequestData): HTMLElement {
    const avatar = h('div', 'avatar');
    const img = h('img');
    img.src = avatarSrc(req.who);
    img.alt = '';
    img.draggable = false;
    avatar.append(img);
    avatar.insertAdjacentHTML('beforeend',
      `<svg viewBox="0 0 68 68" aria-hidden="true"><circle class="bg" cx="34" cy="34" r="${RING_R}"/><circle class="fg" cx="34" cy="34" r="${RING_R}" stroke-dasharray="${RING_C}" stroke-dashoffset="0"/></svg>`);
    return avatar;
  }

  private who(req: RequestData): HTMLElement {
    const who = h('div', 'req-who');
    who.append(h('b', '', req.name), h('span', '', req.dept));
    return who;
  }

  private actions(id: number, canDefer = true): HTMLElement {
    const wrap = h('div', 'd-actions');
    wrap.append(h('small', '', 'Deine Entscheidung'));
    const row = h('div', 'answers3');
    (['V', 'A', 'F'] as Choice[]).forEach((c) => {
      const b = h('button', `ans3 ${CHOICE_CLASS[c]}`);
      b.type = 'button';
      b.append(iconEl(CHOICE_ICON[c]), LABEL[c]);
      b.addEventListener('click', () => this.decide(id, c));
      row.append(b);
    });
    wrap.append(row);
    if (canDefer) {
      const later = h('button', 'later');
      later.type = 'button';
      later.append(iconEl('board'), 'Später – als To-do aufs Board');
      later.addEventListener('click', () => this.defer(id));
      wrap.append(later);
    }
    return wrap;
  }

  private buildChat(v: ItemView): HTMLElement {
    const { req } = v.item;
    const host = h('div', 'd-root d-chat');
    const head = h('div', 'd-head');
    head.append(this.avatar(req), this.who(req));
    const body = h('div', 'd-body');
    const msg = h('p', 'msg-in', req.msg);
    msg.lang = 'de';
    body.append(msg);
    host.append(head, body, this.actions(v.item.id));
    return host;
  }

  private buildMail(v: ItemView): HTMLElement {
    const { req, kind } = v.item;
    const host = h('div', `d-root d-mail${kind === 'boss' ? ' t-boss' : ''}`);
    const head = h('div', 'd-head');
    const who = this.who(req);
    head.append(this.avatar(req), who);
    if (kind === 'boss') {
      const chip = h('span', 'req-chip');
      chip.append(iconEl('briefcase'), 'Chefsache');
      head.append(chip);
    }
    const body = h('div', 'd-body');
    const subj = h('div', 'mail-subj');
    subj.append(h('small', '', 'Betreff'), h('b', '', req.subj));
    const text = h('div', 'mail-text');
    const msg = h('p', '', req.msg);
    msg.lang = 'de';
    text.append(h('p', '', 'Hallo,'), msg, h('p', 'sig', `Viele Grüße\n${req.name}`));
    body.append(subj, text);
    host.append(head, body, this.actions(v.item.id));
    return host;
  }

  /** Ticket auf dem Board: direkt eingegangen oder zurückgestellt */
  private buildTicket(v: ItemView): HTMLElement {
    const { item } = v;
    const { req } = item;
    const host = h('div', 'd-root d-mail d-ticket');
    const head = h('div', 'd-head');
    const key = h('span', 'req-chip key');
    key.append(iconEl(SOURCE_ICON[item.app]), `KI-${100 + item.id}`);
    head.append(this.avatar(req), this.who(req), key);
    const body = h('div', 'd-body');
    const subj = h('div', 'mail-subj');
    subj.append(h('small', '', item.deferred ? `Zurückgestellt · kam per ${APP_LABEL[item.app]}` : 'Neues Ticket'), h('b', '', req.subj));
    const text = h('div', 'mail-text');
    const msg = h('p', '', req.msg);
    msg.lang = 'de';
    text.append(msg);
    body.append(subj, text);
    host.append(head, body, this.actions(item.id, !item.deferred));
    return host;
  }

  /** Eilanfrage: das Telefon klingelt – annehmen über die Leiste oder das Telefon-Symbol */
  private ringCall(v: ItemView): void {
    const { req } = v.item;
    const bar = h('button', 'ringbar');
    bar.type = 'button';
    const img = h('img');
    img.src = avatarSrc(req.who);
    img.alt = '';
    const txt = h('span', 't-txt');
    txt.append(h('b', '', `${req.name} ruft an`), h('span', '', `${req.dept} · Eilt!`));
    const go = h('span', 'ring-go');
    go.append(iconEl('phone'));
    bar.append(img, txt, go);
    bar.addEventListener('click', () => { audio.click(); this.acceptCall(v); });
    this.desktop.append(bar);
    v.ring = bar;
    audio.beep(false);
    vibrate([40, 60, 40]);
    banner(this.overlay, 'ANRUF', { sub: 'Eilt!', tone: 'rose', small: true, at: 0.55, hold: 0.5 });
    if (!motion.reduced) gsap.fromTo(bar, { y: -70, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'back.out(1.6)' });
    this.paintBadges();
    this.say(`Anruf von ${req.name}, ${req.dept}. Annehmen über das Telefon-Symbol.`);
    if (!this.everOpened) this.hint.textContent = 'Das Telefon klingelt! Nimm den Anruf an.';
  }

  private acceptCall(v: ItemView): void {
    if (v.done || !v.ring || this.phase !== 'play') return;
    v.ring.remove();
    v.ring = null;
    this.everOpened = true;
    gsap.to(this.hint, { opacity: 0, duration: 0.2 });
    this.showCall(v);
    this.paintBadges();
  }

  /** Angenommener Anruf liegt über allem */
  private showCall(v: ItemView): void {
    const { req } = v.item;
    const dim = h('div', 'call-dim');
    const card = h('div', 'call');
    const kicker = h('div', 'call-kicker');
    kicker.append(iconEl('phone'), 'Anruf · Eilt!');
    const av = this.avatar(req);
    av.classList.add('big');
    const name = h('b', 'call-name', req.name);
    const dept = h('span', 'call-dept', req.dept);
    const msg = h('p', 'call-msg', `„${req.msg}“`);
    msg.lang = 'de';
    card.append(kicker, av, name, dept, msg, this.actions(v.item.id));
    dim.append(card);
    this.desktop.append(dim);
    v.host = card;
    v.dim = dim;
    v.ringFg = card.querySelector('.fg');
    audio.grab();
    gsap.fromTo(dim, { opacity: 0 }, { opacity: 1, duration: 0.15 });
    if (!motion.reduced) gsap.fromTo(card, { scale: 0.7, y: 60, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 0.32, ease: 'back.out(1.8)' });
    this.say(`Anruf von ${req.name}, ${req.dept}: ${req.msg}`);
  }

  /** Nachricht bzw. Anruf nach der Entscheidung schließen */
  private closeHost(v: ItemView): void {
    const { item } = v;
    const p = this.place(v);
    if (p === 'phone') {
      const dim = v.dim;
      const card = v.host;
      v.dim = null;
      v.host = null;
      this.views.delete(item.id);
      if (card) gsap.to(card, { y: -80, scale: 0.8, opacity: 0, duration: 0.24, ease: 'power2.in' });
      if (dim) gsap.to(dim, { opacity: 0, duration: 0.24, onComplete: () => dim.remove() });
      return;
    }
    if (this.shown[p] === item.id) this.back(p);
    this.views.delete(item.id);
  }

  // ======================================================================
  // Board: Anfrage als To-do zurückstellen
  // ======================================================================
  private defer(id: number): void {
    const d = this.desk;
    const v = this.views.get(id);
    if (!d || !v || v.done || !v.host || this.phase !== 'play') return;
    const from = centerOf(v.host);
    const was = this.place(v);
    if (!d.defer(id)) {
      audio.fine();
      shake(v.host, 6, 0.3);
      banner(this.overlay, 'BOARD IST VOLL', { sub: `höchstens ${RULES.boardSlots} To-dos`, tone: 'slate', small: true, at: 0.4, hold: 0.6 });
      return;
    }
    // Aus dem bisherigen Programm entfernen …
    this.removeRow(v);
    if (was === 'phone') {
      const dim = v.dim;
      const card = v.host;
      if (card) gsap.to(card, { y: 60, scale: 0.7, opacity: 0, duration: 0.22, ease: 'power2.in' });
      if (dim) gsap.to(dim, { opacity: 0, duration: 0.22, onComplete: () => dim.remove() });
      v.dim = null;
      v.host = null;
      v.ringFg = null;
    } else if (this.shown[was] === id) this.back(was);
    v.lastHurry = -1;
    // … und als To-do aufs Board legen
    this.buildRow(v);
    this.paintBadges();
    audio.whoosh();
    audio.click();
    vibrate(12);
    this.say(`${v.item.req.name} liegt jetzt als To-do auf dem Board. Frist ${RULES.boardTime} Sekunden.`);
    const btn = this.appButtons.find((b) => b.dataset.app === 'board' && b.classList.contains('dock-app'));
    if (btn && !motion.reduced) {
      const a = this.toLocal(from.x, from.y);
      const c = centerOf(btn);
      const b = this.toLocal(c.x, c.y);
      const chip = h('div', 'fly-ticket passive');
      chip.append(iconEl('board'), `KI-${100 + id}`);
      this.overlay.append(chip);
      gsap.set(chip, { x: a.x, y: a.y, xPercent: -50, yPercent: -50 });
      gsap.timeline({ onComplete: () => { chip.remove(); const tile = btn.querySelector('.app-tile'); if (tile) gsap.fromTo(tile, { scale: 1.3 }, { scale: 1, duration: 0.4, ease: 'elastic.out(1, 0.5)' }); } })
        .fromTo(chip, { scale: 0.5, opacity: 0 }, { scale: 1.15, opacity: 1, duration: 0.16, ease: 'back.out(2)' })
        .to(chip, { x: b.x, y: b.y, scale: 0.5, duration: 0.42, ease: 'power2.in' }, '+=0.08');
    }
    if (!this.open.includes('board')) this.toast(v.item.req, 'Aufs Board gelegt', `Frist: ${RULES.boardTime} Sekunden – kein Tempo-Bonus mehr`, () => this.openItem(id), 'info', 'board');
  }

  /** Erledigtes Ticket in der Spalte „Erledigt“ */
  private addDone(res: AnswerResult): void {
    const ok = res.verdict === 'correct';
    const card = h('div', `done-card ${ok ? 'ok' : 'bad'}`);
    const txt = h('span', 'r-mid');
    txt.append(h('b', '', `KI-${100 + res.item.id} · ${res.req.name}`), h('span', 'r-prev', res.req.subj));
    const chip = h('span', `done-chip ${res.choice ? CHOICE_CLASS[res.choice] : 'v'}`);
    chip.append(iconEl(ok ? 'check' : 'alert'), res.choice ? STAMP[res.choice] : 'Verpasst');
    card.append(txt, chip);
    this.boardDone.prepend(card);
    while (this.boardDone.children.length > 5) this.boardDone.lastElementChild?.remove();
    if (!motion.reduced) gsap.fromTo(card, { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: 0.3, ease: 'back.out(1.6)', clearProps: 'transform' });
  }

  // ======================================================================
  // Entscheidung
  // ======================================================================
  decide(id: number, choice: Choice): void {
    const d = this.desk;
    const v = this.views.get(id);
    if (!d || !v || v.done || !v.host || this.phase !== 'play') return;
    const res = d.answer(id, choice);
    if (!res) return;
    v.done = true;
    const host = v.host;
    host.classList.add('done');
    host.classList.remove('warn', 'hurry');
    if (this.place(v) === 'board') this.addDone(res);
    this.removeRow(v);
    this.paintBadges();
    audio.setIntensity(res.streak, res.balance);
    this.paintCombo(res.combo, res.streak);
    const pos = centerOf(host.querySelector('.d-body, .call-msg') ?? host);
    if (res.verdict === 'correct') this.onCorrect(res, v, host, pos);
    else this.onMiss(res, v, host, pos);
    if (res.balanceChanged) { if (res.balance) this.enterBalance(); else this.exitBalance(); }
    this.applyMeters(res, pos);
  }

  private stamp(host: HTMLElement, text: string, cls: string, then: () => void): void {
    const st = h('div', `stamp stamp-d ${cls}`, text);
    host.append(st);
    gsap.set(st, { xPercent: -50, yPercent: -50, rotation: -8, opacity: 1 });
    if (motion.reduced) { then(); return; }
    gsap.fromTo(st, { scale: 2.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.14, ease: 'power4.in', onComplete: then });
  }

  private onCorrect(res: AnswerResult, v: ItemView, host: HTMLElement, pos: Point): void {
    const c = res.choice as Choice;
    this.stamp(host, STAMP[c], CHOICE_CLASS[c], () => {
      audio.stamp('plain');
      vibrate(15);
      this.deps.particles.burst(pos.x, pos.y, { count: 22 + res.combo * 10, colors: COLORS[c], speed: 480 + res.combo * 60 });
      ring(this.overlay, pos.x, pos.y, TONE[c], 240 + res.combo * 30);
      if (res.kind !== 'normal') ring(this.overlay, pos.x, pos.y, 'amber', 380, 0.08);
    });
    audio.pling(res.streak);
    // Im Chat erscheint die eigene Antwort als Sprechblase
    const body = host.querySelector('.d-chat .d-body, .d-body');
    if (this.place(v) === 'chat' && body) {
      const out = h('p', `msg-out ${CHOICE_CLASS[c]}`, c === 'A' && res.req.au ? `Ja, aber ${res.req.au}` : REPLY[c]);
      body.append(out);
      if (!motion.reduced) gsap.fromTo(out, { y: 14, scale: 0.8, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.22, ease: 'back.out(2)' });
    }
    this.popScore(`+${fmt(res.points)}`, pos.x, pos.y - 84);
    this.showTicker(res.req.best === 'A' && res.req.au ? `Ja, aber ${res.req.au}` : res.req.e);
    this.say(`Richtig. ${res.req.e}`);
    if (res.comboUp) {
      audio.combo(res.combo >= RULES.comboMax ? 2 : 1);
      banner(this.overlay, `SERIE ×${res.combo}`, { tone: 'green', small: true, at: 0.3, hold: 0.55 });
      this.mascot.react('happy', 1.7);
    }
    if (res.end) { this.later(dur(0.7), () => this.endRound()); return; }
    this.later(dur(0.8), () => this.closeHost(v));
  }

  /** Falsch oder zu vorsichtig: Nachricht bleibt stehen, Erklärung als Sheet, Uhr steht */
  private onMiss(res: AnswerResult, v: ItemView, host: HTMLElement, pos: Point): void {
    const partial = res.verdict === 'partial';
    this.stamp(host, partial ? 'Zu vorsichtig' : res.choice === 'F' ? 'Riskant!' : 'Ausgebremst!', partial ? 'warnfill' : 'badfill', () => {
      if (partial) { audio.stamp('plain'); vibrate(20); return; }
      audio.fine();
      vibrate([60, 40, 60]);
      shake(this.app, 12, 0.4);
      flash(this.overlay, 'rose', 0.28);
      gsap.fromTo(this.vignette, { opacity: 1 }, { opacity: 0, duration: 0.7, ease: 'power2.out' });
    });
    if (partial && res.points) this.popScore(`+${fmt(res.points)}`, pos.x, pos.y - 84);
    this.mascot.react(partial ? 'explain' : 'shock', 0);
    if (res.end) { this.later(dur(0.9), () => this.endRound()); return; }
    this.openSheet(res, v);
  }

  /** Geduld abgelaufen: die Person macht es einfach selbst. Kein Stopp – nur ein Hinweis, das Spiel läuft weiter. */
  private onExpire(res: AnswerResult): void {
    const v = this.views.get(res.item.id);
    const { req } = res;
    let pos: Point = centerOf(this.desktop);
    if (v) {
      v.done = true;
      const where = this.place(v);
      if (where === 'board') this.addDone(res);
      if (v.ring) { v.ring.remove(); v.ring = null; }
      this.removeRow(v, true);
      const host = v.host;
      if (host) {
        pos = centerOf(host);
        host.classList.add('done');
        host.classList.remove('warn', 'hurry');
        this.stamp(host, 'Selbst gemacht', 'selffill', () => audio.stamp('fine'));
        this.later(dur(0.9), () => this.closeHost(v));
      } else {
        const btn = this.appButtons.find((b) => b.dataset.app === where && b.classList.contains('dock-app'));
        if (btn) pos = centerOf(btn);
        this.views.delete(res.item.id);
      }
    }
    this.paintBadges();
    audio.fine();
    vibrate([40, 40, 40]);
    const bad = res.dc < 0;
    if (bad) {
      shake(this.app, 8, 0.3);
      gsap.fromTo(this.vignette, { opacity: 0.8 }, { opacity: 0, duration: 0.6, ease: 'power2.out' });
      this.mascot.react('shock', 1.4);
    }
    const parts: string[] = [];
    if (res.dc) parts.push(`Compliance ${res.dc > 0 ? '+' : '−'}${Math.abs(res.dc)}`);
    if (res.dp) parts.push(`Produktivität ${res.dp > 0 ? '+' : '−'}${Math.abs(res.dp)}`);
    this.toast(req, `${req.name} hat nicht länger gewartet`, `Selbst gemacht – richtig wäre: ${LABEL[req.best]}. ${parts.join(', ')}`, null, 'miss');
    this.say(`Zu langsam: ${req.name} hat es selbst gemacht. Richtig wäre: ${LABEL[req.best]}.`);
    audio.setIntensity(res.streak, res.balance);
    this.paintCombo(res.combo, res.streak);
    if (res.balanceChanged) { if (res.balance) this.enterBalance(); else this.exitBalance(); }
    this.applyMeters(res, pos);
  }

  private openSheet(res: AnswerResult, v: ItemView): void {
    const { req } = res;
    const partial = res.verdict === 'partial';
    const fb = h('div', `sheet${partial ? ' amber' : ''}`);
    fb.setAttribute('role', 'status');
    const head = h('div', 'sheet-head');
    const ic = h('span', 'sheet-ico');
    ic.append(iconEl('alert'));
    head.append(ic, h('b', '', `Besser: ${LABEL[req.best]}`));
    const p = h('p', '', (req.best === 'A' && req.au ? `Ja, aber ${req.au} ` : '') + req.e);
    const delta = h('div', 'delta');
    const chip = (ico: IconName, label: string, d: number): void => {
      if (!d) return;
      const sp = h('span', d < 0 ? 'neg' : 'pos');
      sp.append(iconEl(ico), `${label} ${d > 0 ? '+' : '−'}${Math.abs(d)}`);
      delta.append(sp);
    };
    chip('shield', 'Compliance', res.dc);
    chip('trend', 'Produktivität', res.dp);
    const bar = h('div', 'bar');
    fb.append(head, p, delta, h('span', 'tap', 'Uhr steht · Antippen = weiter'), bar);
    this.overlay.append(fb);
    this.sheet = fb;
    this.sheetFor = v;
    this.sheetOpenedAt = performance.now();
    this.phase = 'paused';
    this.timerPill.classList.add('paused');
    this.mascot.lift(Math.max(0, fb.offsetHeight - parseFloat(getComputedStyle(this.mascot.el).bottom) - 10));
    fb.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.dismissSheet(); });
    gsap.fromTo(fb, { yPercent: 105 }, { yPercent: 0, duration: dur(0.34), delay: 0.2, ease: 'power3.out' });
    this.say(`${partial ? 'Zu vorsichtig' : 'Falsch'}. Besser: ${LABEL[req.best]}. ${req.e}`);
    this.sheetTimer = gsap.fromTo(bar, { scaleX: 1 }, {
      scaleX: 0, duration: dur(5.5), ease: 'none', delay: 0.2,
      onComplete: () => this.dismissSheet(true),
    });
  }

  /** Erklärung schließen → Nachricht verschwindet, Uhr läuft weiter */
  dismissSheet(force = false): void {
    const fb = this.sheet;
    if (!fb || this.phase !== 'paused') return;
    // Schutz vor versehentlichem Wegtippen direkt nach der Entscheidung
    if (!force && performance.now() - this.sheetOpenedAt < 450 * motion.speed) return;
    this.sheet = null;
    this.sheetTimer?.kill(); this.sheetTimer = null;
    this.timerPill.classList.remove('paused');
    this.mascot.lift(0);
    this.mascot.hide();
    gsap.killTweensOf(fb);
    gsap.to(fb, { yPercent: 105, duration: dur(0.22), ease: 'power2.in', onComplete: () => fb.remove() });
    audio.whoosh();
    if (this.sheetFor) this.closeHost(this.sheetFor);
    this.sheetFor = null;
    this.phase = 'play';
  }

  // ======================================================================
  // Anzeigen
  // ======================================================================
  private resetMeter(k: MeterKey, value: number): void {
    const m = this.meters[k];
    gsap.killTweensOf([m.fill, m.lag, m]);
    m.shown = value;
    gsap.set([m.fill, m.lag], { scaleX: value / 100 });
    m.val.textContent = String(value);
    m.el.classList.remove('low');
  }

  private applyMeters(res: AnswerResult, origin: Point): void {
    const d = this.desk;
    if (!d) return;
    const jobs: [MeterKey, number, number][] = [['c', d.compliance, res.dc], ['p', d.productivity, res.dp]];
    for (const [k, value, delta] of jobs) {
      if (!delta) continue;
      if (delta > 0) this.sendOrbs(k, origin, delta, () => this.setMeter(k, value, delta));
      else this.later(0.16, () => this.setMeter(k, value, delta));
    }
    // Waage neigt sich zur stärkeren Seite
    const tilt = Math.max(-26, Math.min(26, (d.productivity - d.compliance) * 0.5));
    gsap.to(this.scaleEl, { rotation: tilt, duration: 0.6, delay: 0.3, ease: 'elastic.out(1, 0.5)' });
    gsap.to(this.critVignette, { opacity: d.danger ? 1 : 0, duration: 0.4 });
  }

  /** Leuchtpunkte fliegen von der Nachricht zur Anzeige */
  private sendOrbs(k: MeterKey, origin: Point, amount: number, done: () => void): void {
    const m = this.meters[k];
    const r = m.el.getBoundingClientRect();
    const from = this.toLocal(origin.x, origin.y);
    const to = this.toLocal(r.left + r.width * Math.min(0.95, m.shown / 100), r.bottom - 7);
    const n = motion.reduced ? 0 : Math.min(7, 2 + Math.ceil(amount / 3));
    if (!n) { this.later(0.2, done); return; }
    for (let i = 0; i < n; i++) {
      const o = h('div', `orb passive ${k}`);
      this.overlay.append(o);
      const sx = from.x + (Math.random() - 0.5) * 90;
      const sy = from.y + (Math.random() - 0.5) * 70;
      const t = 0.46 + Math.random() * 0.12;
      const delay = 0.12 + i * 0.045;
      gsap.set(o, { x: sx, y: sy, scale: 0 });
      gsap.to(o, { scale: 1, duration: 0.12, delay });
      gsap.to(o, { x: to.x, duration: t, delay, ease: 'power1.in' });
      gsap.to(o, {
        y: to.y, duration: t, delay, ease: 'back.in(1.6)',
        onComplete: () => {
          o.remove();
          if (i === n - 1) done();
          else if (i === 0) gsap.fromTo(m.el, { scale: 1.04 }, { scale: 1, duration: 0.25 });
        },
      });
    }
  }

  private setMeter(k: MeterKey, value: number, delta: number): void {
    const m = this.meters[k];
    const loss = delta < 0;
    gsap.to(m.fill, { scaleX: value / 100, duration: 0.4, ease: 'power2.out', overwrite: true });
    // Verlust: roter Balken bleibt kurz stehen und schrumpft dann nach
    gsap.to(m.lag, { scaleX: value / 100, duration: loss ? 0.55 : 0.2, delay: loss ? 0.45 : 0, ease: 'power2.inOut', overwrite: true });
    gsap.to(m, { shown: value, duration: 0.4, ease: 'power1.out', overwrite: true, onUpdate: () => { m.val.textContent = String(Math.round(m.shown)); } });
    m.el.classList.toggle('low', value < RULES.dangerAt);
    if (loss) shake(m.el, 6, 0.35);
    else {
      if (!motion.reduced) gsap.fromTo(m.el, { scale: 1.07 }, { scale: 1, duration: 0.4, ease: 'elastic.out(1, 0.5)' });
      audio.timeBonus();
    }
    // Zahl steigt aus der Anzeige auf
    const r = m.val.getBoundingClientRect();
    const at = this.toLocal(r.left + r.width / 2, r.bottom + 30);
    const pop = h('div', `pop passive ${loss ? 'neg' : k}`, `${loss ? '−' : '+'}${Math.abs(delta)}`);
    pop.style.fontSize = '20px';
    this.overlay.append(pop);
    gsap.set(pop, { x: at.x, y: at.y, xPercent: -50, yPercent: -50 });
    gsap.timeline({ onComplete: () => pop.remove() })
      .fromTo(pop, { scale: 0.4, opacity: 0 }, { scale: 1.2, opacity: 1, duration: 0.18, ease: 'back.out(3)' })
      .to(pop, { y: at.y + (loss ? 26 : -14), opacity: 0, duration: 0.6, ease: 'power1.in' }, '+=0.25');
  }

  // ======================================================================
  // Balance (beide Anzeigen über der Marke → Punkte ×2)
  // ======================================================================
  private enterBalance(): void {
    this.screen.classList.add('flow');
    audio.flowStart();
    vibrate([20, 30, 20]);
    flash(this.overlay, 'amber', 0.3);
    banner(this.overlay, 'BALANCE', { sub: 'Punkte ×2', tone: 'amber', rays: true, at: 0.36 });
    this.deps.particles.ambient(true);
    const c = centerOf(this.scaleEl);
    this.deps.particles.burst(c.x, c.y, { count: 46, colors: ['#ffb30f', '#ffd375', '#6182b6', '#ffffff'], speed: 520 });
    gsap.to(this.flowBadge, { opacity: 1, scale: 1, duration: 0.35, ease: 'back.out(2.5)' });
    this.say('Balance erreicht: Punkte mal zwei.');
  }

  private exitBalance(): void {
    this.screen.classList.remove('flow');
    audio.flowBreak();
    this.deps.particles.ambient(false);
    gsap.to(this.flowBadge, { opacity: 0, scale: 0.6, duration: 0.25 });
    this.say('Balance verloren.');
  }

  // ======================================================================
  // Ereignisse
  // ======================================================================
  private showEvent(ev: ShiftEvent): void {
    this.phase = 'paused';
    this.timerPill.classList.add('paused');
    const quarter = ev.type === 'quarter';
    const dim = h('div', 'event-dim');
    const card = h('div', `event ${quarter ? 'p' : 'c'}`);
    const ico = h('div', 'event-ico');
    ico.append(iconEl(quarter ? 'trend' : 'shield'));
    const title = h('h3', '', quarter ? 'Quartalsbericht' : 'Stichprobe der Aufsicht');
    const verdict = h('div', `verdict ${ev.passed ? 'ok' : 'no'}`, quarter ? (ev.passed ? 'Ziele erreicht' : 'Ziele verfehlt') : (ev.passed ? 'Bestanden' : 'Beanstandet'));
    const label = quarter ? 'Produktivität' : 'Compliance';
    const need = quarter ? RULES.quarterNeed : RULES.auditNeed;
    const p = h('p', '', ev.passed ? `${label} bei ${ev.value}: +${fmt(ev.points)} Punkte` : `${label} bei ${ev.value} – ab ${need} hätte es Punkte gegeben.`);
    card.append(ico, h('small', '', 'Kalender · Termin'), title, verdict, p);
    dim.append(card);
    this.overlay.append(dim);
    audio.reveal();
    this.say(`${title.textContent}: ${verdict.textContent}. ${p.textContent}`);
    let closed = false;
    const close = (): void => {
      if (closed) return;
      closed = true;
      tl.kill();
      this.timerPill.classList.remove('paused');
      gsap.to(dim, { opacity: 0, duration: 0.2, onComplete: () => dim.remove() });
      if (ev.points) { const c = centerOf(card); this.popScore(`+${fmt(ev.points)}`, c.x, c.y); }
      if (this.phase === 'paused') this.phase = 'play';
    };
    const tl = gsap.timeline({ onComplete: close });
    tl.fromTo(dim, { opacity: 0 }, { opacity: 1, duration: 0.18 })
      .fromTo(card, { scale: 0.6, y: 40, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 0.34, ease: 'back.out(1.8)' }, '<')
      .fromTo([p, verdict], { opacity: 0 }, { opacity: 0, duration: dur(0.45) })
      .fromTo(verdict, { scale: 3, opacity: 0 }, {
        scale: 1, opacity: 1, duration: 0.16, ease: 'power4.in',
        onComplete: () => {
          const c = centerOf(verdict);
          if (ev.passed) {
            audio.gold();
            vibrate(20);
            this.deps.particles.burst(c.x, c.y, { count: 60, speed: 600 });
            ring(this.overlay, c.x, c.y, 'green', 320);
          } else {
            audio.stamp('fine');
            shake(card, 8, 0.35);
          }
        },
      })
      .to(p, { opacity: 1, duration: 0.2 })
      .to({}, { duration: dur(1.5) });
    dim.addEventListener('pointerdown', () => { if (tl.time() > 0.9) close(); });
  }

  // ======================================================================
  // Rundenende
  // ======================================================================
  private endRound(): void {
    const d = this.desk;
    if (!d || this.phase === 'ending') return;
    this.phase = 'ending';
    this.sheetTimer?.kill(); this.sheetTimer = null;
    if (this.sheet) { const fb = this.sheet; this.sheet = null; gsap.to(fb, { yPercent: 105, duration: 0.2, onComplete: () => fb.remove() }); }
    this.timerPill.classList.remove('paused');
    this.paintClock();
    audio.stopMusic(0.8);
    audio.gameOver();
    this.deps.particles.ambient(false);
    gsap.to(this.critVignette, { opacity: 0, duration: 0.3 });
    this.desktop.querySelectorAll('.call-dim').forEach((n) => gsap.to(n, { opacity: 0, duration: 0.3 }));
    const reason = d.endReason ?? 'time';
    const text = reason === 'compliance' ? 'BUSSGELD!' : reason === 'productivity' ? 'STILLSTAND!' : 'FEIERABEND!';
    const wrap = h('div', 'final-stamp passive');
    const st = h('div', 'stamp', text);
    if (reason !== 'time') { st.style.background = 'var(--red)'; st.style.borderColor = 'var(--red-d)'; }
    wrap.append(st);
    this.overlay.append(wrap);
    if (!motion.reduced) gsap.globalTimeline.timeScale(0.3);
    gsap.fromTo(st, { scale: 3, opacity: 0 }, {
      scale: 1, opacity: 1, duration: 0.12, ease: 'power4.in',
      onComplete: () => {
        audio.stamp();
        shake(this.app, 8, 0.3);
        if (reason === 'time') { const c = centerOf(st); this.deps.particles.burst(c.x, c.y, { count: 70, speed: 620 }); }
        else flash(this.overlay, 'rose', 0.35);
      },
    });
    this.mascot.react(reason === 'time' ? 'happy' : 'shock', 0);
    this.say(`Runde vorbei: ${text}`);
    const summary = d.summary();
    this.endTimer = window.setTimeout(() => {
      this.endTimer = null;
      gsap.globalTimeline.timeScale(1);
      this.cleanup();
      this.deps.onEnd(summary);
    }, dur(1700));
  }

  // ======================================================================
  // Hilfen: HUD, Popups, Ticker
  // ======================================================================
  private paintCombo(combo: number, streak: number): void {
    const prev = this.comboEl.textContent;
    this.comboEl.textContent = `×${combo}`;
    const filled = combo >= RULES.comboMax ? RULES.comboStep : streak % RULES.comboStep;
    Array.from(this.streakEl.children).forEach((dot, i) => dot.classList.toggle('on', i < filled));
    if (prev !== this.comboEl.textContent && combo > 1 && !motion.reduced) {
      gsap.fromTo(this.comboEl, { scale: 1.6, rotation: -8 }, { scale: 1, rotation: 0, duration: 0.5, ease: 'elastic.out(1.2, 0.4)' });
    }
  }

  private setScore(): void {
    const d = this.desk;
    if (!d) return;
    const target = d.score;
    const o = { v: this.shownScore };
    this.shownScore = target;
    gsap.to(o, { v: target, duration: 0.3, ease: 'power1.out', onUpdate: () => { this.scoreEl.textContent = fmt(o.v); } });
    if (!motion.reduced) gsap.fromTo(this.scoreEl, { scale: 1.25 }, { scale: 1, duration: 0.3, ease: 'power2.out' });
    if (!this.bestBeaten && this.best > 0 && target > this.best) {
      this.bestBeaten = true;
      this.bestEl.textContent = 'Neuer Bestwert!';
      this.bestEl.classList.add('beaten');
      gsap.fromTo(this.bestEl, { scale: 1.5 }, { scale: 1, duration: 0.5, ease: 'elastic.out(1.2, 0.4)' });
    }
  }

  private toLocal(x: number, y: number): Point {
    const r = this.app.getBoundingClientRect();
    return { x: x - r.left, y: y - r.top };
  }

  private popScore(text: string, cx: number, cy: number): void {
    const el = h('div', 'pop passive', text);
    this.overlay.append(el);
    const from = this.toLocal(cx, cy);
    const sc = centerOf(this.scoreEl);
    const to = this.toLocal(sc.x, sc.y);
    gsap.set(el, { x: from.x, y: from.y, xPercent: -50, yPercent: -50 });
    gsap.timeline({ onComplete: () => { el.remove(); this.setScore(); } })
      .fromTo(el, { scale: 0.4, opacity: 0 }, { scale: 1.3, opacity: 1, duration: 0.18, ease: 'back.out(3)' })
      .to(el, { scale: 1, duration: 0.1 })
      .to(el, { x: to.x, y: to.y, scale: 0.5, opacity: 0.5, duration: 0.42, ease: 'power2.in' });
  }

  private showTicker(text: string): void {
    const sp = h('span');
    sp.append(h('b', '', 'Richtig! '), text);
    this.ticker.replaceChildren(iconEl('checkCircle'), sp);
    gsap.killTweensOf(this.ticker);
    gsap.fromTo(this.ticker, { opacity: 0, y: 8, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.22, ease: 'back.out(2)' });
    gsap.to(this.ticker, { opacity: 0, duration: 0.4, delay: 3 });
  }

  /** Verzögerter Aufruf, der nur innerhalb derselben Runde ausgeführt wird */
  private later(sec: number, fn: () => void): void {
    const g = this.gen;
    gsap.delayedCall(sec, () => { if (g === this.gen) fn(); });
  }

  private say(text: string): void {
    this.live.textContent = text;
  }

  // ======================================================================
  // Tastatur: 1 Verbieten · 2 Mit Auflage · 3 Freigeben (auch ← ↑ →), C = Chat, M = E-Mail, Esc = zurück
  // ======================================================================
  onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (this.sheet) {
      if (['Enter', ' ', 'Escape'].includes(e.key) || KEYS[e.key]) { e.preventDefault(); this.dismissSheet(); }
      return;
    }
    if (this.phase !== 'play') return;
    const key = e.key.toLowerCase();
    const apps: Record<string, DockApp> = { c: 'chat', m: 'mail', b: 'board', t: 'phone' };
    if (apps[key]) { e.preventDefault(); this.toggleApp(apps[key]); return; }
    const call = Array.from(this.views.values()).find((v) => this.place(v) === 'phone' && v.host && !v.done);
    const cur = call ?? (this.lastOpened !== null ? this.views.get(this.lastOpened) : undefined);
    if (e.key === 'Escape' || e.key === 'Backspace') {
      if (call) return;
      e.preventDefault();
      const p = cur ? this.place(cur) : 'phone';
      if (cur && cur.host && p !== 'phone') this.back(p);
      else if (this.open.length) this.closeApp(this.open[this.open.length - 1]);
      return;
    }
    const c = KEYS[e.key];
    if (c && cur && cur.host && !cur.done) { e.preventDefault(); this.decide(cur.item.id, c); }
  }
}
