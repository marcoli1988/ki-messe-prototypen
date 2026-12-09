/* Maskottchen „Paragrafi“ – Blender-Renders (public/img/paragrafi-*.webp), Bewegung per GSAP */
import { gsap } from 'gsap';
import { motion } from '../fx/motion.ts';

export type Pose = 'neutral' | 'happy' | 'shock' | 'explain' | 'cool';
const POSES: Pose[] = ['neutral', 'happy', 'shock', 'explain', 'cool'];
export const poseSrc = (p: Pose): string => `img/paragrafi-${p}.webp`;

/** Bilder vorladen, damit der erste Auftritt nicht ruckelt */
export function preloadMascot(): void {
  for (const p of POSES) { const i = new Image(); i.decoding = 'async'; i.src = poseSrc(p); }
}

/**
 * Spiel-Maskottchen: taucht unten links kurz auf (Reaktion), verschwindet wieder.
 * Im Flow bleibt es mit Sonnenbrille sichtbar.
 */
export class Mascot {
  readonly el: HTMLElement;
  private readonly img: HTMLImageElement;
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
    this.el.append(this.img);
    parent.append(this.el);
    gsap.set(this.el, { yPercent: 120, opacity: 0 });
  }

  /** Reaktion zeigen; hold = Sekunden sichtbar (0 = bis hide()/anderer Aufruf) */
  react(pose: Pose, hold = 1.3): void {
    this.img.src = poseSrc(pose);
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
    else if (hold > 0 && this.sticky) this.hideCall = gsap.delayedCall(hold, () => { this.img.src = poseSrc('cool'); });
  }

  /** Flow: Paragrafi bleibt mit Sonnenbrille */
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
    gsap.set(this.el, { yPercent: 120, opacity: 0, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 });
    this.img.src = poseSrc('neutral');
  }
}
