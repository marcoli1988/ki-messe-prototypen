/* Screen-Shake (nur transform) – bei reduced-motion abgeschaltet */
import { gsap } from 'gsap';
import { motion } from './motion.ts';

export function shake(target: HTMLElement, strength = 10, duration = 0.4): void {
  if (motion.reduced) return;
  gsap.killTweensOf(target, 'x,y,rotation');
  const steps = 7;
  const tl = gsap.timeline({ onComplete: () => { gsap.set(target, { x: 0, y: 0, rotation: 0 }); } });
  for (let i = 0; i < steps; i++) {
    const k = 1 - i / steps;
    tl.to(target, {
      x: (Math.random() * 2 - 1) * strength * k,
      y: (Math.random() * 2 - 1) * strength * 0.6 * k,
      rotation: (Math.random() * 2 - 1) * 0.8 * k,
      duration: duration / steps,
      ease: 'sine.inOut',
    });
  }
  tl.to(target, { x: 0, y: 0, rotation: 0, duration: 0.05 });
}
