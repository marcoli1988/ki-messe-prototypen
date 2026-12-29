import { fit } from '../fx/fit.ts';
/*
 * Spielsteuerung: verbindet die Logik (game/shift.ts) mit Oberfläche, Effekten und Ton.
 * Phasen: countdown → intro (Anfrage erscheint) → open (Entscheidung) → feedback (Uhr läuft) / paused (Erklärung, Ereignis: Uhr steht) → … → ending
 */
import { gsap } from 'gsap';
import { CHOICE_DIR, DIR_CHOICE, LABEL, STAMP, avatarSrc, type Choice, type Dir, type RequestData } from '../data/types.ts';
import { RULES } from '../game/config.ts';
import { createRng } from '../game/rng.ts';
import { Shift, type AnswerResult, type Incoming, type ShiftEvent, type ShiftSummary } from '../game/shift.ts';
import type { Params } from '../game/params.ts';
import { getBest } from '../game/storage.ts';
import { audio } from '../fx/audio.ts';
import { banner, flash, ring, type Tone } from '../fx/celebrate.ts';
import { vibrate } from '../fx/haptics.ts';
import { dur, motion } from '../fx/motion.ts';
import type { Particles } from '../fx/particles.ts';
import { shake } from '../fx/shake.ts';
import { DragController } from './drag.ts';
import { iconEl, type IconName } from './icons.ts';
import { Mascot } from './mascot.ts';

export interface GameDeps {
  requests: RequestData[];
  params: Params;
  particles: Particles;
  onEnd(summary: ShiftSummary): void;
}

type Phase = 'idle' | 'countdown' | 'intro' | 'open' | 'feedback' | 'paused' | 'ending';
type MeterKey = 'c' | 'p';

interface CardView {
  root: HTMLElement;
  stamps: Record<Choice, HTMLElement>;
  glows: Record<Choice, HTMLElement>;
  ringFg: SVGCircleElement;
}

interface MeterView {
  el: HTMLElement;
  fill: HTMLElement;
  lag: HTMLElement;
  val: HTMLElement;
  shown: number;
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const fmt = (n: number): string => Math.round(n).toLocaleString('de-DE');
const RING_R = 31;
const RING_C = 2 * Math.PI * RING_R;
const TONE: Record<Choice, Tone> = { F: 'green', A: 'amber', V: 'rose' };
const COLORS: Record<Choice, string[]> = {
  F: ['#59a731', '#e6f3de', '#ffd375', '#ffffff'],
  A: ['#ffb30f', '#ffd375', '#fff3da', '#ffffff'],
  V: ['#d98282', '#fbeaea', '#6182b6', '#ffffff'],
};
const GLOW_CLASS: Record<Choice, string> = { F: 'glow-yes', A: 'glow-risk', V: 'glow-no' };
const STAMP_CLASS: Record<Choice, string> = { F: 'stamp-f', A: 'stamp-a', V: 'stamp-v' };

export class GameController {
  private readonly deps: GameDeps;
  private readonly app = $('app');
  private readonly screen = $('screen-game');
  private readonly stage = $('stage');
  private readonly stack = $('stack');
  private readonly overlay = $('overlay');
  private readonly ticker = $('ticker');
  private readonly live = $('live');
  private readonly vignette = $('vignette');
  private readonly critVignette = $('critVignette');
  private readonly timerPill = $('timerPill');
  private readonly timeVal = $('timeVal');
  private readonly timerBar = $('timerBar');
  private readonly timerFill = $('timerFill');
  private readonly comboEl = $('combo');
  private readonly streakEl = $('streak');
  private readonly flowBadge = $('flowBadge');
  private readonly scoreEl = $('score');
  private readonly bestEl = $('best');
  private readonly scaleEl = $('scale');
  private readonly buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('#answers [data-choice]'));
  private readonly meters: Record<MeterKey, MeterView>;
  private readonly mascot: Mascot;

  private shift: Shift | null = null;
  private phase: Phase = 'idle';
  private gen = 0;
  private view: CardView | null = null;
  private drag: DragController | null = null;
  private sheet: HTMLElement | null = null;
  private sheetTimer: gsap.core.Tween | null = null;
  private sheetOpenedAt = 0;
  private countdownTl: gsap.core.Timeline | null = null;
  private endTimer: number | null = null;
  private lastSecond = -1;
  private lastHurry = -1;
  private beatAcc = 0;
  private best = 0;
  private bestBeaten = false;
  private shownScore = 0;
  private ticking = false;

  constructor(deps: GameDeps) {
    this.deps = deps;
    const meter = (id: string, valId: string): MeterView => {
      const el = $(id);
      return { el, fill: el.querySelector('.m-fill') as HTMLElement, lag: el.querySelector('.m-lag') as HTMLElement, val: $(valId), shown: RULES.startCompliance };
    };
    this.meters = { c: meter('meterC', 'cVal'), p: meter('meterP', 'pVal') };
    this.mascot = new Mascot(this.screen);
    this.buttons.forEach((b) => b.addEventListener('click', () => this.decide(b.dataset.choice as Choice, null)));
  }

