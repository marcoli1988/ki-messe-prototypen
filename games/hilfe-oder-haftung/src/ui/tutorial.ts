/*
 * Übungskarten auf dem Startscreen: zwei echte, einfache Karten zum Wischen (ohne Uhr, ohne Punkte).
 * Ersetzt die Regelliste – man lernt die Bedienung, indem man sie einmal macht.
 */
import { gsap } from 'gsap';
import type { CardData, Dir } from '../data/types.ts';
import { audio } from '../fx/audio.ts';
import { ring } from '../fx/celebrate.ts';
import { motion } from '../fx/motion.ts';
import type { Particles } from '../fx/particles.ts';
import { createCardView, type CardRefs } from './cardView.ts';
import { DragController } from './drag.ts';
import { iconEl } from './icons.ts';
import { poseSrc, type Pose } from './mascot.ts';

export interface TutorialEls {
  stage: HTMLElement;
  msg: HTMLElement;
  step: HTMLElement;
  guide: HTMLImageElement;
  /** Ebene für den Ring-Effekt */
  fxLayer: HTMLElement;
  startBtn: HTMLElement;
}

const INTRO = 'Wisch die Karte: rechts = Hilfe, links = Haftung.';

export class Tutorial {
  private readonly els: TutorialEls;
  private readonly particles: Particles;
  private readonly samples: CardData[];
  private idx = 0;
  private view: CardRefs | null = null;
  private drag: DragController | null = null;
  private nudge: gsap.core.Timeline | null = null;
  private gen = 0;

  constructor(els: TutorialEls, cards: CardData[], particles: Particles) {
    this.els = els;
    this.particles = particles;
    const easy = cards.filter((c) => c.type === 'standard' && c.difficulty === 1 && c.text.length < 95);
    const yes = easy.find((c) => c.answer === 'hilfe');
    const no = easy.find((c) => c.answer === 'haftung');
    this.samples = [yes, no].filter((c): c is CardData => !!c);
  }

  /** Hat schon jemand gewischt? */
  get dirty(): boolean {
    return this.idx > 0;
  }

  /** Von vorn beginnen (Startscreen wird gezeigt) */
  start(): void {
    this.stop();
    this.idx = 0;
    this.els.startBtn.classList.remove('ready');
    this.setMsg(INTRO, '');
    this.pose('explain');
    this.showCard();
  }

  stop(): void {
    this.gen++;
    this.nudge?.kill(); this.nudge = null;
    this.drag?.destroy(); this.drag = null;
    this.view = null;
    this.els.stage.querySelectorAll('.card, .try-done').forEach((n) => { gsap.killTweensOf(n); n.remove(); });
  }

  private pose(p: Pose): void {
    const src = poseSrc(p);
    if (this.els.guide.getAttribute('src') === src) return;
    this.els.guide.src = src;
    if (!motion.reduced) gsap.fromTo(this.els.guide, { scaleY: 0.88, scaleX: 1.08 }, { scaleY: 1, scaleX: 1, duration: 0.45, ease: 'elastic.out(1.1, 0.45)' });
  }

  private setMsg(text: string, tone: '' | 'ok' | 'no'): void {
    this.els.msg.textContent = text;
    this.els.msg.className = `try-msg${tone ? ` ${tone}` : ''}`;
  }

