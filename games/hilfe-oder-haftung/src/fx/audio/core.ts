/*
 * Synth-Bausteine: kurzlebige Stimmen, die sich nach dem Ende selbst trennen (keine Leaks).
 * Alles wird auf AudioContext-Zeit geplant.
 */

export const MAJOR = [0, 2, 4, 5, 7, 9, 11] as const;

export const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);
export const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
/** Wert ± amt (relativ) */
export const vary = (v: number, amt: number): number => v * (1 + (Math.random() * 2 - 1) * amt);
export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];

/** Ton der Dur-Tonleiter: Stufe (0-basiert, auch > 6) über Grundton base + key */
export function scaleNote(key: number, base: number, degree: number): number {
  const d = Math.floor(degree);
  return base + key + 12 * Math.floor(d / 7) + MAJOR[((d % 7) + 7) % 7];
}

/** MIDI-Ton per Oktavfaltung in [lo, hi] bringen */
export function fold(m: number, lo: number, hi: number): number {
  let n = m;
  while (n < lo) n += 12;
  while (n > hi) n -= 12;
  return n;
}

/** Ziel einer Stimme: trockener Ausgang + optionaler Hall-/Delay-Send */
export interface Kit {
  ctx: AudioContext;
  noise: AudioBuffer;
  out: AudioNode;
  wet: AudioNode | null;
}

export function makeKit(ctx: AudioContext, noiseBuf: AudioBuffer, out: AudioNode, wet: AudioNode | null = null): Kit {
  return { ctx, noise: noiseBuf, out, wet };
}

const hasPanner = (c: AudioContext): boolean => typeof c.createStereoPanner === 'function';

/** Hüllkurve: linearer Attack, optional Halten, exponentielles Ausklingen */
function env(p: AudioParam, t: number, a: number, d: number, vol: number, hold?: number): void {
  const v = Math.max(0.0002, vol);
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(v, t + a);
  if (hold !== undefined && hold > a && hold < d) p.setValueAtTime(v, t + hold);
  p.exponentialRampToValueAtTime(0.0001, t + d);
}

/** Gain → (Panner) → out (+ wet). Gibt Zusatz-Nodes zum späteren Trennen zurück */
function route(k: Kit, g: GainNode, pan: number | undefined, wet: boolean | undefined, out?: AudioNode): AudioNode[] {
  const c = k.ctx;
  const extra: AudioNode[] = [];
  let tail: AudioNode = g;
  if (pan && hasPanner(c)) {
    const p = c.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    g.connect(p);
    tail = p;
    extra.push(p);
  }
  tail.connect(out ?? k.out);
  if (wet && k.wet) tail.connect(k.wet);
  return extra;
}

export interface ToneOpts {
  f: number;
  t: number;
  d: number;
  vol: number;
  type?: OscillatorType;
  a?: number;
  hold?: number;
  /** Ziel-Frequenz (Glide) */
  to?: number;
  glide?: number;
  detune?: number;
  pan?: number;
  wet?: boolean;
  out?: AudioNode;
}

export function tone(k: Kit, o: ToneOpts): void {
  const c = k.ctx;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.f, o.t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, o.t + (o.glide ?? o.d));
  if (o.detune) osc.detune.value = o.detune;
  env(g.gain, o.t, o.a ?? 0.004, o.d, o.vol, o.hold);
  osc.connect(g);
  const extra = route(k, g, o.pan, o.wet, o.out);
  osc.onended = () => { osc.disconnect(); g.disconnect(); extra.forEach((n) => n.disconnect()); };
  osc.start(o.t);
  osc.stop(o.t + o.d + 0.03);
}

export interface NoiseOpts {
  t: number;
  d: number;
  vol: number;
  /** null = ungefiltert (z. B. in einen geteilten Filter-Bus) */
  type?: BiquadFilterType | null;
  f0?: number;
  f1?: number;
  glide?: number;
  q?: number;
  a?: number;
  hold?: number;
  pan?: number;
  wet?: boolean;
  out?: AudioNode;
}