  get isRunning(): boolean {
    return this.phase !== 'idle';
  }

  // ======================================================================
  // Start, Countdown, Aufräumen
  // ======================================================================
  start(): void {
    this.cleanup();
    const seed = this.deps.params.seed ?? (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0;
    this.shift = new Shift(this.deps.requests, createRng(seed), this.deps.params.time ?? RULES.shiftTime);
    this.best = getBest();
    this.bestBeaten = false;
    this.shownScore = 0;
    this.scoreEl.textContent = '0';
    this.bestEl.textContent = this.best > 0 ? `Bestwert ${fmt(this.best)}` : '';
    this.bestEl.classList.remove('beaten');
    this.resetMeter('c', RULES.startCompliance);
    this.resetMeter('p', RULES.startProductivity);
    this.paintCombo(1, 0);
    this.paintClock();
    this.setBusy(true);
    audio.setIntensity(0, false);
    if (!this.ticking) { gsap.ticker.add(this.tick); this.ticking = true; }
    this.countdown();
  }

  private countdown(): void {
    this.phase = 'countdown';
    const wrap = document.createElement('div');
    wrap.className = 'countdown';
    const num = document.createElement('div');
    num.className = 'num';
    wrap.append(num);
    this.overlay.append(wrap);
    const tl = gsap.timeline({ onComplete: () => { wrap.remove(); this.countdownTl = null; audio.startMusic(); this.nextRequest(); } });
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
    this.shift = null;
    if (this.ticking) { gsap.ticker.remove(this.tick); this.ticking = false; }
    this.countdownTl?.kill(); this.countdownTl = null;
    if (this.endTimer !== null) { window.clearTimeout(this.endTimer); this.endTimer = null; }
    gsap.globalTimeline.timeScale(1);
    this.sheetTimer?.kill(); this.sheetTimer = null;
    this.sheet = null;
    this.drag?.destroy(); this.drag = null;
    this.view = null;
    this.overlay.replaceChildren();
    this.stage.querySelectorAll('.typing, .card.req').forEach((n) => { gsap.killTweensOf(n); n.remove(); });
    this.stack.querySelectorAll('.card.req').forEach((n) => { gsap.killTweensOf(n); n.remove(); });
    this.screen.classList.remove('flow', 'busy');
    this.timerPill.classList.remove('crit', 'paused');
    this.timerBar.classList.remove('warn', 'crit');
    this.buttons.forEach((b) => b.classList.remove('hot', 'dim'));
    gsap.killTweensOf([this.vignette, this.critVignette, this.ticker, this.flowBadge, this.app]);
    gsap.set([this.vignette, this.critVignette, this.ticker], { opacity: 0 });
    gsap.set(this.flowBadge, { opacity: 0, scale: 0.6 });
    gsap.set(this.app, { x: 0, y: 0, rotation: 0 });
    gsap.set(this.scaleEl, { rotation: 0 });
    this.deps.particles.clear();
    this.mascot.reset();
    audio.stopMusic(0.2);
    this.lastSecond = -1;
    this.lastHurry = -1;
    this.beatAcc = 0;
  }

  // ======================================================================
  // Uhr
  // ======================================================================
  private tick = (_t: number, deltaMs: number): void => {
    const s = this.shift;
    if (!s || s.over) return;
    if (this.phase !== 'intro' && this.phase !== 'open' && this.phase !== 'feedback') return;
    const dt = Math.min(0.1, deltaMs / 1000);
    const r = s.tick(dt, this.phase === 'open');
    this.paintClock();
    if (r.timeUp) { this.endRound(); return; }
    if (this.phase === 'open') {
      this.paintPatience();
      if (r.expired) { this.decide(null, null); return; }
    }
    // Eine Anzeige im roten Bereich: Herzschlag
    if (s.danger) {
      this.beatAcc += dt;
      if (this.beatAcc >= 0.85) { this.beatAcc = 0; audio.heartbeat(); }
    }
  };

  private paintClock(): void {
    const s = this.shift;
    const left = s ? s.timeLeft : RULES.shiftTime;
    const total = s ? s.shiftTime : RULES.shiftTime;
    const sec = Math.ceil(left);
    this.timerFill.style.transform = `scaleX(${Math.max(0, left / total)})`;
    if (sec === this.lastSecond) return;
    this.lastSecond = sec;
    this.timeVal.textContent = String(sec);
    const crit = sec <= 10;
    this.timerPill.classList.toggle('crit', crit);
    this.timerBar.classList.toggle('crit', crit);
    this.timerBar.classList.toggle('warn', !crit && sec <= 30);
    if (!s || this.phase === 'countdown' || this.phase === 'idle') return;
    if (sec === 15) audio.setTension(true);
    if (crit && sec > 0) {
      audio.tick();
      if (!motion.reduced) gsap.fromTo(this.timerPill, { scale: 1.18 }, { scale: 1, duration: 0.3, ease: 'power2.out' });
      if (sec === 10) banner(this.overlay, 'NOCH 10 SEKUNDEN', { tone: 'rose', small: true, at: 0.2 });
    }
  }

  private paintPatience(): void {
    const cur = this.shift?.current;
    const v = this.view;
    if (!cur || !v) return;
    const k = Math.max(0, cur.left / cur.patience);
    v.ringFg.style.strokeDashoffset = String(RING_C * (1 - k));
    v.root.classList.toggle('warn', k < 0.5);
    const hurry = cur.left <= 3;
    v.root.classList.toggle('hurry', hurry);
    if (hurry) {
      const sec = Math.ceil(cur.left);
      if (sec !== this.lastHurry) { this.lastHurry = sec; if (sec > 0) { audio.tick(); vibrate(8); } }
    }
  }

  // ======================================================================
  // Anfrage einblenden
  // ======================================================================
  private nextRequest(): void {
    const s = this.shift;
    if (!s) return;
    if (s.over) { this.endRound(); return; }
    const cur = s.next();
    if (!cur) return;
    this.phase = 'intro';
    this.lastHurry = -1;
    this.setBusy(true);
    this.timerPill.classList.remove('paused');

    // „… schreibt“
    const typing = document.createElement('div');
    typing.className = 'typing';
    const av = document.createElement('img');
    av.src = avatarSrc(cur.req.who);
    av.alt = '';
    const dots = document.createElement('span');
    dots.className = 'dots';
    dots.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
    typing.append(av, document.createTextNode(`${cur.req.name} schreibt`), dots);
    this.stage.append(typing);
    gsap.set(typing, { xPercent: -50, yPercent: -50 });
    gsap.fromTo(typing, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.2, ease: 'back.out(2)' });
    this.later(dur(0.5), () => {
      gsap.to(typing, { scale: 0.7, opacity: 0, duration: 0.12, onComplete: () => typing.remove() });
      this.showCard(cur);
    });
  }

