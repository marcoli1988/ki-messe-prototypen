/* Guide-Figur „Expertin“ – fünf Posen als WebP plus Jubel-Animation als Sprite (public/img/guide-*.webp, art/build-guide.py), Bewegung per GSAP */
import { gsap } from 'gsap';
import { motion } from '../fx/motion.ts';

export type Pose = 'neutral' | 'happy' | 'shock' | 'explain' | 'cool';
const POSES: Pose[] = ['neutral', 'happy', 'shock', 'explain', 'cool'];
export const poseSrc = (p: Pose): string => `img/guide-${p}.webp`;

/** Jubel-Animation: Zellen nebeneinander in einem Bild, Dauer je Frame in Sekunden (der letzte bleibt stehen) */
const CHEER = { src: 'img/guide-jubel.webp', durations: [0.1, 0.11, 0.09, 0.24, 0.22] };
const CHEER_FRAMES = CHEER.durations.length + 1;

/** Ebene für die Jubel-Animation; liegt deckungsgleich über dem Posenbild */
export function createCheerLayer(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'guide-cheer';
  el.style.backgroundImage = `url(${CHEER.src})`;
  el.style.backgroundSize = `${CHEER_FRAMES * 100}% 100%`;
  return el;
}

/** Spielt die Jubel-Animation einmal ab und bleibt auf dem letzten Frame stehen */
export function playCheer(layer: HTMLElement, delay = 0): gsap.core.Timeline {
  gsap.killTweensOf(layer);
  const tl = gsap.timeline({ delay });
  const frame = (i: number): void => { layer.style.backgroundPositionX = `${(i / (CHEER_FRAMES - 1)) * 100}%`; };
  frame(0);
  let t = 0;
  CHEER.durations.forEach((d, i) => { t += d; tl.call(frame, [i + 1], t); });
  return tl;
}

/** Bilder vorladen, damit der erste Auftritt nicht ruckelt */
export function preloadMascot(): void {
  for (const src of [...POSES.map(poseSrc), CHEER.src]) { const i = new Image(); i.decoding = 'async'; i.src = src; }
}

/**
 * Guide-Figur im Spiel: taucht unten links kurz auf (Reaktion), verschwindet wieder.
 * Im Flow bleibt es mit Sonnenbrille sichtbar.
 */
export class Mascot {
  readonly el: HTMLElement;
  private readonly img: HTMLImageElement;
  /** zweite Ebene: die vorherige Pose blendet aus, während die neue einspringt */
  private readonly ghost: HTMLImageElement;
  /** Jubel-Animation, nur während der Pose „happy“ sichtbar */
  private readonly cheer = createCheerLayer();
  private cheerTl: gsap.core.Timeline | null = null;
  private pose: Pose = 'neutral';
  private hideCall: gsap.core.Tween | null = null;
  private visible = false;
  private sticky = false;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'mascot mascot-game';
    this.el.setAttribute('aria-hidden', 'true');
    this.img = document.createElement('img');
    this.img.alt = '';
    this.img.src = poseSrc('neutral');
    this.ghost = document.createElement('img');
    this.ghost.alt = '';
    this.ghost.className = 'ghost';
    this.el.append(this.ghost, this.img, this.cheer);
    parent.append(this.el);
    gsap.set(this.el, { yPercent: 120, opacity: 0 });
  }

  get isVisible(): boolean {
    return this.visible;
  }

  private setPose(p: Pose): void {
    // Jubel: Animation über dem Posenbild; das Posenbild darunter entspricht dem Schlussframe-Motiv
    this.cheerTl?.kill(); this.cheerTl = null;
    const cheering = p === 'happy' && !motion.reduced;
    this.el.classList.toggle('cheering', cheering);
    if (cheering) this.cheerTl = playCheer(this.cheer, this.visible ? 0 : 0.18);
    if (p === this.pose) return;
    const prev = this.pose;
    this.pose = p;
    this.img.src = poseSrc(p);
    if (!this.visible || motion.reduced || cheering) return;
    this.ghost.src = poseSrc(prev);
    gsap.killTweensOf([this.ghost, this.img]);
    gsap.fromTo(this.ghost, { opacity: 1 }, { opacity: 0, duration: 0.16, ease: 'power1.in' });
    gsap.fromTo(this.img, { opacity: 0 }, { opacity: 1, duration: 0.12, ease: 'power1.out' });
  }

  /** Reaktion zeigen; hold = Sekunden sichtbar (0 = bis hide()/anderer Aufruf) */
  react(pose: Pose, hold = 1.3): void {
    this.setPose(pose);
    this.hideCall?.kill(); this.hideCall = null;
    const rm = motion.reduced;
    gsap.killTweensOf(this.el);
    if (!this.visible) {
      this.visible = true;
      gsap.fromTo(this.el, { yPercent: 120, opacity: 0, rotation: -8 }, { yPercent: 0, opacity: 1, rotation: 0, duration: rm ? 0.15 : 0.42, ease: 'back.out(2.2)' });
    } else if (!rm) {
      // schon sichtbar: kleiner Hüpfer + Squash
      gsap.fromTo(this.el, { scaleY: 0.86, scaleX: 1.1 }, { scaleY: 1, scaleX: 1, duration: 0.45, ease: 'elastic.out(1.1, 0.45)' });
      gsap.fromTo(this.el, { y: 0 }, { y: -14, duration: 0.14, yoyo: true, repeat: 1, ease: 'power2.out' });
    }
    if (pose === 'shock' && !rm) gsap.fromTo(this.el, { x: -5 }, { x: 0, duration: 0.4, ease: 'elastic.out(1.4, 0.2)' });
    if (hold > 0 && !this.sticky) this.hideCall = gsap.delayedCall(hold, () => this.hide());
    else if (hold > 0 && this.sticky) this.hideCall = gsap.delayedCall(hold, () => this.setPose('cool'));
  }

  /** Figur anheben, damit die Erklärbox am unteren Rand sie nicht verdeckt (px über der Grundposition) */
  lift(px: number): void {
    gsap.to(this.el, { marginBottom: px, duration: motion.reduced ? 0 : 0.25, ease: 'power2.out', overwrite: 'auto' });
  }

  /** Flow: die Figur bleibt mit Sonnenbrille */
  setSticky(on: boolean): void {
    this.sticky = on;
    if (on) this.react('cool', 0);
    else this.hide();
  }

  hide(): void {
    if (!this.visible || this.sticky) return;
    this.visible = false;
    this.hideCall?.kill(); this.hideCall = null;
    gsap.to(this.el, { yPercent: 120, opacity: 0, duration: 0.3, ease: 'power2.in' });
  }

  reset(): void {
    this.sticky = false;
    this.visible = false;
    this.hideCall?.kill(); this.hideCall = null;
    gsap.killTweensOf(this.el);
    gsap.set(this.el, { yPercent: 120, opacity: 0, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, marginBottom: 0 });
    gsap.killTweensOf([this.ghost, this.img]);
    gsap.set(this.ghost, { opacity: 0 });
    gsap.set(this.img, { opacity: 1 });
    this.cheerTl?.kill(); this.cheerTl = null;
    this.el.classList.remove('cheering');
    this.pose = 'neutral';
    this.img.src = poseSrc('neutral');
  }
}