  private showCard(): void {
    const card = this.samples[this.idx];
    if (!card) { this.done(); return; }
    this.els.step.textContent = `Übung ${this.idx + 1} von ${this.samples.length}`;
    const view = createCardView(card);
    this.view = view;
    this.els.stage.append(view.root);
    gsap.fromTo(view.root, { y: 14, scale: 0.94, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(1.6)' });
    this.attach();
    this.startNudge();
  }

  private attach(): void {
    const view = this.view;
    if (!view) return;
    this.drag?.destroy();
    this.drag = new DragController(view.root, { fourWay: false, hold: false }, {
      canDrag: () => { this.stopNudge(); return true; },
      onProgress: (_x, _y, p, d) => this.paint(p, d),
      onCommit: (d, vx) => this.commit(d, vx),
      onGrab: () => audio.grab(),
    });
  }

  private paint(p: number, d: Dir | null): void {
    const v = this.view;
    if (!v) return;
    const k = String(Math.min(1, Math.max(0, (p - 0.12) / 0.88)));
    v.stampYes.style.opacity = v.glowYes.style.opacity = d === 'right' ? k : '0';
    v.stampNo.style.opacity = v.glowNo.style.opacity = d === 'left' ? k : '0';
  }

  /** Die Karte wackelt zur Seite und zeigt den Stempel, bis sie jemand anfasst */
  private startNudge(): void {
    const v = this.view;
    if (!v || motion.reduced) return;
    const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.9, delay: 1.1 });
    ([[1, v.stampYes], [-1, v.stampNo]] as const).forEach(([s, stamp]) => {
      tl.to(v.root, { x: s * 34, rotation: s * 5, duration: 0.45, ease: 'sine.inOut' })
        .to(stamp, { opacity: 1, duration: 0.2 }, '<0.15')
        .to(v.root, { x: 0, rotation: 0, duration: 0.45, ease: 'sine.inOut' }, '+=0.35')
        .to(stamp, { opacity: 0, duration: 0.2 }, '<');
    });
    this.nudge = tl;
  }

  private stopNudge(): void {
    if (!this.nudge || !this.view) return;
    this.nudge.kill(); this.nudge = null;
    gsap.set(this.view.root, { x: 0, rotation: 0 });
    this.view.stampYes.style.opacity = this.view.stampNo.style.opacity = '0';
  }

  private commit(dir: Dir, vx: number): void {
    const v = this.view;
    const card = this.samples[this.idx];
    if (!v || !card) return;
    const el = v.root;
    const g = this.gen;
    const correct = (dir === 'right') === (card.answer === 'hilfe');
    this.drag?.destroy(); this.drag = null;
    if (!correct) {
      // Zurückfedern, erklären, nochmal versuchen lassen
      this.paint(0, null);
      audio.whoosh();
      this.pose('shock');
      this.setMsg(`Nicht ganz – das ist ${card.answer === 'hilfe' ? 'Hilfe (rechts)' : 'Haftung (links)'}. ${card.explain}`, 'no');
      gsap.to(el, {
        x: 0, y: 0, rotation: 0, rotationX: 0, rotationY: 0, duration: 0.45, ease: 'elastic.out(1, 0.55)',
        onComplete: () => { if (g === this.gen) this.attach(); },
      });
      return;
    }
    const s = dir === 'right' ? 1 : -1;
    (s > 0 ? v.stampYes : v.stampNo).style.opacity = '1';
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    audio.swipe(dir);
    audio.pling(this.idx * 2 + 1);
    ring(this.els.fxLayer, cx, cy, 'green', 220);
    this.particles.burst(cx, cy, { count: 26 });
    this.pose('happy');
    this.setMsg(`Richtig! ${card.explain}`, 'ok');
    this.view = null;
    gsap.to(el, {
      x: s * (window.innerWidth * 0.7 + 200), rotation: s * 26, opacity: 0,
      duration: Math.max(0.22, 0.36 - Math.abs(vx) / 12000), ease: 'power2.in',
      onComplete: () => el.remove(),
    });
    this.idx++;
    gsap.delayedCall(0.45, () => { if (g === this.gen) this.showCard(); });
  }

  private done(): void {
    this.els.step.textContent = 'Geschafft';
    const box = document.createElement('div');
    box.className = 'try-done';
    const ic = document.createElement('span');
    ic.className = 'try-check';
    ic.append(iconEl('check'));
    const b = document.createElement('b');
    b.textContent = 'Du hast den Dreh raus.';
    const sm = document.createElement('small');
    sm.textContent = 'Im Spiel läuft die Uhr – Serien bringen mehr Punkte.';
    box.append(ic, b, sm);
    this.els.stage.append(box);
    gsap.fromTo(box, { scale: 0.8, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(2)' });
    this.pose('cool');
    this.els.startBtn.classList.add('ready');
  }
}