  private showCard(cur: Incoming): void {
    const v = this.buildCard(cur);
    this.view = v;
    this.stack.append(v.root);
    audio.whoosh();
    if (cur.kind === 'rush') {
      audio.beep(false);
      banner(this.overlay, 'EILT!', { tone: 'rose', small: true, at: 0.24, hold: 0.5 });
    } else if (cur.kind === 'boss') {
      audio.reveal();
      banner(this.overlay, 'GESCHÄFTSFÜHRUNG', { sub: 'doppelte Wirkung', tone: 'amber', small: true, at: 0.24, hold: 0.6 });
    }
    this.say(`${cur.req.name}, ${cur.req.dept}: ${cur.req.msg}`);
    const rm = motion.reduced;
    gsap.fromTo(v.root, { y: rm ? 0 : 46, scale: rm ? 1 : 0.86, opacity: 0, rotation: rm ? 0 : -3 }, {
      y: 0, scale: 1, opacity: 1, rotation: 0, duration: rm ? 0.15 : 0.34, ease: 'back.out(1.7)',
      onComplete: () => {
        if (this.view !== v || this.phase !== 'intro') return;
        this.phase = 'open';
        this.setBusy(false);
        this.drag = new DragController(v.root, { fourWay: true, hold: false, noDown: true }, {
          canDrag: () => this.phase === 'open',
          onGrab: () => audio.grab(),
          onProgress: (_x, _y, p, d) => this.paintDrag(p, d),
          onCommit: (d, vx, vy) => {
            const c = DIR_CHOICE[d];
            if (c) this.decide(c, { vx, vy });
          },
        });
      },
    });
  }