export function noise(k: Kit, o: NoiseOpts): void {
  const c = k.ctx;
  const s = c.createBufferSource();
  s.buffer = k.noise;
  s.loop = true;
  const g = c.createGain();
  env(g.gain, o.t, o.a ?? 0.003, o.d, o.vol, o.hold);
  let f: BiquadFilterNode | null = null;
  if (o.type) {
    f = c.createBiquadFilter();
    f.type = o.type;
    f.Q.value = o.q ?? 0.8;
    f.frequency.setValueAtTime(o.f0 ?? 1000, o.t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, o.t + (o.glide ?? o.d));
    s.connect(f).connect(g);
  } else {
    s.connect(g);
  }
  const extra = route(k, g, o.pan, o.wet, o.out);
  s.onended = () => { s.disconnect(); f?.disconnect(); g.disconnect(); extra.forEach((n) => n.disconnect()); };
  s.start(o.t, Math.random() * 0.9);
  s.stop(o.t + o.d + 0.03);
}

export interface BellOpts {
  f: number;
  t: number;
  d: number;
  vol: number;
  /** Modulator/Träger-Verhältnis: 2 = weich, 3.5 = gläsern, 2.76 = metallisch */
  ratio?: number;
  /** Modulationsindex (Helligkeit des Anschlags) */
  index?: number;
  detune?: number;
  pan?: number;
  wet?: boolean;
  out?: AudioNode;
}

/** FM-Glocke: heller Anschlag, der weich ausklingt */
export function bell(k: Kit, o: BellOpts): void {
  const c = k.ctx;
  const car = c.createOscillator();
  const mod = c.createOscillator();
  const mg = c.createGain();
  const g = c.createGain();
  car.frequency.value = o.f;
  mod.frequency.value = o.f * (o.ratio ?? 3.5);
  if (o.detune) { car.detune.value = o.detune; mod.detune.value = o.detune; }
  const idx = Math.max(2, (o.index ?? 1.5) * o.f);
  mg.gain.setValueAtTime(idx, o.t);
  mg.gain.exponentialRampToValueAtTime(Math.max(1, idx * 0.03), o.t + o.d * 0.6);
  mod.connect(mg);
  mg.connect(car.frequency);
  env(g.gain, o.t, 0.002, o.d, o.vol);
  car.connect(g);
  const extra = route(k, g, o.pan, o.wet, o.out);
  car.onended = () => { car.disconnect(); mod.disconnect(); mg.disconnect(); g.disconnect(); extra.forEach((n) => n.disconnect()); };
  mod.start(o.t);
  car.start(o.t);
  mod.stop(o.t + o.d + 0.03);
  car.stop(o.t + o.d + 0.03);
}

/** Temporärer Filter für eine Stimmengruppe (Akkord, Wah); trennt sich nach Ablauf selbst */
export function filtered(k: Kit, t: number, d: number, type: BiquadFilterType, f0: number, f1?: number, q = 0.8, wet = false): { k: Kit; f: BiquadFilterNode } {
  const c = k.ctx;
  const f = c.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + d);
  f.connect(k.out);
  if (wet && k.wet) f.connect(k.wet);
  const ms = (t - c.currentTime + d + 0.8) * 1000;
  window.setTimeout(() => f.disconnect(), Math.max(50, ms));
  return { k: { ctx: c, noise: k.noise, out: f, wet: null }, f };
}

/** 1 s weißes Rauschen (Loop, Start an Zufallsposition) */
export function makeNoise(c: AudioContext): AudioBuffer {
  const len = c.sampleRate;
  const b = c.createBuffer(1, len, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/** Kleiner Raum: Stereo-Impulsantwort mit Vorverzögerung, frühen Reflexionen und dunkler werdendem Nachhall */
export function makeImpulse(c: AudioContext, seconds = 1.1, decay = 3.2): AudioBuffer {
  const rate = c.sampleRate;
  const len = Math.floor(rate * seconds);
  const pre = Math.floor(rate * 0.012);
  const b = c.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    let lp = 0;
    for (let i = pre; i < len; i++) {
      const x = (i - pre) / (len - pre);
      const damp = 0.85 - 0.7 * x; // wird mit der Zeit dunkler
      lp += (Math.random() * 2 - 1 - lp) * damp;
      d[i] = lp * Math.pow(1 - x, decay);
    }
    // frühe Reflexionen
    for (let r = 0; r < 6; r++) {
      const i = pre + Math.floor(rate * rnd(0.004, 0.045));
      if (i < len) d[i] += (Math.random() < 0.5 ? -1 : 1) * rnd(0.3, 0.7);
    }
  }
  return b;
}
