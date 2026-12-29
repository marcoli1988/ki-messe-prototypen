import { fit } from '../fx/fit.ts';
/*
 * Rundensteuerung (UI-Zustandsmaschine) – verbindet GameSession (Logik) mit Karten-DOM, Physik, FX und Audio.
 *
 * Phasen:  idle → countdown → intro ⇄ ready → resolving → (feedback | consequence) → intro … → ending → idle
 * Regeln:  Entscheidungen nur in „ready“ (bzw. intro wird sofort abgeschlossen), nie doppelt;
 *          der Timer läuft während der Runde weiter (auch bei Konsequenz-Akten); nur während der kurzen,
 *          automatisch endenden Erklärung nach einem Fehler steht die Uhr, damit man sie lesen kann.
 */
import { gsap } from 'gsap';
import type { CardData, Dir } from '../data/types.ts';
import { ANSWER_LABEL, RISK_BY_DIR, RISK_LABEL, answerForDir } from '../data/types.ts';
import { RULES } from '../game/config.ts';
import type { Params } from '../game/params.ts';
import { GameSession, type Active, type AnswerResult, type Mode, type RoundSummary } from '../game/session.ts';
import { getBest } from '../game/storage.ts';
import { audio } from '../fx/audio.ts';
import { banner, flash, ring } from '../fx/celebrate.ts';
import { vibrate } from '../fx/haptics.ts';
import { dur, motion } from '../fx/motion.ts';
import type { Particles } from '../fx/particles.ts';
import { shake } from '../fx/shake.ts';
import { createCardView, updateRushRing, type CardRefs } from './cardView.ts';
import { iconEl } from './icons.ts';
import { DragController } from './drag.ts';
import { Hud } from './hud.ts';
import { Mascot } from './mascot.ts';

type Phase = 'idle' | 'countdown' | 'intro' | 'ready' | 'resolving' | 'feedback' | 'consequence' | 'ending';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const TOOLTIPS: Record<string, (mode: Mode) => string> = {
  risk: () => 'Risikokarte: Wisch in die passende Richtung – oder tipp auf ein Feld.',
  rush: () => 'Eilkarte: Du hast nur wenige Sekunden!',
  boss: () => 'Chef:innen-Karte: Druck von oben, mehr Punkte – aber oft trotzdem Haftung.',
  trick: () => 'Trickkarte: Gedrückt halten zeigt ein verstecktes Detail. Die Uhr läuft weiter!',
  gold: (m) => (m === 'classic' ? 'Goldkarte: ×3 Punkte und +3 Sekunden!' : 'Goldkarte: ×3 Punkte!'),
};

export interface GameDeps {
  cards: CardData[];
  params: Params;
  particles: Particles;
  onEnd(summary: RoundSummary): void;
}

export class GameController {
  private readonly deps: GameDeps;
  private readonly app = $<HTMLElement>('app');
  private readonly screen = $<HTMLElement>('screen-game');
  private readonly stage = $<HTMLElement>('stage');
  private readonly stack = $<HTMLElement>('stack');
  private readonly backs: HTMLElement[];
  private readonly tooltip = $<HTMLElement>('tooltip');
  private readonly ticker = $<HTMLElement>('ticker');
  private readonly joker = $<HTMLButtonElement>('joker');
  private readonly jokerCost = $<HTMLElement>('jokerCost');
  private readonly overlay = $<HTMLElement>('overlay');
  private readonly vignette = $<HTMLElement>('vignette');
  private readonly critVignette = $<HTMLElement>('critVignette');
  private readonly live = $<HTMLElement>('live');
  private readonly dirButtons: HTMLButtonElement[];
  private readonly hud = new Hud();
  private readonly mascot = new Mascot($<HTMLElement>('screen-game'));

  private session: GameSession | null = null;
  private phase: Phase = 'idle';
  private active: Active | null = null;
  private view: CardRefs | null = null;
  private drag: DragController | null = null;
  private introTl: gsap.core.Timeline | null = null;
  private feedbackTimer: gsap.core.Tween | null = null;
  private feedbackEl: HTMLElement | null = null;
  /** Uhr steht, während ein Tooltip einen neuen Kartentyp erklärt */
  private tooltipHold = false;
  private consequenceEl: HTMLElement | null = null;
  private consequenceReadyAt = 0;
  private hintEl: HTMLElement | null = null;
  private introduced = new Set<string>();
  private beatAcc = 0;
  private running = false;
  private mode: Mode = 'classic';
  private endTimer: number | null = null;
  private tooltipTween: gsap.core.Tween | null = null;
  private lastRushSecond = -1;
  /** Bestwert des Geräts als Ziel der Runde */
  private best = 0;
  private bestBeaten = false;
  private lastMult = 1;
  private countdownTl: gsap.core.Timeline | null = null;
  /** Runden-Generation: verhindert, dass verzögerte Aufrufe einer alten Runde in die neue funken */
  private gen = 0;

