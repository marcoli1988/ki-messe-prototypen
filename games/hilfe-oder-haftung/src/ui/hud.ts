/* HUD: Zeit / Abmahnungen, Combo, Serien-Punkte (Weg zum Flow), Flow-Badge, Punkte (hochzählend), Bestwert */
import { gsap } from 'gsap';
import type { Mode } from '../game/session.ts';
import { RULES } from '../game/config.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export class Hud {
  readonly timerPill = $<HTMLElement>('timerPill');
  readonly timeVal = $<HTMLElement>('timeVal');
  readonly timerFill = $<HTMLElement>('timerFill');
  readonly timerBar = this.timerFill.parentElement as HTMLElement;
  readonly strikes = $<HTMLElement>('strikes');
  readonly combo = $<HTMLElement>('combo');
  readonly flowBadge = $<HTMLElement>('flowBadge');
  readonly score = $<HTMLElement>('score');
  readonly streak = $<HTMLElement>('streak');
  readonly best = $<HTMLElement>('best');
  private lastPips = 0;
  private shownScore = { v: 0 };
  private lastTimeText = '';
  private lastMult = 1;
  private crit = false;

  reset(mode: Mode, time: number): void {
    gsap.killTweensOf(this.shownScore);
    this.shownScore.v = 0;
    this.score.textContent = '0';
    this.lastMult = 1;
    this.combo.textContent = '×1';
    this.setStrikes(0);
    this.setStreak(0);
    this.setPaused(false);
    this.setFlow(false, true);
    this.setCrit(false);
    this.lastTimeText = '';
    this.timerPill.classList.toggle('cap', mode === 'sudden');
    this.updateTime(time, mode);
  }

  /** Zeit-Anzeige; im Sudden Death zeigt sie die Restdauer bis Feierabend */
  updateTime(t: number, mode: Mode): void {
    const txt = String(Math.max(0, Math.ceil(t)));
    if (txt !== this.lastTimeText) {
      this.timeVal.textContent = txt;
      this.lastTimeText = txt;
    }
    const ref = mode === 'classic' ? RULES.startTime : RULES.maxDuration;
    this.timerFill.style.transform = `scaleX(${Math.max(0, Math.min(1, t / ref))})`;
    if (mode === 'classic') {
      this.timerBar.classList.toggle('warn', t < 20 && t >= 10);
      this.timerBar.classList.toggle('crit', t < 10);
    }
  }

  setCrit(on: boolean): void {
    if (on === this.crit) return;
    this.crit = on;
    this.timerPill.classList.toggle('crit', on);
  }

  pulseTimer(): void {
    gsap.fromTo(this.timerPill, { scale: 1.18 }, { scale: 1, duration: 0.35, ease: 'power2.out' });
  }

  setStrikes(n: number): void {
    const items = Array.from(this.strikes.children) as HTMLElement[];
    items.forEach((i, idx) => {
      const on = idx < n;
      if (on && !i.classList.contains('on')) {
        gsap.fromTo(i, { scale: 2.2, rotation: -20 }, { scale: 1, rotation: 0, duration: 0.45, ease: 'back.out(3)' });
      }
      i.classList.toggle('on', on);
    });
    this.strikes.setAttribute('aria-label', `Abmahnungen: ${n} von ${RULES.suddenStrikes}`);
  }

  /** Serien-Punkte: jeder richtige Treffer füllt einen Punkt, fünf = Flow */
  setStreak(streak: number): void {
    const pips = Array.from(this.streak.children) as HTMLElement[];
    const n = Math.min(pips.length, Math.max(0, streak));
    pips.forEach((p, i) => {
      const on = i < n;
      if (on && !p.classList.contains('on')) gsap.fromTo(p, { scale: 2.6 }, { scale: 1, duration: 0.4, ease: 'back.out(3)' });
      p.classList.toggle('on', on);
    });
    if (n < this.lastPips) gsap.fromTo(this.streak, { x: -6 }, { x: 0, duration: 0.35, ease: 'elastic.out(1, 0.3)' });
    this.lastPips = n;
  }

  /** Bestwert dieses Geräts als Ziel; beaten = in dieser Runde übertroffen */
  setBest(v: number, beaten = false): void {
    this.best.textContent = beaten ? 'Neuer Bestwert' : v > 0 ? `Best ${v.toLocaleString('de-DE')}` : '';
    this.best.classList.toggle('beaten', beaten);
    if (beaten) gsap.fromTo(this.best, { scale: 1.6 }, { scale: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)' });
  }

  /** Uhr steht (während der Erklärung nach einem Fehler) */
  setPaused(on: boolean): void {
    this.timerPill.classList.toggle('paused', on);
  }

  setCombo(mult: number, streak: number): void {
    this.setStreak(streak);
    this.combo.textContent = `×${mult}`;
    if (mult !== this.lastMult || streak > 0) {
      gsap.fromTo(this.combo, { scale: mult > this.lastMult ? 1.5 : 1.2 }, { scale: 1, duration: 0.4, ease: 'elastic.out(1, 0.4)' });
    }
    if (mult < this.lastMult) gsap.fromTo(this.combo, { x: -6 }, { x: 0, duration: 0.3, ease: 'elastic.out(1, 0.3)' });
    this.lastMult = mult;
  }

  setFlow(on: boolean, instant = false): void {
    gsap.to(this.flowBadge, { opacity: on ? 1 : 0, scale: on ? 1 : 0.6, duration: instant ? 0 : 0.35, ease: on ? 'back.out(3)' : 'power2.in' });
  }

  /** Punkte animiert hochzählen */
  setScore(v: number): void {
    gsap.to(this.shownScore, {
      v, duration: 0.5, ease: 'power2.out', overwrite: true,
      onUpdate: () => { this.score.textContent = Math.round(this.shownScore.v).toLocaleString('de-DE'); },
    });
    gsap.fromTo(this.score, { scale: 1.25 }, { scale: 1, duration: 0.35, ease: 'back.out(3)' });
  }

  scoreRect(): DOMRect { return this.score.getBoundingClientRect(); }
  comboRect(): DOMRect { return this.combo.getBoundingClientRect(); }
  timerRect(): DOMRect { return this.timerPill.getBoundingClientRect(); }
}
