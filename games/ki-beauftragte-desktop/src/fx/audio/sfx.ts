/*
 * Soundeffekte: jeweils Transient + Körper + Schwanz, mit leichter Zufallsvariation.
 * key = Tonart der Musik (Halbtöne relativ zu C), damit Plings & Jingles harmonisch passen.
 */
import { bell, clamp, filtered, mtof, noise, rnd, scaleNote, tone, vary, type Kit } from './core.ts';

/** Blechbläser-Akkord: verstimmte Sägezähne durch Filter mit „Anblas“-Hüllkurve */
function brass(k: Kit, t: number, notes: number[], d: number, vol: number): void {
  const { k: fk, f } = filtered(k, t, d + 0.4, 'lowpass', 500, undefined, 1.2, true);
  f.frequency.exponentialRampToValueAtTime(3400, t + 0.05);
  f.frequency.exponentialRampToValueAtTime(1300, t + Math.max(0.12, d));
  for (const m of notes) {
    for (const dt of [-9, 9]) tone(fk, { f: mtof(m), t, d: d + 0.25, hold: d, a: 0.018, vol, type: 'sawtooth', detune: dt + rnd(-3, 3) });
  }
}

/** Kurzer Sub-Schlag (Pauke/Aufprall) */
function thump(k: Kit, t: number, f: number, d: number, vol: number): void {
  tone(k, { f, to: Math.max(28, f * 0.32), glide: d * 0.6, t, d, vol });
}

// ---------- Karte & Swipe ----------
export function grab(k: Kit, t: number): void {
  const p = vary(1, 0.07);
  tone(k, { f: 230 * p, to: 410 * p, glide: 0.05, t, d: 0.09, vol: vary(0.15, 0.1) });
  noise(k, { t, d: 0.028, vol: 0.05, type: 'bandpass', f0: 2600 * p, q: 2 });
  noise(k, { t: t + 0.01, d: 0.08, vol: 0.022, type: 'highpass', f0: 3800 });
}

/** Whoosh: Bandpass-Rauschen mit Sweep, wandert im Stereobild Richtung pan */
export function whoosh(k: Kit, t: number, pan = 0, bright = 1): void {
  const c = k.ctx;
  const d = vary(0.3, 0.1);
  const s = c.createBufferSource();
  s.buffer = k.noise;
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 1.3;
  const f0 = 380 * bright * vary(1, 0.12);
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f0 * 7, t + d * 0.5);
  f.frequency.exponentialRampToValueAtTime(f0 * 2.4, t + d);
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vary(0.26, 0.12), t + d * 0.42);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(f).connect(g);
  let p: StereoPannerNode | null = null;
  if (pan && typeof c.createStereoPanner === 'function') {
    p = c.createStereoPanner();
    p.pan.setValueAtTime(clamp(-pan * 0.35, -1, 1), t);
    p.pan.linearRampToValueAtTime(clamp(pan, -1, 1), t + d);
    g.connect(p).connect(k.out);
  } else {
    g.connect(k.out);
  }
  s.onended = () => { s.disconnect(); f.disconnect(); g.disconnect(); p?.disconnect(); };
  s.start(t, Math.random() * 0.8);
  s.stop(t + d + 0.03);
  // tiefe „Luft“
  noise(k, { t, a: d * 0.3, d: d * 0.85, vol: 0.07, type: 'lowpass', f0: 520, pan: pan * 0.5 });
}