  constructor(deps: GameDeps) {
    this.deps = deps;
    this.backs = Array.from(this.stack.querySelectorAll<HTMLElement>('.card.back')).reverse(); // [b1, b2]
    this.dirButtons = Array.from(this.stage.querySelectorAll<HTMLButtonElement>('.dir'));

    $<HTMLButtonElement>('btnNo').addEventListener('click', () => this.decide('left', null));
    $<HTMLButtonElement>('btnYes').addEventListener('click', () => this.decide('right', null));
    this.dirButtons.forEach((b) => b.addEventListener('click', () => this.decide(b.dataset.dir as Dir, null)));
    this.joker.addEventListener('click', () => this.useJoker());
    this.tooltip.addEventListener('click', () => this.hideTooltip());
    gsap.set(this.tooltip, { xPercent: -50 });
  }

  get isRunning(): boolean {
    return this.phase !== 'idle';
  }

  // ======================================================================
  // Rundenstart / -ende
  // ======================================================================
  start(mode: Mode): void {
    this.cleanup();
    const p = this.deps.params;
    this.mode = mode;
    this.session = new GameSession(this.deps.cards, {
      mode,
      seed: p.seed ?? (Date.now() & 0x7fffffff),
      startTime: p.time ?? RULES.startTime,
      maxDuration: p.time ? Math.max(RULES.maxDuration, p.time + 5) : RULES.maxDuration,
      forceType: p.forceType,
    });
    this.screen.classList.toggle('sudden', mode === 'sudden');
    this.jokerCost.textContent = mode === 'classic' ? '−5 s' : `${RULES.suddenJokerPoints} P.`;
    this.hud.reset(mode, this.session.displayTime);
    this.best = getBest(mode);
    this.bestBeaten = false;
    this.lastMult = 1;
    this.hud.setBest(this.best);
    this.joker.disabled = true;
    gsap.set(this.backs[0], { y: 12, scale: 0.95, opacity: 1 });
    gsap.set(this.backs[1], { y: 24, scale: 0.9, opacity: 1 });
    audio.setIntensity(0, false);
    this.running = true;
    gsap.ticker.add(this.update);
    if (p.fast) this.begin();
    else this.countdown();
  }

