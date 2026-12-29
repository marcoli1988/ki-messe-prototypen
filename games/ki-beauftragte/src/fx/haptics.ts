/* Vibration (nur wo vorhanden, z. B. Android-Chrome) */
export function vibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
  } catch {
    /* manche Browser werfen ohne Nutzerinteraktion – ignorieren */
  }
}