// ---------- Richtig / Combo / Flow ----------
/** Glänzendes Pling, steigt mit der Combo die Dur-Tonleiter hinauf */
export function pling(k: Kit, t: number, key: number, streak: number): void {
  const m = scaleNote(key, 72, clamp(streak - 1, 0, 13));
  const f = mtof(m);
  const det = rnd(-6, 6);
  const v = vary(1, 0.08);
  const pan = rnd(-0.18, 0.18);
  noise(k, { t, d: 0.02, vol: 0.06 * v, type: 'highpass', f0: 7000, pan });
  bell(k, { f, t, d: 0.55, vol: 0.19 * v, ratio: 4, index: 1.1, detune: det, pan, wet: true });
  tone(k, { f: f * 2, t: t + 0.012, d: 0.3, vol: 0.04 * v, detune: det, pan: -pan, wet: true });
  if (streak >= 5) tone(k, { f: f * 1.5, t: t + 0.055, d: 0.35, vol: 0.035 * v, type: 'triangle', pan: -pan, wet: true });
}

/** Combo-Stufe: Glocken-Arpeggio + Schimmer + weicher Sub */
export function combo(k: Kit, t: number, key: number, level: number): void {
  const base = level >= 2 ? 84 : 72;
  [0, 2, 4, 7].forEach((d, i) => bell(k, { f: mtof(scaleNote(key, base, d)), t: t + i * 0.045, d: 0.4, vol: 0.09, ratio: 2, index: 1, pan: -0.4 + i * 0.27, wet: true }));
  noise(k, { t, a: 0.14, d: 0.45, vol: 0.035, type: 'highpass', f0: 7500, wet: true });
  thump(k, t, 115, 0.25, 0.2);
}

/** Flow-Start: kurzer Riser + Impact mit Dur-Akkord */
export function flowStart(k: Kit, t: number, key: number): void {
  noise(k, { t, a: 0.2, d: 0.24, vol: 0.15, type: 'bandpass', f0: 700, f1: 7000, glide: 0.22, q: 1.2 });
  tone(k, { f: 330, to: 1320, glide: 0.22, t, a: 0.18, d: 0.24, vol: 0.045, type: 'triangle' });
  const ti = t + 0.2;
  thump(k, ti, 125, 0.55, 0.6);
  noise(k, { t: ti, d: 0.3, vol: 0.22, type: 'lowpass', f0: 4200, f1: 300 });
  noise(k, { t: ti, d: 1.3, vol: 0.05, type: 'highpass', f0: 5500, wet: true });
  brass(k, ti, [0, 4, 7, 12].map((n) => 60 + key + n), 0.45, 0.032);
  [12, 16, 19, 24].forEach((n, i) => bell(k, { f: mtof(72 + key + n), t: ti + 0.05 + i * 0.04, d: 0.5, vol: 0.05, ratio: 2, pan: -0.3 + i * 0.2, wet: true }));
}

/** Flow-Ende: „Power-down“ / Tape-Stop */
export function flowBreak(k: Kit, t: number, key: number): void {
  const { k: fk } = filtered(k, t, 0.6, 'lowpass', 2400, 180, 2);
  tone(fk, { f: mtof(67 + key), to: mtof(43 + key), glide: 0.55, t, d: 0.6, vol: 0.11, type: 'sawtooth' });
  tone(fk, { f: mtof(74 + key), to: mtof(50 + key), glide: 0.5, t, d: 0.55, vol: 0.06, type: 'square' });
  noise(k, { t, d: 0.45, vol: 0.07, type: 'lowpass', f0: 2000, f1: 150 });
}

// ---------- Fehler / Konsequenz ----------
/** Dumpfer Stempel (heavy = Rundenende) */
export function stamp(k: Kit, t: number, heavy: boolean): void {
  const v = vary(1, 0.08);
  const p = vary(1, 0.05);
  tone(k, { f: 150 * p, to: 42, glide: 0.16, t, d: heavy ? 0.5 : 0.32, vol: 0.68 * v });
  noise(k, { t, d: 0.1, vol: 0.42 * v, type: 'lowpass', f0: 2600 * p, f1: 300 });
  noise(k, { t, d: 0.05, vol: 0.26 * v, type: 'bandpass', f0: 950 * p, q: 3 });
  noise(k, { t: t + 0.003, d: 0.035, vol: 0.09, type: 'highpass', f0: 3500, wet: heavy });
  if (heavy) noise(k, { t, d: 0.8, vol: 0.12, type: 'lowpass', f0: 500, f1: 80, wet: true });
}

