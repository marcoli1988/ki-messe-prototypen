/* Test-Parameter aus der URL (siehe README) */
export interface Params {
  seed: number | null;
  /** Schichtdauer in Sekunden */
  time: number | null;
  /** Endscreen mit Demodaten */
  end: boolean;
  fast: boolean;
  /** Messe-Betrieb: keine Links aus dem Spiel heraus */
  kiosk: boolean;
}

export function parseParams(search: string): Params {
  const q = new URLSearchParams(search);
  const num = (k: string): number | null => {
    const v = q.get(k);
    if (v === null || v.trim() === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const time = num('time');
  return {
    seed: num('seed'),
    time: time !== null && time > 0 ? Math.min(time, 999) : null,
    end: q.get('end') === '1',
    fast: q.get('fast') === '1',
    kiosk: q.get('kiosk') === '1',
  };
}
