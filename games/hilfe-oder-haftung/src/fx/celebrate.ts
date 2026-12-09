/* Belohnungs-Effekte: Druckwellen-Ring, Banner mit Strahlenkranz, Farbblitz – nur transform/opacity, DOM-Elemente im Overlay */
import { gsap } from 'gsap';
import { motion } from './motion.ts';

export type Tone = 'green' | 'amber' | 'rose' | 'slate';

function local(layer: HTMLElement, clientX: number, clientY: number): { x: number; y: number } {
  const r = layer.getBoundingClientRect();
  return { x: clientX - r.left, y: clientY - r.top };
}

/** Expandierender Ring um einen Punkt (Client-Koordinaten) */
export function ring(layer: HTMLElement, clientX: number, clientY: number, tone: Tone = 'green', size = 260, delay = 0): void {
  if (motion.reduced) return;
  const el = document.createElement('div');
  el.className = `fx-ring passive tone-${tone}`;
  el.style.width = el.style.height = `${size}px`;
  layer.append(el);
  const p = local(layer, clientX, clientY);
  gsap.set(el, { x: p.x, y: p.y, xPercent: -50, yPercent: -50, scale: 0.15, opacity: 0 });
  gsap.timeline({ delay, onComplete: () => el.remove() })
    .set(el, { opacity: 0.9 })
    .to(el, { scale: 1, duration: 0.55, ease: 'power3.out' })
    .to(el, { opacity: 0, duration: 0.4, ease: 'power1.in' }, 0.15);
}

/** Kurzer Farbblitz über den ganzen Bildschirm */
export function flash(layer: HTMLElement, tone: Tone = 'amber', strength = 0.4): void {
  if (motion.reduced) return;
  const el = document.createElement('div');
  el.className = `fx-flash passive tone-${tone}`;
  layer.append(el);
  gsap.fromTo(el, { opacity: strength }, { opacity: 0, duration: 0.5, ease: 'power2.out', onComplete: () => el.remove() });
}

export interface BannerOptions {
  sub?: string;
  tone?: Tone;
  /** Strahlenkranz hinter dem Banner (für die großen Momente) */
  rays?: boolean;
  /** Position als Anteil der Layer-Höhe */
  at?: number;
  hold?: number;
  small?: boolean;
}

let current: { el: HTMLElement; big: boolean } | null = null;

/**
 * Banner knallt herein, hält kurz, fliegt nach oben weg.
 * Es ist immer nur eines sichtbar: ein großes verdrängt das laufende, ein kleines entfällt, solange ein großes läuft.
 */
export function banner(layer: HTMLElement, text: string, o: BannerOptions = {}): void {
  const { sub, tone = 'amber', rays = false, at = 0.4, hold = 0.75, small = false } = o;
  if (current?.el.isConnected) {
    if (small && current.big) return;
    const old = current.el;
    gsap.killTweensOf(old.querySelectorAll('*'));
    gsap.to(old, { opacity: 0, scale: 0.9, duration: 0.12, onComplete: () => old.remove() });
  }
  const wrap = document.createElement('div');
  wrap.className = `fx-banner passive tone-${tone}${small ? ' small' : ''}`;
  if (rays && !motion.reduced) {
    const r = document.createElement('div');
    r.className = 'fx-rays';
    wrap.append(r);
    gsap.fromTo(r, { scale: 0.2, opacity: 0, rotation: 0 }, { scale: 1, opacity: 1, rotation: 50, duration: hold + 0.7, ease: 'power2.out' });
    gsap.to(r, { opacity: 0, duration: 0.3, delay: hold + 0.35 });
  }
  const plate = document.createElement('div');
  plate.className = 'fx-plate';
  const b = document.createElement('b');
  b.textContent = text;
  plate.append(b);
  if (sub) {
    const s = document.createElement('span');
    s.textContent = sub;
    plate.append(s);
  }
  const shine = document.createElement('i');
  plate.append(shine);
  wrap.append(plate);
  layer.append(wrap);
  current = { el: wrap, big: !small };
  const lr = layer.getBoundingClientRect();
  gsap.set(wrap, { x: lr.width / 2, y: lr.height * at, xPercent: -50, yPercent: -50 });
  const tl = gsap.timeline({ onComplete: () => wrap.remove() });
  if (motion.reduced) {
    tl.fromTo(plate, { opacity: 0 }, { opacity: 1, duration: 0.15 }).to(plate, { opacity: 0, duration: 0.2, delay: hold });
    return;
  }
  tl.fromTo(plate, { scale: 0.2, rotation: -10, opacity: 0 }, { scale: 1, rotation: -3, opacity: 1, duration: 0.32, ease: 'back.out(2.6)' })
    .fromTo(shine, { xPercent: -160 }, { xPercent: 360, duration: 0.6, ease: 'power1.inOut' }, 0.12)
    .to(plate, { scale: 1.05, duration: hold / 2, yoyo: true, repeat: 1, ease: 'sine.inOut' }, 0.32)
    .to(plate, { y: -46, scale: 0.9, opacity: 0, duration: 0.28, ease: 'power2.in' });
}