/** „Wah-wah“: zwei absteigende Sägezahn-Töne durch einen wandernden Filter */
export function wah(k: Kit, t: number, key: number): void {
  const { k: fk, f } = filtered(k, t, 0.7, 'lowpass', 300, undefined, 7);
  f.frequency.exponentialRampToValueAtTime(1500, t + 0.09);
  f.frequency.exponentialRampToValueAtTime(380, t + 0.2);
  f.frequency.exponentialRampToValueAtTime(1300, t + 0.3);
  f.frequency.exponentialRampToValueAtTime(260, t + 0.65);
  const m = 55 + ((key + 12) % 12) * 0.5; // Lage bleibt etwa gleich
  tone(fk, { f: mtof(m), t, a: 0.02, hold: 0.15, d: 0.2, vol: 0.13, type: 'sawtooth' });
  tone(fk, { f: mtof(m - 1), to: mtof(m - 3), glide: 0.4, t: t + 0.2, a: 0.02, hold: 0.25, d: 0.45, vol: 0.13, type: 'sawtooth' });
}

/** Konsequenz-Akte: tiefer Aufprall + Rumpeln + Papierflattern + dunkle Dissonanz */
export function consequence(k: Kit, t: number, key: number): void {
  thump(k, t, 80, 1.1, 0.78);
  noise(k, { t, d: 1.0, vol: 0.3, type: 'lowpass', f0: 650, f1: 60 });
  noise(k, { t, d: 0.08, vol: 0.28, type: 'bandpass', f0: 1200, q: 1.5 });
  for (let i = 0; i < 6; i++) {
    noise(k, { t: t + 0.04 + i * rnd(0.03, 0.055), d: rnd(0.04, 0.09), vol: rnd(0.04, 0.1), type: 'bandpass', f0: rnd(2400, 5200), q: 1.4, pan: rnd(-0.6, 0.6) });
  }
  noise(k, { t: t + 0.32, d: 0.07, vol: 0.15, type: 'highpass', f0: 1500, wet: true });
  const { k: fk } = filtered(k, t, 1.3, 'lowpass', 500, 200, 1, true);
  tone(fk, { f: mtof(40 + key), t, a: 0.1, d: 1.3, vol: 0.05, type: 'sawtooth' });
  tone(fk, { f: mtof(41 + key), t, a: 0.1, d: 1.3, vol: 0.05, type: 'sawtooth' });
}

// ---------- Zeit ----------
/** Countdown 3-2-1 (Marimba) bzw. „Los!“ (Akkord + Impact) */
export function countdown(k: Kit, t: number, key: number, final: boolean): void {
  if (!final) {
    const f = mtof(79 + key);
    tone(k, { f, t, d: 0.3, vol: 0.2 });
    tone(k, { f: f * 4, t, d: 0.04, vol: 0.045 });
    noise(k, { t, d: 0.015, vol: 0.05, type: 'bandpass', f0: 3000, q: 2 });
    thump(k, t, 100, 0.12, 0.22);
    return;
  }
  [0, 4, 7, 12].forEach((n, i) => bell(k, { f: mtof(72 + key + n), t: t + i * 0.012, d: 0.7, vol: 0.08, ratio: 2, pan: -0.3 + i * 0.2, wet: true }));
  brass(k, t, [60 + key, 64 + key, 67 + key], 0.3, 0.03);
  thump(k, t, 115, 0.45, 0.55);
  noise(k, { t, a: 0.05, d: 0.6, vol: 0.08, type: 'highpass', f0: 3000, f1: 8000, wet: true });
}