  private countdown(): void {
    this.phase = 'countdown';
    const wrap = document.createElement('div');
    wrap.className = 'countdown';
    const num = document.createElement('div');
    num.className = 'num';
    wrap.append(num);
    this.overlay.append(wrap);
    const tl = gsap.timeline({ onComplete: () => { wrap.remove(); this.countdownTl = null; this.begin(); } });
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

  private begin(): void {
    if (!this.session) return;
    audio.startMusic();
    this.nextCard();
  }

  /** Alles zurücksetzen (Nochmal / Modus wechseln / Abbruch) */
  cleanup(): void {
    this.gen++;
    this.running = false;
    this.countdownTl?.kill(); this.countdownTl = null;
    gsap.killTweensOf(this.stack);
    gsap.set(this.stack, { clearProps: 'transform' });
    gsap.ticker.remove(this.update);
    gsap.globalTimeline.timeScale(1);
    if (this.endTimer !== null) { window.clearTimeout(this.endTimer); this.endTimer = null; }
    this.introTl?.kill(); this.introTl = null;
    this.feedbackTimer?.kill(); this.feedbackTimer = null;
    this.tooltipTween?.kill();
    this.drag?.destroy(); this.drag = null;
    this.stage.querySelectorAll('.card:not(.back)').forEach((n) => { gsap.killTweensOf(n); n.remove(); });
    this.overlay.querySelectorAll(':scope > *').forEach((n) => { gsap.killTweensOf(n); n.remove(); });
    this.consequenceEl = null;
    this.feedbackEl = null;
    this.hintEl?.remove(); this.hintEl = null;
    this.view = null;
    this.active = null;
    this.session = null;
    this.phase = 'idle';
    this.introduced.clear();
    this.beatAcc = 0;
    this.lastRushSecond = -1;
    this.screen.classList.remove('flow', 'risk-mode', 'busy');
    this.mascot.reset();
    this.hud.setCrit(false);
    gsap.set([this.vignette, this.critVignette, this.ticker, this.tooltip], { opacity: 0 });
    this.tooltip.classList.remove('show');
    this.tooltipHold = false;
    this.deps.particles.clear();
    audio.stopMusic(0.2);
  }

  // ======================================================================
  // Spielschleife
  // ======================================================================
  private update = (_t: number, deltaMs: number): void => {
    const s = this.session;
    if (!s || !this.running) return;
    if (this.phase === 'idle' || this.phase === 'countdown' || this.phase === 'ending') return;
    const dt = Math.min(0.25, deltaMs / 1000);
    // Während der Fehler-Erklärung steht die Uhr (endet nach wenigen Sekunden von selbst)
    // … und solange der Tooltip einen neuen Kartentyp erklärt
    const res = this.phase === 'feedback' || this.tooltipHold ? { rushTimeout: null, ended: false } : s.tick(dt);
    const t = s.displayTime;
    this.hud.updateTime(t, this.mode);

    // Eilkarte: Ring + Ticken
    if (this.active?.kind === 'card' && this.active.rushTotal !== null && this.view && !this.active.resolved) {
      updateRushRing(this.view, this.active.rushLeft ?? 0, this.active.rushTotal);
      const sec = Math.ceil(this.active.rushLeft ?? 0);
      if (sec !== this.lastRushSecond) { this.lastRushSecond = sec; if (sec > 0) audio.tick(); }
    }
    if (res.rushTimeout) this.resolve(res.rushTimeout, null, null);

    // Letzte 10 Sekunden: Herzschlag
    const crit = t <= 10 && !s.ended;
    this.hud.setCrit(crit);
    if (crit) {
      this.beatAcc += dt;
      const interval = t < 5 ? 0.55 : 0.85;
      if (this.beatAcc >= interval) { this.beatAcc = 0; this.heartbeat(); }
    } else {
      this.beatAcc = 0.6;
      if (Number(gsap.getProperty(this.critVignette, 'opacity')) > 0 && !gsap.isTweening(this.critVignette)) gsap.to(this.critVignette, { opacity: 0, duration: 0.3 });
    }

    if (s.ended && this.phase !== ('ending' as Phase)) this.endRound();
  };

  private heartbeat(): void {
    audio.heartbeat();
    vibrate(8);
    this.hud.pulseTimer();
    gsap.fromTo(this.critVignette, { opacity: 1 }, { opacity: 0.25, duration: 0.5, ease: 'power2.out' });
    if (!motion.reduced) gsap.fromTo(this.stack, { scale: 1.015 }, { scale: 1, duration: 0.3, ease: 'power2.out' });
  }

  // ======================================================================
  // Karten
  // ======================================================================
  private nextCard(): void {
    const s = this.session;
    if (!s || s.ended || this.phase === 'ending') return;
    this.hideHint();
    const a = s.next();
    this.active = a;
    if (a.kind === 'consequence') { this.showConsequence(); return; }
    const card = a.card;
    this.screen.classList.toggle('risk-mode', card.type === 'risk');
    this.lastRushSecond = -1;

    const view = createCardView(card);
    this.view = view;
    this.stack.append(view.root);
    if (view.ringFg && a.rushTotal) updateRushRing(view, a.rushTotal, a.rushTotal);

    this.drag = new DragController(view.root, { fourWay: card.type === 'risk', hold: card.type === 'trick' }, {
      canDrag: () => {
        if (this.phase === 'intro') this.introTl?.progress(1);
        return this.phase === 'ready';
      },
      onProgress: (x, y, p, d) => this.paintDrag(x, y, p, d),
      onCommit: (d, vx, vy) => this.decide(d, { vx, vy }),
      onGrab: () => audio.grab(),
      onHold: () => this.revealDetail(),
      onHoldState: (h) => this.holdState(h),
    });

    // Intro: Karte rückt vom Stapel nach vorne, Stapel rückt nach
    this.phase = 'intro';
    this.joker.disabled = true;
    const flow = s.flow;
    const d = dur(flow ? 0.18 : 0.26);
    this.introTl?.kill();
    const tl = gsap.timeline({ onComplete: () => this.onIntroDone() });
    tl.fromTo(view.root, { y: 12, scale: 0.95, opacity: 0.4, rotation: 0 }, { y: 0, scale: 1, opacity: 1, duration: d, ease: 'back.out(1.6)' }, 0);
    tl.fromTo(this.backs[0], { y: 24, scale: 0.9 }, { y: 12, scale: 0.95, duration: d, ease: 'power2.out' }, 0);
    tl.fromTo(this.backs[1], { y: 34, scale: 0.85, opacity: 0 }, { y: 24, scale: 0.9, opacity: 1, duration: d, ease: 'power2.out' }, 0);
    this.introTl = tl;

    // Mini-Tooltip beim ersten Auftauchen eines Sondertyps
    if (card.type !== 'standard' && !this.introduced.has(card.type) && !this.deps.params.fast) {
      this.introduced.add(card.type);
      this.showTooltip(TOOLTIPS[card.type]?.(this.mode) ?? '');
    }
    this.say(`${card.text}${card.type === 'risk' ? ' Welche Risikoklasse?' : ' Hilfe oder Haftung?'}`);
  }

  private onIntroDone(): void {
    this.introTl = null;
    if (this.phase !== 'intro') return;
    this.phase = 'ready';
    this.joker.disabled = !this.session || this.session.jokerUsed;
  }

  /** Stempel + Glow beim Ziehen */
  private paintDrag(_x: number, _y: number, p: number, d: Dir | null): void {
    const v = this.view;
    const c = this.active?.kind === 'card' ? this.active.card : null;
    if (!v || !c || this.phase !== 'ready') return;
    const k = Math.min(1, Math.max(0, (p - 0.12) / 0.88));
    if (c.type === 'risk') {
      const label = d ? RISK_LABEL[RISK_BY_DIR[d]] : '';
      if (v.stampRisk.textContent !== label) v.stampRisk.textContent = label;
      v.stampRisk.style.opacity = d ? String(k) : '0';
      v.glowRisk.style.opacity = String(k);
      this.dirButtons.forEach((b) => b.classList.toggle('hot', !!d && p > 0.55 && b.dataset.dir === d));
    } else {
      v.stampYes.style.opacity = d === 'right' ? String(k) : '0';
      v.stampNo.style.opacity = d === 'left' ? String(k) : '0';
      v.glowYes.style.opacity = d === 'right' ? String(k) : '0';
      v.glowNo.style.opacity = d === 'left' ? String(k) : '0';
    }
  }

  private holdState(holding: boolean): void {
    const ring = this.view?.holdRing;
    if (!ring || this.phase !== 'ready') return;
    gsap.killTweensOf(ring);
    // kurze Verzögerung, damit beim normalen Wischen kein Ring aufblitzt
    if (holding) gsap.fromTo(ring, { opacity: 0, scale: 0.3 }, { opacity: 0.9, scale: 1, duration: 0.45, delay: 0.15, ease: 'none' });
    else gsap.to(ring, { opacity: 0, scale: 0.3, duration: 0.15 });
  }

  /** Trickkarte: verstecktes Detail aufzoomen */
  revealDetail(): void {
    const v = this.view;
    if (!v?.detail || this.phase !== 'ready' || this.active?.kind !== 'card' || this.active.revealed) return;
    this.session?.reveal();
    audio.reveal();
    vibrate(15);
    v.detail.setAttribute('aria-hidden', 'false');
    gsap.fromTo(v.detail, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.45, ease: 'back.out(2.2)' });
    const illu = v.root.querySelector('.illu');
    if (illu) gsap.fromTo(illu, { scale: 1 }, { scale: 1.06, duration: 0.3, yoyo: true, repeat: 1 });
    if (v.holdRing) gsap.to(v.holdRing, { opacity: 0, scale: 1.6, duration: 0.3 });
    this.say(`Detail: ${this.active.card.detail ?? ''}`);
  }

