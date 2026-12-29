/* Globale Bewegungs-Einstellungen: prefers-reduced-motion und ?fast=1 */
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

export const motion = {
  reduced: mq?.matches ?? false,
  /** Faktor für UI-Wartezeiten (?fast=1 → kürzer) */
  speed: 1,
};

mq?.addEventListener?.('change', (e) => { motion.reduced = e.matches; });

/** Dauer in Sekunden, skaliert mit ?fast */
export function dur(seconds: number): number {
  return seconds * motion.speed;
}