/** Eilkarten-Ticken: Tick/Tack abwechselnd */
export function tick(k: Kit, t: number, tock: boolean): void {
  const p = vary(1, 0.03);
  noise(k, { t, d: 0.035, vol: 0.26, type: 'bandpass', f0: (tock ? 2300 : 3200) * p, q: 4 });
  tone(k, { f: (tock ? 1050 : 1450) * p, t, d: 0.03, vol: 0.07 });
}

export function heartbeat(k: Kit, t: number): void {
  const v = vary(1, 0.06);
  thump(k, t, 62, 0.18, 0.62 * v);
  noise(k, { t, d: 0.09, vol: 0.16 * v, type: 'lowpass', f0: 220 });
  thump(k, t + 0.19, 56, 0.22, 0.48 * v);
}

export function timeBonus(k: Kit, t: number, key: number): void {
  bell(k, { f: mtof(84 + key), t, d: 0.3, vol: 0.1, ratio: 3.5, pan: -0.15, wet: true });
  bell(k, { f: mtof(91 + key), t: t + 0.06, d: 0.45, vol: 0.1, ratio: 3.5, pan: 0.15, wet: true });
  noise(k, { t, d: 0.02, vol: 0.05, type: 'highpass', f0: 6000 });
}

// ---------- Sonderkarten ----------
/** Trickkarte aufdecken: Lupen-Swoosh + aufsteigender Glockenschimmer */
export function reveal(k: Kit, t: number, key: number): void {
  noise(k, { t, a: 0.08, d: 0.3, vol: 0.07, type: 'bandpass', f0: 1500, f1: 6500, q: 1.5 });
  [0, 4, 7, 11, 14, 19].forEach((n, i) => bell(k, { f: mtof(84 + key + n), t: t + 0.04 + i * 0.035, d: 0.45, vol: 0.06 - i * 0.006, ratio: 3.5, index: 0.8, pan: -0.5 + i * 0.2, wet: true }));
  tone(k, { f: mtof(96 + key), t: t + 0.05, a: 0.15, d: 0.6, vol: 0.02, wet: true, detune: -8 });
  tone(k, { f: mtof(96 + key), t: t + 0.05, a: 0.15, d: 0.6, vol: 0.02, wet: true, detune: 8 });
}

/** Goldkarte: „Ka-ching“ + Münzkaskade */
export function gold(k: Kit, t: number, key: number): void {
  bell(k, { f: mtof(88 + key), t, d: 0.25, vol: 0.09, ratio: 2.76, index: 1.2 });
  bell(k, { f: mtof(95 + key), t: t + 0.07, d: 0.6, vol: 0.1, ratio: 2.76, index: 1.2, wet: true });
  let tt = t + 0.12;
  for (let i = 0; i < 7; i++) {
    bell(k, { f: rnd(2100, 3300), t: tt, d: rnd(0.15, 0.3), vol: rnd(0.03, 0.06), ratio: 2.76, index: 1.4, pan: rnd(-0.7, 0.7), wet: true });
    tt += rnd(0.035, 0.08) * (1 - i * 0.06);
  }
  thump(k, t, 140, 0.15, 0.2);
}

/** Joker: „Bloop“ nach oben + Magie-Schimmer + Zweiklang */
export function joker(k: Kit, t: number, key: number): void {
  tone(k, { f: 380, to: 950, glide: 0.07, t, d: 0.09, vol: 0.2, type: 'sine' });
  noise(k, { t, a: 0.1, d: 0.45, vol: 0.05, type: 'highpass', f0: 2500, f1: 9000, wet: true });
  bell(k, { f: mtof(scaleNote(key, 72, 4)), t: t + 0.06, d: 0.35, vol: 0.11, ratio: 2, pan: -0.2, wet: true });
  bell(k, { f: mtof(scaleNote(key, 72, 7)), t: t + 0.15, d: 0.55, vol: 0.11, ratio: 2, pan: 0.2, wet: true });
}