  // ======================================================================
  // Entscheiden
  // ======================================================================
  /** Entscheidung per Wischen (vel gesetzt) oder Taste/Button (vel = null) */
  decide(dir: Dir, vel: { vx: number; vy: number } | null): void {
    if (this.phase === 'feedback') { this.dismissFeedback(); return; }
    if (this.phase === 'intro') this.introTl?.progress(1);
    if (this.phase !== 'ready' || !this.session || this.active?.kind !== 'card') return;
    const answer = answerForDir(this.active.card, dir);
    if (!answer) return; // z. B. ↑ bei normaler Karte
    const res = this.session.answer(answer);
    if (!res) return;
    this.resolve(res, dir, vel);
  }

  private resolve(res: AnswerResult, dir: Dir | null, vel: { vx: number; vy: number } | null): void {
    if (!this.view || !this.session) return;
    this.phase = 'resolving';
    this.joker.disabled = true;
    this.hideTooltip();
    this.hideHint();
    this.dirButtons.forEach((b) => b.classList.remove('hot'));
    const pos = this.drag?.freeze() ?? { x: 0, y: 0, vx: 0, vy: 0 };
    audio.setIntensity(res.streak, this.session.flow);
    if (res.correct) this.onCorrect(res, dir ?? 'right', vel, pos);
    else this.onWrong(res);
  }