  private buildCard(cur: Incoming): CardView {
    const { req, kind } = cur;
    const root = document.createElement('div');
    root.className = `card req${kind === 'rush' ? ' t-rush' : kind === 'boss' ? ' t-boss' : ''}`;

    const head = document.createElement('div');
    head.className = 'req-head';
    const avatar = document.createElement('div');
    avatar.className = 'avatar';
    const img = document.createElement('img');
    img.src = avatarSrc(req.who);
    img.alt = '';
    img.draggable = false;
    avatar.append(img);
    avatar.insertAdjacentHTML('beforeend',
      `<svg viewBox="0 0 68 68" aria-hidden="true"><circle class="bg" cx="34" cy="34" r="${RING_R}"/><circle class="fg" cx="34" cy="34" r="${RING_R}" stroke-dasharray="${RING_C}" stroke-dashoffset="0"/></svg>`);
    const who = document.createElement('div');
    who.className = 'req-who';
    const name = document.createElement('b');
    name.textContent = req.name;
    const dept = document.createElement('span');
    dept.textContent = req.dept;
    who.append(name, dept);
    head.append(avatar, who);
    if (kind !== 'normal') {
      const chip = document.createElement('span');
      chip.className = 'req-chip';
      chip.append(iconEl(kind === 'rush' ? 'bolt' : 'briefcase'), kind === 'rush' ? 'Eilt!' : 'Chefsache');
      head.append(chip);
    }

    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    const msg = document.createElement('p');
    msg.className = 'req-msg';
    msg.lang = 'de';
    msg.textContent = req.msg;
    bubble.append(msg);

    const hint = document.createElement('div');
    hint.className = 'req-hint';
    hint.setAttribute('aria-hidden', 'true');
    const hintPart = (ic: IconName, text: string, iconLast = false): HTMLElement => {
      const sp = document.createElement('span');
      if (iconLast) sp.append(text, iconEl(ic)); else sp.append(iconEl(ic), text);
      return sp;
    };
    hint.append(hintPart('arrowLeft', 'Verbieten'), hintPart('arrowUp', 'Mit Auflage'), hintPart('arrowRight', 'Freigeben', true));

    root.append(head, bubble, hint);
    const stamps = {} as Record<Choice, HTMLElement>;
    const glows = {} as Record<Choice, HTMLElement>;
    (['F', 'A', 'V'] as Choice[]).forEach((c) => {
      const st = document.createElement('div');
      st.className = `stamp ${STAMP_CLASS[c]}`;
      st.textContent = STAMP[c];
      const g = document.createElement('div');
      g.className = `glow ${GLOW_CLASS[c]}`;
      root.append(g, st);
      stamps[c] = st;
      glows[c] = g;
    });
    gsap.set(stamps.A, { xPercent: -50, rotation: -4 });
    return { root, stamps, glows, ringFg: root.querySelector('.fg') as SVGCircleElement };
  }

  /** Beim Ziehen: Stempel und Rand der anvisierten Entscheidung einblenden, Button hervorheben */
  private paintDrag(progress: number, dir: Dir | null): void {
    const v = this.view;
    if (!v) return;
    const target = dir ? DIR_CHOICE[dir] ?? null : null;
    const k = Math.min(1, Math.max(0, progress));
    (['F', 'A', 'V'] as Choice[]).forEach((c) => {
      const on = c === target ? k : 0;
      v.stamps[c].style.opacity = String(on);
      v.glows[c].style.opacity = String(on);
    });
    this.buttons.forEach((b) => {
      const hot = !!target && b.dataset.choice === target && k > 0.6;
      b.classList.toggle('hot', hot);
      b.classList.toggle('dim', !!target && k > 0.6 && !hot);
    });
  }

  // ======================================================================
  // Entscheidung
  // ======================================================================
  decide(choice: Choice | null, vel: { vx: number; vy: number } | null): void {
    const s = this.shift;
    const v = this.view;
    if (!s || !v || this.phase !== 'open') return;
    const res = s.answer(choice);
    if (!res) return;
    this.phase = 'feedback';
    this.setBusy(true);
    this.drag?.freeze();
    this.drag?.destroy(); this.drag = null;
    this.buttons.forEach((b) => b.classList.remove('hot', 'dim'));
    v.root.classList.remove('hurry', 'warn');
    audio.setIntensity(res.streak, res.balance);
    this.paintCombo(res.combo, res.streak);
    const center = this.cardCenter();
    if (res.verdict === 'correct') this.onCorrect(res, v, vel, center);
    else this.onMiss(res, v, center);
    if (res.balanceChanged) { if (res.balance) this.enterBalance(); else this.exitBalance(); }
    this.applyMeters(res, center);
  }