// ---------- Endscreen ----------
/** Punkte-Hochzählen: Tick-Serie, die wie power2.out langsamer wird und dabei ansteigt */
export function countUp(k: Kit, t: number, key: number, dur: number): void {
  const n = Math.round(clamp(dur * 14, 6, 22));
  for (let i = 1; i <= n; i++) {
    const tt = t + dur * (1 - Math.sqrt(1 - i / n));
    const deg = Math.floor((i / n) * 9);
    bell(k, { f: mtof(scaleNote(key, 79, deg)), t: tt, d: 0.08, vol: 0.045, ratio: 2, index: 0.8, pan: rnd(-0.2, 0.2) });
    noise(k, { t: tt, d: 0.012, vol: 0.03, type: 'highpass', f0: 5000 });
  }
  bell(k, { f: mtof(scaleNote(key, 84, 0)), t: t + dur + 0.02, d: 0.6, vol: 0.12, ratio: 4, wet: true });
}

/** Rekord-Fanfare: Ta-ta-ta-TAAA, ta-ta-TAAAA mit Pauken & Becken */
export function fanfare(k: Kit, t: number, key: number): void {
  const R = 60 + key;
  brass(k, t, [R + 7], 0.07, 0.05);
  brass(k, t + 0.11, [R + 7], 0.07, 0.05);
  brass(k, t + 0.22, [R + 7], 0.07, 0.05);
  brass(k, t + 0.33, [R, R + 4, R + 7, R + 12], 0.42, 0.032);
  thump(k, t + 0.33, 95, 0.5, 0.5);
  brass(k, t + 0.82, [R + 5, R + 9, R + 12], 0.12, 0.035);
  brass(k, t + 0.98, [R + 7, R + 11, R + 14], 0.12, 0.035);
  const tf = t + 1.14;
  brass(k, tf, [R + 12, R + 16, R + 19, R + 24], 1.0, 0.03);
  thump(k, tf, 100, 0.7, 0.6);
  noise(k, { t: tf, d: 1.8, vol: 0.07, type: 'highpass', f0: 5000, wet: true });
  [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => bell(k, { f: mtof(R + 24 + n), t: tf + 0.05 + i * 0.05, d: 0.5, vol: 0.045, ratio: 3.5, pan: -0.6 + i * 0.2, wet: true }));
}

/** Rundenende: Gong + absteigender Glocken-Dreiklang (neutral, nicht traurig) */
export function gameOver(k: Kit, t: number, key: number): void {
  bell(k, { f: mtof(48 + key), t, d: 1.8, vol: 0.22, ratio: 1.4, index: 2, wet: true });
  thump(k, t, 90, 0.5, 0.45);
  [19, 16, 12].forEach((n, i) => bell(k, { f: mtof(72 + key + n), t: t + 0.1 + i * 0.14, d: 0.5, vol: 0.09, ratio: 2, wet: true }));
}

/** Kurzer, positiver Endscreen-Jingle (ohne Rekord) */
export function endJingle(k: Kit, t: number, key: number): void {
  const R = 72 + key;
  [0, 4, 7, 12].forEach((n, i) => bell(k, { f: mtof(R + n), t: t + i * 0.09, d: 0.4, vol: 0.09, ratio: 2, pan: -0.3 + i * 0.2, wet: true }));
  brass(k, t + 0.36, [R - 12 + 5, R - 12 + 9, R - 12 + 12], 0.18, 0.022);
  brass(k, t + 0.56, [R - 12, R - 12 + 4, R - 12 + 7, R], 0.5, 0.022);
  bell(k, { f: mtof(R + 16), t: t + 0.56, d: 0.8, vol: 0.08, ratio: 3.5, wet: true });
}

// ---------- UI ----------
export function click(k: Kit, t: number): void {
  const p = vary(1, 0.06);
  tone(k, { f: 1150 * p, to: 650 * p, glide: 0.03, t, d: 0.045, vol: 0.11 });
  noise(k, { t, d: 0.012, vol: 0.04, type: 'highpass', f0: 5000 });
}