  private cardCenter(): { x: number; y: number } {
    const r = (this.view?.root ?? this.stack).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  private onCorrect(res: AnswerResult, dir: Dir, vel: { vx: number; vy: number } | null, pos: { x: number; y: number }): void {
    const v = this.view!;
    const s = this.session!;
    const el = v.root;
    // Stempel voll zeigen (auch bei Tasten/Buttons)
    if (res.card.type === 'risk') {
      v.stampRisk.textContent = RISK_LABEL[RISK_BY_DIR[dir]];
      v.stampRisk.style.opacity = '1';
      v.glowRisk.style.opacity = '1';
    } else {
      (dir === 'right' ? v.stampYes : v.stampNo).style.opacity = '1';
      (dir === 'right' ? v.glowYes : v.glowNo).style.opacity = '1';
    }
    const c = this.cardCenter();
    audio.swipe(dir);
    audio.pling(res.streak);
    if (res.card.type === 'gold') audio.gold();
    vibrate(15);

    // Abflug mit Schwung + Motion-Blur-Optik (Skew/Stretch nur per Transform)
    const sr = this.stage.getBoundingClientRect();
    const speed = vel ? Math.hypot(vel.vx, vel.vy) : 0;
    const d = dur(Math.max(0.2, 0.38 - speed / 12000));
    const horiz = dir === 'left' || dir === 'right';
    const sign = dir === 'right' || dir === 'down' ? 1 : -1;
    const tx = horiz ? sign * (sr.width * 0.75 + 260) : pos.x + (vel ? vel.vx * 0.1 : 0);
    const ty = horiz ? pos.y + (vel ? vel.vy * 0.15 : 0) - 30 : sign * (sr.height * 0.6 + 260);
    this.detach(el);
    gsap.to(el, {
      x: tx, y: ty,
      rotation: horiz ? sign * 28 : sign * 8,
      skewX: horiz ? -sign * 10 : 0,
      scaleX: horiz ? 1.08 : 1,
      scaleY: horiz ? 1 : 1.08,
      opacity: 0,
      duration: d,
      ease: 'power2.in',
      onComplete: () => { el.remove(); },
    });
    this.drag?.destroy(); this.drag = null;

    this.deps.particles.burst(c.x, c.y, { count: res.card.type === 'gold' ? 70 : 34 + Math.min(30, res.streak * 3), colors: res.card.type === 'gold' ? ['#ffb30f', '#ffd375', '#fff'] : undefined });
    ring(this.overlay, c.x, c.y, res.card.type === 'gold' ? 'amber' : 'green', 300);
    if (res.card.type === 'gold') {
      flash(this.overlay, 'amber', 0.35);
      banner(this.overlay, 'GOLD ×3', { tone: 'amber', small: true, at: 0.3, hold: 0.5 });
    }
    this.popScore(`+${res.points}${s.flow ? ' ×2' : ''}`, c.x, c.y, false);
    if (res.timeDelta) this.popTime(res.timeDelta, c.x, c.y);
    this.hud.setCombo(res.multiplier, res.streak);
    this.celebrate(res);
    if (res.flowStarted) this.enterFlow();
    else if (res.card.type === 'gold' || (res.streak > 0 && res.streak % 3 === 0 && !s.flow)) this.mascot.react('happy', 1.7);
    this.showTicker(res.card.explain);
    this.say(`Richtig. ${res.card.explain}`);

    if (res.ended) { this.endRound(); return; }
    this.view = null;
    this.later(dur(s.flow ? 0.08 : 0.15), () => this.nextCard());
  }

  /** Höhepunkte: Combo-Stufe, lange Serien, Bestwert geknackt */
  private celebrate(res: AnswerResult): void {
    const s = this.session!;
    if (res.multiplier > this.lastMult) {
      const cr = this.hud.comboRect();
      const x = cr.left + cr.width / 2;
      const y = cr.top + cr.height / 2;
      ring(this.overlay, x, y, 'amber', 190);
      this.deps.particles.burst(x, y, { count: 18, speed: 380, colors: ['#ffb30f', '#ffd375', '#ffffff'] });
      audio.combo(res.multiplier >= RULES.comboMax ? 2 : 1);
      if (!res.flowStarted) banner(this.overlay, `COMBO ×${res.multiplier}`, { tone: 'amber', small: true, at: 0.22, hold: 0.45 });
    }
    this.lastMult = res.multiplier;
    if (res.streak >= 10 && res.streak % 5 === 0) {
      flash(this.overlay, 'green', 0.25);
      banner(this.overlay, `${res.streak}er-Serie`, { sub: 'Fehlerfrei', tone: 'green', at: 0.38 });
    }
    if (this.best > 0 && !this.bestBeaten && s.score > this.best) {
      this.bestBeaten = true;
      this.hud.setBest(this.best, true);
      // nach dem Flow-Banner, nicht mitten hinein
      this.later(res.flowStarted ? 1.7 : 0.55, () => {
        const ar = this.app.getBoundingClientRect();
        banner(this.overlay, 'NEUER BESTWERT', { sub: 'Jetzt ausbauen', tone: 'slate', rays: true, at: 0.38, hold: 0.9 });
        flash(this.overlay, 'amber', 0.3);
        audio.fanfare();
        this.deps.particles.burst(ar.left + ar.width * 0.25, ar.top + ar.height * 0.3, { count: 50, speed: 620 });
        this.deps.particles.burst(ar.left + ar.width * 0.75, ar.top + ar.height * 0.3, { count: 50, speed: 620 });
      });
    }
  }

  private onWrong(res: AnswerResult): void {
    const v = this.view!;
    const el = v.root;
    const timeout = res.choice === null;
    [v.stampYes, v.stampNo, v.stampRisk, v.glowYes, v.glowRisk].forEach((n) => (n.style.opacity = '0'));
    v.glowNo.style.opacity = '1';

    // Karte federt zurück und bleibt stehen
    gsap.to(el, { x: 0, y: 0, rotation: 0, rotationX: 0, rotationY: 0, duration: 0.45, ease: 'elastic.out(1, 0.55)' });

    // BUSSGELD- bzw. ZU-SPÄT-Stempel knallt drauf
    const stamp = document.createElement('div');
    stamp.className = `stamp ${timeout ? 'stamp-time' : 'stamp-fine'}`;
    stamp.textContent = timeout ? 'ZU SPÄT!' : 'BUSSGELD';
    el.append(stamp);
    gsap.set(stamp, { xPercent: -50, rotation: -12 });
    gsap.fromTo(stamp, { scale: 3.2, opacity: 0 }, {
      scale: 1, opacity: 1, duration: 0.2, ease: 'power4.in',
      onComplete: () => {
        audio.fine();
        vibrate([60, 40, 60]);
        shake(this.app, 12, 0.4);
        gsap.fromTo(this.vignette, { opacity: 1 }, { opacity: 0, duration: 0.7, ease: 'power2.out' });
      },
    });
    if (res.flowBroken) this.exitFlow();
    this.mascot.react('shock', 2.2);
    this.hud.setCombo(1, 0);
    this.lastMult = 1;
    const c = this.cardCenter();
    if (this.mode === 'classic') this.popTime(res.timeDelta, c.x, c.y - 40);
    else this.hud.setStrikes(res.strikes);
    if (res.ended) { this.endRound(); return; }

    // Kurze Erklärung (Antippen = weiter, sonst automatisch)
    const correct = res.card.type === 'risk' ? RISK_LABEL[res.card.answer as keyof typeof RISK_LABEL] : ANSWER_LABEL[res.card.answer];
    // Die Karte bleibt vollständig lesbar; die Erklärung fährt als Sheet von unten über die Bedienleiste
    const fb = document.createElement('div');
    fb.className = 'sheet';
    fb.setAttribute('role', 'status');
    const head = document.createElement('div');
    head.className = 'sheet-head';
    const ic = document.createElement('span');
    ic.className = 'sheet-ico';
    ic.append(iconEl(timeout ? 'alarm' : 'alert'));
    const b = document.createElement('b');
    b.textContent = `${timeout ? 'Zu langsam – richtig' : 'Richtig'} wäre: ${correct}`;
    head.append(ic, b);
    const p = document.createElement('p');
    p.textContent = res.card.explain + (res.consequenceScheduled ? ' Das könnte noch Folgen haben …' : '');
    const tap = document.createElement('span');
    tap.className = 'tap';
    tap.textContent = this.mode === 'classic' ? 'Uhr steht · Antippen = weiter' : 'Antippen = weiter';
    const bar = document.createElement('div');
    bar.className = 'bar';
    fb.append(head, p, tap, bar);
    this.overlay.append(fb);
    this.feedbackEl = fb;
    // Figur auf die Oberkante der Erklärbox setzen, sonst verdeckt die Box ihr Gesicht
    // Querformat: die Erklärung steht neben der Karte, die Figur bleibt unten
    this.mascot.lift(fit.land ? 0 : Math.max(0, fb.offsetHeight - parseFloat(getComputedStyle(this.mascot.el).bottom) - 10));
    fb.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.dismissFeedback(); });
    el.addEventListener('pointerdown', () => this.dismissFeedback());
    gsap.fromTo(fb, { yPercent: 105 }, { yPercent: 0, duration: dur(0.34), delay: 0.2, ease: 'power3.out' });
    this.say(`Falsch. Richtig wäre ${correct}. ${res.card.explain}`);
    this.phase = 'feedback';
    this.hud.setPaused(this.mode === 'classic');
    this.drag?.destroy(); this.drag = null;
    this.feedbackTimer = gsap.fromTo(bar, { scaleX: 1 }, {
      scaleX: 0, duration: dur(3.6), ease: 'none', delay: 0.15,
      onComplete: () => this.dismissFeedback(),
    });
  }

  /** Erklärung schließen → Karte fliegt ab, nächste Karte */
  dismissFeedback(): void {
    if (this.phase !== 'feedback' || !this.view) return;
    this.hud.setPaused(false);
    this.feedbackTimer?.kill(); this.feedbackTimer = null;
    const el = this.view.root;
    this.view = null;
    this.phase = 'resolving';
    this.closeSheet();
    audio.whoosh();
    this.detach(el);
    gsap.to(el, { y: '+=420', rotation: -14, opacity: 0, duration: dur(0.35), ease: 'power2.in', onComplete: () => el.remove() });
    this.later(dur(0.12), () => this.nextCard());
  }

  private closeSheet(): void {
    const fb = this.feedbackEl;
    if (!fb) return;
    this.feedbackEl = null;
    this.mascot.lift(0);
    gsap.killTweensOf(fb);
    gsap.to(fb, { yPercent: 105, duration: dur(0.22), ease: 'power2.in', onComplete: () => fb.remove() });
  }

  // ======================================================================
  // Konsequenz-Karten
  // ======================================================================
  private showConsequence(): void {
    const a = this.active;
    if (!a || a.kind !== 'consequence') return;
    this.phase = 'consequence';
    this.joker.disabled = true;
    this.screen.classList.remove('risk-mode');
    const dim = document.createElement('div');
    dim.className = 'conseq-dim';
    dim.setAttribute('role', 'alertdialog');
    dim.setAttribute('aria-label', 'Haftungsfall');
    const akte = document.createElement('div');
    akte.className = 'akte';
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = 'AKTE';
    const stamp = document.createElement('div');
    stamp.className = 'stamp';
    stamp.textContent = 'HAFTUNGSFALL';
    const h3 = document.createElement('h3');
    h3.textContent = a.card.title;
    const p = document.createElement('p');
    p.textContent = a.card.text;
    const cost = document.createElement('span');
    cost.className = 'cost';
    cost.textContent = this.mode === 'classic' ? `${RULES.timeConsequence} s` : `${RULES.suddenConsequencePoints} Punkte`;
    const ok = document.createElement('button');
    ok.className = 'ok';
    ok.type = 'button';
    ok.textContent = 'Verstanden';
    akte.append(label, stamp, h3, p, cost, ok);
    dim.append(akte);
    this.overlay.append(dim);
    this.consequenceEl = dim;
    this.consequenceReadyAt = performance.now() + 450;
    dim.addEventListener('click', () => this.acknowledge());

    gsap.fromTo(dim, { opacity: 0 }, { opacity: 1, duration: 0.25 });
    gsap.fromTo(akte, { y: -window.innerHeight * 0.8, rotation: -18 }, {
      y: 0, rotation: -2, duration: 0.55, ease: 'bounce.out',
      onStart: () => { audio.whoosh(); },
    });
    this.later(0.3, () => {
      audio.consequence();
      this.mascot.react('shock', 2.5);
      vibrate([80, 50, 120]);
      shake(this.app, 16, 0.5);
      gsap.fromTo(this.vignette, { opacity: 1 }, { opacity: 0, duration: 1 });
    });
    gsap.fromTo(stamp, { scale: 2.5, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.2, delay: 0.6, ease: 'power4.in' });
    this.say(`Haftungsfall: ${a.card.title}. ${a.card.text}`);
    window.setTimeout(() => ok.focus({ preventScroll: true }), 500);
  }

  acknowledge(): void {
    if (this.phase !== 'consequence' || !this.session || !this.consequenceEl) return;
    if (performance.now() < this.consequenceReadyAt) return;
    const res = this.session.acknowledge();
    if (!res) return;
    const dim = this.consequenceEl;
    this.consequenceEl = null;
    this.phase = 'resolving';
    const akte = dim.querySelector('.akte');
    const r = akte?.getBoundingClientRect();
    if (r) {
      if (res.timeDelta) this.popTime(res.timeDelta, r.left + r.width / 2, r.top + r.height / 2);
      if (res.points) { this.popScore(`${res.points}`, r.left + r.width / 2, r.top + r.height / 2, true); }
    }
    audio.stamp('plain');
    gsap.to(akte, { x: window.innerWidth, rotation: 20, duration: dur(0.4), ease: 'power2.in' });
    gsap.to(dim, { opacity: 0, duration: dur(0.4), onComplete: () => dim.remove() });
    if (res.ended) { this.endRound(); return; }
    this.later(dur(0.3), () => this.nextCard());
  }

  // ======================================================================
  // Joker
  // ======================================================================
  useJoker(): void {
    if (this.phase === 'intro') this.introTl?.progress(1);
    if (this.phase !== 'ready' || !this.session) return;
    const j = this.session.useJoker();
    if (!j) return;
    this.joker.disabled = true;
    audio.joker();
    const r = this.joker.getBoundingClientRect();
    if (j.timeDelta) this.popTime(j.timeDelta, r.left + r.width / 2, r.top);
    if (j.points) this.popScore(`${j.points}`, r.left + r.width / 2, r.top, true);
    this.hideHint();
    const box = document.createElement('div');
    box.className = 'hint-box passive';
    gsap.set(box, { xPercent: -50 });
    const b = document.createElement('b');
    b.textContent = 'Die Rechtsabteilung meint:';
    const p = document.createElement('p');
    p.textContent = j.hint;
    box.append(b, p);
    this.overlay.append(box);
    this.hintEl = box;
    this.mascot.react('explain', 4.5);
    gsap.fromTo(box, { opacity: 0, y: 20, scale: 0.9 }, { opacity: 1, y: 0, scale: 1, duration: 0.3, ease: 'back.out(2)' });
    gsap.to(box, { opacity: 0, duration: 0.3, delay: dur(5), onComplete: () => { if (this.hintEl === box) this.hideHint(); } });
    this.say(`Hinweis der Rechtsabteilung: ${j.hint}`);
    if (this.session.ended) this.endRound();
  }

  private hideHint(): void {
    if (!this.hintEl) return;
    const h = this.hintEl;
    this.hintEl = null;
    gsap.killTweensOf(h);
    gsap.to(h, { opacity: 0, duration: 0.15, onComplete: () => h.remove() });
  }

  // ======================================================================
  // Flow
  // ======================================================================
  private enterFlow(): void {
    this.screen.classList.add('flow');
    this.hud.setFlow(true);
    this.deps.particles.ambient(true);
    audio.flowStart();
    this.mascot.setSticky(true);
    // Großer Moment: Blitz, doppelte Druckwelle, Banner mit Strahlenkranz, Konfetti
    const ar = this.app.getBoundingClientRect();
    const cx = ar.left + ar.width / 2;
    const cy = ar.top + ar.height * 0.42;
    flash(this.overlay, 'amber', 0.45);
    ring(this.overlay, cx, cy, 'amber', 420);
    ring(this.overlay, cx, cy, 'green', 640, 0.12);
    banner(this.overlay, 'COMPLIANCE-FLOW', { sub: 'Punkte ×2', tone: 'green', rays: true, at: 0.42, hold: 0.9 });
    this.deps.particles.burst(cx, cy, { count: 80, speed: 720 });
    vibrate([20, 30, 40]);
    this.say('Compliance-Flow! Doppelte Punkte.');
  }

  private exitFlow(): void {
    this.screen.classList.remove('flow');
    this.hud.setFlow(false);
    this.deps.particles.ambient(false);
    audio.flowBreak();
    this.mascot.setSticky(false);
  }

  // ======================================================================
  // Rundenende mit Zeitlupe
  // ======================================================================
  private endRound(): void {
    const s = this.session;
    if (!s || this.phase === 'ending') return;
    this.phase = 'ending';
    this.joker.disabled = true;
    this.feedbackTimer?.kill();
    this.closeSheet();
    this.drag?.destroy(); this.drag = null;
    this.hideTooltip();
    this.hideHint();
    this.hud.setCrit(false);
    this.hud.setPaused(false);
    this.hud.updateTime(s.displayTime, this.mode);
    audio.stopMusic(0.8);
    audio.gameOver();
    gsap.to(this.critVignette, { opacity: 0, duration: 0.3 });

    // Liegt noch eine unentschiedene Karte da → in Zeitlupe abstürzen lassen
    if (this.view && this.active?.kind === 'card' && !this.active.resolved) {
      const el = this.view.root;
      gsap.to(el, { y: '+=380', rotation: 18, opacity: 0, duration: 1.1, ease: 'power2.in' });
    }
    const reason = s.endReason ?? 'time';
    const text = reason === 'strikes' ? '3 ABMAHNUNGEN!' : reason === 'cap' ? 'FEIERABEND!' : 'ZEIT!';
    const wrap = document.createElement('div');
    wrap.className = 'final-stamp passive';
    const st = document.createElement('div');
    st.className = 'stamp';
    st.textContent = text;
    wrap.append(st);
    this.overlay.append(wrap);
    // Zeitlupe: globale GSAP-Zeit verlangsamen (Partikel folgen)
    if (!motion.reduced) gsap.globalTimeline.timeScale(0.3);
    gsap.fromTo(st, { scale: 3, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.12, ease: 'power4.in', onComplete: () => { audio.stamp(); shake(this.app, 8, 0.3); } });
    this.say(`Runde vorbei: ${text}`);
    const summary = s.summary();
    this.endTimer = window.setTimeout(() => {
      this.endTimer = null;
      gsap.globalTimeline.timeScale(1);
      this.cleanup();
      this.deps.onEnd(summary);
    }, dur(1600));
  }

  /** Verzögerter Aufruf, der nur innerhalb derselben Runde ausgeführt wird */
  private later(sec: number, fn: () => void): void {
    const g = this.gen;
    gsap.delayedCall(sec, () => { if (g === this.gen) fn(); });
  }

  /** Abfliegende Karte aus dem Stapel lösen (fixe Pixelgröße), damit Größenwechsel des Stapels sie nicht verzerren */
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

  // ======================================================================
  // Popups, Tooltip, Ticker
  // ======================================================================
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
    const sr = this.hud.scoreRect();
    const to = this.toLocal(sr.left + sr.width / 2, sr.top + sr.height / 2);
    gsap.set(el, { x: from.x, y: from.y, xPercent: -50, yPercent: -50 });
    gsap.timeline({ onComplete: () => { el.remove(); if (this.session) this.hud.setScore(this.session.score); } })
      .fromTo(el, { scale: 0.4, opacity: 0 }, { scale: 1.3, opacity: 1, duration: 0.18, ease: 'back.out(3)' })
      .to(el, { scale: 1, duration: 0.1 })
      .to(el, { x: to.x, y: to.y, scale: 0.5, opacity: 0.5, duration: 0.42, ease: 'power2.in' });
  }

  private popTime(delta: number, cx: number, cy: number): void {
    if (!delta) return;
    const el = document.createElement('div');
    el.className = `pop time passive${delta < 0 ? ' neg' : ''}`;
    el.textContent = `${delta > 0 ? '+' : '−'}${String(Math.abs(delta)).replace('.', ',')} s`;
    this.overlay.append(el);
    const from = this.toLocal(cx, cy + 36);
    const tr = this.hud.timerRect();
    const to = this.toLocal(tr.left + tr.width / 2, tr.top + tr.height / 2);
    gsap.set(el, { x: from.x, y: from.y, xPercent: -50, yPercent: -50 });
    gsap.timeline({ onComplete: () => { el.remove(); this.hud.pulseTimer(); if (delta > 0) audio.timeBonus(); } })
      .fromTo(el, { scale: 0.5, opacity: 0 }, { scale: 1.15, opacity: 1, duration: 0.2, ease: 'back.out(3)' })
      .to(el, { x: to.x, y: to.y, scale: 0.6, opacity: 0.6, duration: 0.5, ease: 'power2.in', delay: 0.05 });
  }

  private showTooltip(text: string): void {
    if (!text) return;
    this.tooltip.textContent = text;
    this.tooltip.classList.add('show');
    this.tooltipHold = true;
    this.hud.setPaused(this.mode === 'classic');
    this.tooltipTween?.kill();
    gsap.fromTo(this.tooltip, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.25, ease: 'back.out(2)' });
    this.tooltipTween = gsap.delayedCall(2.8, () => this.hideTooltip());
    this.mascot.react('explain', 2.8);
  }

  private hideTooltip(): void {
    if (!this.tooltip.classList.contains('show')) return;
    this.tooltip.classList.remove('show');
    this.tooltipHold = false;
    if (this.phase !== 'feedback') this.hud.setPaused(false);
    this.tooltipTween?.kill();
    gsap.to(this.tooltip, { opacity: 0, duration: 0.2 });
  }

  private showTicker(text: string): void {
    const sp = document.createElement('span');
    const ok = document.createElement('b');
    ok.textContent = 'Richtig! ';
    sp.append(ok, text);
    this.ticker.replaceChildren(iconEl('checkCircle'), sp);
    // steht die Figur gerade unten links, rückt der Text neben sie statt unter sie
    this.ticker.classList.toggle('beside', this.mascot.isVisible);
    gsap.killTweensOf(this.ticker);
    gsap.fromTo(this.ticker, { opacity: 0, y: 8, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.22, ease: 'back.out(2)' });
    gsap.to(this.ticker, { opacity: 0, duration: 0.4, delay: 3.4 });
  }

  private say(text: string): void {
    this.live.textContent = text;
  }

  // ======================================================================
  // Tastatur
  // ======================================================================
  onKey(e: KeyboardEvent): void {
    if (this.phase === 'idle' || this.phase === 'countdown' || this.phase === 'ending') return;
    const map: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
    const dir = map[e.key];
    if (dir) {
      e.preventDefault();
      if (this.phase === 'feedback') { this.dismissFeedback(); return; }
      this.decide(dir, null);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (this.phase === 'feedback') this.dismissFeedback();
      else if (this.phase === 'consequence') this.acknowledge();
      return;
    }
    if (e.key === 'l' || e.key === 'L') this.revealDetail();
    if (e.key === 'j' || e.key === 'J') this.useJoker();
  }
}