  private cardCenter(): { x: number; y: number } {
    const r = (this.view?.root ?? this.stack).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  private slamStamp(v: CardView, c: Choice, then: () => void): void {
    (['F', 'A', 'V'] as Choice[]).forEach((o) => {
      v.stamps[o].style.opacity = o === c ? '1' : '0';
      v.glows[o].style.opacity = o === c ? '1' : '0';
    });
    if (motion.reduced) { then(); return; }
    gsap.fromTo(v.stamps[c], { scale: 2.4 }, { scale: 1, duration: 0.13, ease: 'power4.in', onComplete: then });
  }

  private onCorrect(res: AnswerResult, v: CardView, vel: { vx: number; vy: number } | null, pos: { x: number; y: number }): void {
    const c = res.choice as Choice;
    const dir = CHOICE_DIR[c];
    const el = v.root;
    this.view = null;
    this.slamStamp(v, c, () => {
      audio.stamp('plain');
      vibrate(15);
      const p = this.deps.particles;
      p.burst(pos.x, pos.y, { count: 22 + res.combo * 10, colors: COLORS[c], speed: 480 + res.combo * 60 });
      ring(this.overlay, pos.x, pos.y, TONE[c], 240 + res.combo * 30);
      if (res.kind !== 'normal') ring(this.overlay, pos.x, pos.y, 'amber', 380, 0.08);
    });
    audio.swipe(dir);
    audio.pling(res.streak);
    this.detach(el);
    const w = this.app.getBoundingClientRect().width;
    const fly = dir === 'up'
      ? { y: -640, x: (vel?.vx ?? 0) * 0.1, rotation: 6 }
      : { x: (dir === 'right' ? 1 : -1) * (w + 160), y: (vel?.vy ?? 0) * 0.08 - 30, rotation: dir === 'right' ? 22 : -22 };
    gsap.to(el, { ...fly, opacity: 0.2, duration: dur(0.42), delay: 0.2, ease: 'power2.in', onComplete: () => el.remove() });

    this.popScore(`+${fmt(res.points)}`, pos.x, pos.y - 20, false);
    this.showTicker(res.req.best === 'A' && res.req.au ? `Ja, aber ${res.req.au}` : res.req.e, 'green');
    this.say(`Richtig. ${res.req.e}`);
    if (res.comboUp) {
      audio.combo(res.combo >= RULES.comboMax ? 2 : 1);
      banner(this.overlay, `SERIE ×${res.combo}`, { tone: 'green', small: true, at: 0.3, hold: 0.55 });
      this.mascot.react('happy', 1.7);
    }
    if (res.end) { this.later(dur(0.7), () => this.endRound()); return; }
    this.later(dur(1.05), () => this.afterFeedback());
  }

  /** Falsch, zu vorsichtig oder zu langsam: Karte bleibt liegen, Erklärung als Sheet, Uhr steht */
  private onMiss(res: AnswerResult, v: CardView, pos: { x: number; y: number }): void {
    const el = v.root;
    const partial = res.verdict === 'partial';
    const timeout = res.verdict === 'timeout';
    (['F', 'A', 'V'] as Choice[]).forEach((o) => { v.stamps[o].style.opacity = '0'; v.glows[o].style.opacity = '0'; });
    v.glows[partial ? 'A' : 'V'].style.opacity = '1';
    gsap.to(el, { x: 0, y: 0, rotation: 0, rotationX: 0, rotationY: 0, duration: 0.45, ease: 'elastic.out(1, 0.55)' });

    const stamp = document.createElement('div');
    stamp.className = 'stamp stamp-self';
    stamp.textContent = timeout ? 'Selbst gemacht' : partial ? 'Zu vorsichtig' : res.choice === 'F' ? 'Riskant!' : 'Ausgebremst!';
    if (partial) { stamp.style.background = 'var(--amber-500)'; stamp.style.borderColor = 'var(--amber-700)'; stamp.style.color = 'var(--ink)'; }
    else if (!timeout) { stamp.style.background = 'var(--red)'; stamp.style.borderColor = 'var(--red-d)'; }
    el.append(stamp);
    gsap.set(stamp, { xPercent: -50, rotation: -10, opacity: 1 });
    gsap.fromTo(stamp, { scale: 3, opacity: 0 }, {
      scale: 1, opacity: 1, duration: 0.18, ease: 'power4.in',
      onComplete: () => {
        if (partial) { audio.stamp('plain'); vibrate(20); return; }
        audio.fine();
        vibrate([60, 40, 60]);
        shake(this.app, 12, 0.4);
        flash(this.overlay, 'rose', 0.28);
        gsap.fromTo(this.vignette, { opacity: 1 }, { opacity: 0, duration: 0.7, ease: 'power2.out' });
      },
    });
    if (partial && res.points) this.popScore(`+${fmt(res.points)}`, pos.x, pos.y - 20, false);
    this.mascot.react(partial ? 'explain' : 'shock', 0);
    if (res.end) { this.later(dur(0.9), () => this.endRound()); return; }
    this.openSheet(res);
  }

  private openSheet(res: AnswerResult): void {
    const { req } = res;
    const partial = res.verdict === 'partial';
    const timeout = res.verdict === 'timeout';
    const fb = document.createElement('div');
    fb.className = `sheet${partial ? ' amber' : ''}`;
    fb.setAttribute('role', 'status');
    const head = document.createElement('div');
    head.className = 'sheet-head';
    const ic = document.createElement('span');
    ic.className = 'sheet-ico';
    ic.append(iconEl(timeout ? 'alarm' : 'alert'));
    const b = document.createElement('b');
    b.textContent = timeout ? `Zu langsam – ${req.name} macht’s einfach selbst` : `Besser: ${LABEL[req.best]}`;
    head.append(ic, b);
    const p = document.createElement('p');
    const lead = timeout ? `Richtig wäre: ${LABEL[req.best]}. ` : '';
    p.textContent = lead + (req.best === 'A' && req.au ? `Ja, aber ${req.au} ` : '') + req.e;
    const delta = document.createElement('div');
    delta.className = 'delta';
    const chip = (ico: IconName, label: string, d: number): void => {
      if (!d) return;
      const sp = document.createElement('span');
      sp.className = d < 0 ? 'neg' : 'pos';
      sp.append(iconEl(ico), `${label} ${d > 0 ? '+' : '−'}${Math.abs(d)}`);
      delta.append(sp);
    };
    chip('shield', 'Compliance', res.dc);
    chip('trend', 'Produktivität', res.dp);
    const tap = document.createElement('span');
    tap.className = 'tap';
    tap.textContent = 'Uhr steht · Antippen = weiter';
    const bar = document.createElement('div');
    bar.className = 'bar';
    fb.append(head, p, delta, tap, bar);
    this.overlay.append(fb);
    this.sheet = fb;
    this.sheetOpenedAt = performance.now();
    this.phase = 'paused';
    this.timerPill.classList.add('paused');
    // Querformat: die Erklärung steht neben der Karte, die Figur bleibt unten
    this.mascot.lift(fit.land ? 0 : Math.max(0, fb.offsetHeight - parseFloat(getComputedStyle(this.mascot.el).bottom) - 10));
    fb.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.dismissSheet(); });
    this.view?.root.addEventListener('pointerdown', () => this.dismissSheet());
    gsap.fromTo(fb, { yPercent: 105 }, { yPercent: 0, duration: dur(0.34), delay: 0.2, ease: 'power3.out' });
    this.say(`${timeout ? 'Zu langsam' : partial ? 'Zu vorsichtig' : 'Falsch'}. Besser: ${LABEL[req.best]}. ${req.e}`);
    this.sheetTimer = gsap.fromTo(bar, { scaleX: 1 }, {
      scaleX: 0, duration: dur(5.5), ease: 'none', delay: 0.2,
      onComplete: () => this.dismissSheet(true),
    });
  }

  /** Erklärung schließen → Karte fällt weg, weiter */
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
    const el = this.view?.root;
    this.view = null;
    if (el) {
      this.detach(el);
      gsap.to(el, { y: '+=420', rotation: -14, opacity: 0, duration: dur(0.35), ease: 'power2.in', onComplete: () => el.remove() });
    }
    this.phase = 'feedback';
    this.later(dur(0.15), () => this.afterFeedback());
  }

  private afterFeedback(): void {
    const s = this.shift;
    if (!s) return;
    if (s.over) { this.endRound(); return; }
    const ev = s.takeEvent();
    if (ev) this.showEvent(ev);
    else this.nextRequest();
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

  private applyMeters(res: AnswerResult, origin: { x: number; y: number }): void {
    const s = this.shift;
    if (!s) return;
    const jobs: [MeterKey, number, number][] = [['c', s.compliance, res.dc], ['p', s.productivity, res.dp]];
    for (const [k, value, d] of jobs) {
      if (!d) continue;
      if (d > 0) this.sendOrbs(k, origin, d, () => this.setMeter(k, value, d));
      else this.later(0.16, () => this.setMeter(k, value, d));
    }
    // Waage neigt sich zur stärkeren Seite
    const tilt = Math.max(-26, Math.min(26, (s.productivity - s.compliance) * 0.5));
    gsap.to(this.scaleEl, { rotation: tilt, duration: 0.6, delay: 0.3, ease: 'elastic.out(1, 0.5)' });
    gsap.to(this.critVignette, { opacity: s.danger ? 1 : 0, duration: 0.4 });
  }

  /** Leuchtpunkte fliegen von der Karte zur Anzeige */
  private sendOrbs(k: MeterKey, origin: { x: number; y: number }, amount: number, done: () => void): void {
    const m = this.meters[k];
    const r = m.el.getBoundingClientRect();
    const from = this.toLocal(origin.x, origin.y);
    const to = this.toLocal(r.left + r.width * Math.min(0.95, m.shown / 100), r.bottom - 7);
    const n = motion.reduced ? 0 : Math.min(7, 2 + Math.ceil(amount / 3));
    if (!n) { this.later(0.2, done); return; }
    for (let i = 0; i < n; i++) {
      const o = document.createElement('div');
      o.className = `orb passive ${k}`;
      this.overlay.append(o);
      const sx = from.x + (Math.random() - 0.5) * 90;
      const sy = from.y + (Math.random() - 0.5) * 70;
      const d = 0.46 + Math.random() * 0.12;
      const delay = 0.12 + i * 0.045;
      gsap.set(o, { x: sx, y: sy, scale: 0 });
      gsap.to(o, { scale: 1, duration: 0.12, delay });
      gsap.to(o, { x: to.x, duration: d, delay, ease: 'power1.in' });
      gsap.to(o, {
        y: to.y, duration: d, delay, ease: 'back.in(1.6)',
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
    const pop = document.createElement('div');
    pop.className = `pop passive ${loss ? 'neg' : k}`;
    pop.style.fontSize = '20px';
    pop.textContent = `${loss ? '−' : '+'}${Math.abs(delta)}`;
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
    const r = this.scaleEl.getBoundingClientRect();
    this.deps.particles.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 46, colors: ['#ffb30f', '#ffd375', '#6182b6', '#ffffff'], speed: 520 });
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
    const dim = document.createElement('div');
    dim.className = 'event-dim';
    const card = document.createElement('div');
    card.className = `event ${quarter ? 'p' : 'c'}`;
    const ico = document.createElement('div');
    ico.className = 'event-ico';
    ico.append(iconEl(quarter ? 'trend' : 'shield'));
    const small = document.createElement('small');
    small.textContent = 'Ereignis';
    const h = document.createElement('h3');
    h.textContent = quarter ? 'Quartalsbericht' : 'Stichprobe der Aufsicht';
    const verdict = document.createElement('div');
    verdict.className = `verdict ${ev.passed ? 'ok' : 'no'}`;
    verdict.textContent = quarter ? (ev.passed ? 'Ziele erreicht' : 'Ziele verfehlt') : (ev.passed ? 'Bestanden' : 'Beanstandet');
    const p = document.createElement('p');
    const label = quarter ? 'Produktivität' : 'Compliance';
    const need = quarter ? RULES.quarterNeed : RULES.auditNeed;
    p.textContent = ev.passed ? `${label} bei ${ev.value}: +${fmt(ev.points)} Punkte` : `${label} bei ${ev.value} – ab ${need} hätte es Punkte gegeben.`;
    card.append(ico, small, h, verdict, p);
    dim.append(card);
    this.overlay.append(dim);
    audio.reveal();
    this.say(`${h.textContent}: ${verdict.textContent}. ${p.textContent}`);
    let closed = false;
    const close = (): void => {
      if (closed) return;
      closed = true;
      tl.kill();
      this.timerPill.classList.remove('paused');
      gsap.to(dim, { opacity: 0, duration: 0.2, onComplete: () => dim.remove() });
      if (ev.points) {
        const r = card.getBoundingClientRect();
        this.popScore(`+${fmt(ev.points)}`, r.left + r.width / 2, r.top + r.height / 2, false);
      }
      this.phase = 'feedback';
      this.later(dur(0.25), () => this.nextRequest());
    };
    const tl = gsap.timeline({ onComplete: close });
    tl.fromTo(dim, { opacity: 0 }, { opacity: 1, duration: 0.18 })
      .fromTo(card, { scale: 0.6, y: 40, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 0.34, ease: 'back.out(1.8)' }, '<')
      .fromTo([p, verdict], { opacity: 0 }, { opacity: 0, duration: dur(0.45) })
      .fromTo(verdict, { scale: 3, opacity: 0 }, {
        scale: 1, opacity: 1, duration: 0.16, ease: 'power4.in',
        onComplete: () => {
          const r = verdict.getBoundingClientRect();
          if (ev.passed) {
            audio.gold();
            vibrate(20);
            this.deps.particles.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 60, speed: 600 });
            ring(this.overlay, r.left + r.width / 2, r.top + r.height / 2, 'green', 320);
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
    const s = this.shift;
    if (!s || this.phase === 'ending') return;
    this.phase = 'ending';
    this.setBusy(true);
    this.sheetTimer?.kill(); this.sheetTimer = null;
    if (this.sheet) { const fb = this.sheet; this.sheet = null; gsap.to(fb, { yPercent: 105, duration: 0.2, onComplete: () => fb.remove() }); }
    this.drag?.destroy(); this.drag = null;
    this.timerPill.classList.remove('paused');
    this.paintClock();
    audio.stopMusic(0.8);
    audio.gameOver();
    this.deps.particles.ambient(false);
    gsap.to(this.critVignette, { opacity: 0, duration: 0.3 });
    if (this.view) {
      const el = this.view.root;
      this.view = null;
      gsap.to(el, { y: '+=380', rotation: 18, opacity: 0, duration: 1.1, ease: 'power2.in' });
    }
    const reason = s.endReason ?? 'time';
    const text = reason === 'compliance' ? 'BUSSGELD!' : reason === 'productivity' ? 'STILLSTAND!' : 'SCHICHTENDE!';
    const wrap = document.createElement('div');
    wrap.className = 'final-stamp passive';
    const st = document.createElement('div');
    st.className = 'stamp';
    st.textContent = text;
    if (reason !== 'time') { st.style.background = 'var(--red)'; st.style.borderColor = 'var(--red-d)'; }
    wrap.append(st);
    this.overlay.append(wrap);
    if (!motion.reduced) gsap.globalTimeline.timeScale(0.3);
    gsap.fromTo(st, { scale: 3, opacity: 0 }, {
      scale: 1, opacity: 1, duration: 0.12, ease: 'power4.in',
      onComplete: () => {
        audio.stamp();
        shake(this.app, 8, 0.3);
        if (reason === 'time') {
          const r = st.getBoundingClientRect();
          this.deps.particles.burst(r.left + r.width / 2, r.top + r.height / 2, { count: 70, speed: 620 });
        } else flash(this.overlay, 'rose', 0.35);
      },
    });
    this.mascot.react(reason === 'time' ? 'happy' : 'shock', 0);
    this.say(`Runde vorbei: ${text}`);
    const summary = s.summary();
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
  private setBusy(on: boolean): void {
    this.screen.classList.toggle('busy', on);
  }

  private paintCombo(combo: number, streak: number): void {
    const prev = this.comboEl.textContent;
    this.comboEl.textContent = `×${combo}`;
    const filled = combo >= RULES.comboMax ? RULES.comboStep : streak % RULES.comboStep;
    Array.from(this.streakEl.children).forEach((d, i) => d.classList.toggle('on', i < filled));
    if (prev !== this.comboEl.textContent && combo > 1 && !motion.reduced) {
      gsap.fromTo(this.comboEl, { scale: 1.6, rotation: -8 }, { scale: 1, rotation: 0, duration: 0.5, ease: 'elastic.out(1.2, 0.4)' });
    }
  }

  private setScore(): void {
    const s = this.shift;
    if (!s) return;
    const target = s.score;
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

  private toLocal(x: number, y: number): { x: number; y: number } {
    const r = this.app.getBoundingClientRect();
    return { x: x - r.left, y: y - r.top };
  }

  private popScore(text: string, cx: number, cy: number, negative: boolean): void {
    const el = document.createElement('div');
    el.className = `pop passive${negative ? ' neg' : ''}`;
    el.textContent = text;
    this.overlay.append(el);
    const from = this.toLocal(cx, cy);
    const sr = this.scoreEl.getBoundingClientRect();
    const to = this.toLocal(sr.left + sr.width / 2, sr.top + sr.height / 2);
    gsap.set(el, { x: from.x, y: from.y, xPercent: -50, yPercent: -50 });
    gsap.timeline({ onComplete: () => { el.remove(); this.setScore(); } })
      .fromTo(el, { scale: 0.4, opacity: 0 }, { scale: 1.3, opacity: 1, duration: 0.18, ease: 'back.out(3)' })
      .to(el, { scale: 1, duration: 0.1 })
      .to(el, { x: to.x, y: to.y, scale: 0.5, opacity: 0.5, duration: 0.42, ease: 'power2.in' });
  }

  private showTicker(text: string, tone: 'green' | 'amber'): void {
    const sp = document.createElement('span');
    const ok = document.createElement('b');
    ok.textContent = 'Richtig! ';
    sp.append(ok, text);
    this.ticker.classList.toggle('amber', tone === 'amber');
    this.ticker.replaceChildren(iconEl('checkCircle'), sp);
    this.ticker.classList.toggle('beside', this.mascot.isVisible);
    gsap.killTweensOf(this.ticker);
    gsap.fromTo(this.ticker, { opacity: 0, y: 8, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.22, ease: 'back.out(2)' });
    gsap.to(this.ticker, { opacity: 0, duration: 0.4, delay: 3.4 });
  }

  /** Abfliegende Karte aus dem Stapel lösen, damit die nächste sofort Platz hat */
  private detach(el: HTMLElement): void {
    if (el.parentElement !== this.stack) return;
    const w = el.offsetWidth;
    const hgt = el.offsetHeight;
    el.style.left = `${this.stack.offsetLeft}px`;
    el.style.top = `${this.stack.offsetTop}px`;
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    el.style.width = `${w}px`;
    el.style.height = `${hgt}px`;
    el.style.pointerEvents = 'none';
    this.stage.insertBefore(el, this.stack.nextSibling);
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
  // Tastatur: ← Verbieten · ↑ Mit Auflage · → Freigeben (auch 1 · 2 · 3)
  // ======================================================================
  onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (this.sheet) {
      if (['Enter', ' ', 'Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); this.dismissSheet(); }
      return;
    }
    if (this.phase !== 'open') return;
    const map: Record<string, Choice> = { ArrowLeft: 'V', ArrowUp: 'A', ArrowRight: 'F', '1': 'V', '2': 'A', '3': 'F' };
    const c = map[e.key];
    if (c) { e.preventDefault(); this.decide(c, null); }
  }
}
