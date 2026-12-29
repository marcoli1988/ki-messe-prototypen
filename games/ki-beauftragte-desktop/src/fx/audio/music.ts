/*
 * Adaptive Musik („Quizshow trifft Lo-fi-Pop“), Lookahead-Scheduler auf AudioContext-Zeit.
 * Schichten: Basis (Kick, Bass, Akkord-Pad mit Pumpen) · Combo (Snap, Hi-Hats, Arpeggio)
 *            · Flow (Lead-Melodie, Four-on-the-floor, Delay) · Spannung (Puls-Bass, Uhr-Ticks, Tempo hoch).
 * Combo/Flow wechseln taktgenau mit Einblendung, Spannung schlaggenau.
 * Variation: zufällige Tonart pro Runde, wechselnde Akkordfolgen/Bass-/Kick-Muster/Motive alle 8 Takte.
 */
import { fold, makeKit, mtof, noise, pick, scaleNote, tone, type Kit } from './core.ts';

export interface MusicState {
  combo: boolean;
  flow: boolean;
  tension: boolean;
}

const BPM = 112;
const LOOKAHEAD = 0.15;
const SWING = 0.12;

/** Akkordfolgen als Stufen der Dur-Tonleiter (0 = I) */
const PROGS: readonly (readonly number[])[] = [
  [0, 4, 5, 3], // I V vi IV
  [5, 3, 0, 4], // vi IV I V
  [0, 5, 3, 4], // I vi IV V
  [3, 0, 4, 5], // IV I V vi
  [0, 2, 3, 4], // I iii IV V
  [3, 4, 2, 5], // IV V iii vi
  [0, 3, 5, 4], // I IV vi V
];

/** Bass: Halbtöne über dem Akkordgrundton, null = Pause */
const BASS: readonly (readonly (number | null)[])[] = [
  [0, null, null, 0, null, null, 0, null, 0, null, null, 0, null, 12, null, 7],
  [0, null, 0, null, null, null, 0, null, 0, null, 0, null, 7, null, 12, null],
  [0, null, null, null, 0, null, null, 7, null, null, 0, null, 12, null, 7, null],
  [0, null, null, 12, null, null, 0, null, null, 0, 7, null, 0, null, null, null],
];
const PULSE: readonly (number | null)[] = [0, null, 0, null, 0, null, 0, null, 0, null, 0, null, 0, null, 12, null];

const KICKS: readonly (readonly number[])[] = [[0, 8], [0, 6, 8], [0, 8, 11], [0, 7, 10]];
const KICK_DRIVE: readonly number[] = [0, 4, 8, 12];

/** Arpeggio: Tonleiterstufen relativ zum Akkordgrundton */
const ARP = [0, 2, 4, 7, 9, 7, 4, 2];

/** Lead-Motive: [Schritt, Stufe relativ zum Akkord, Länge in Schritten] */
const MOTIFS: readonly (readonly [number, number, number][])[] = [
  [[0, 4, 2], [2, 2, 2], [4, 0, 2], [6, 2, 2], [8, 4, 3], [12, 5, 2], [14, 4, 2]],
  [[0, 0, 3], [3, 2, 1], [4, 4, 4], [10, 2, 2], [12, 1, 2], [14, 2, 2]],
  [[0, 7, 2], [2, 6, 1], [3, 4, 3], [8, 2, 2], [10, 4, 2], [12, 0, 4]],
  [[2, 4, 2], [4, 4, 2], [6, 5, 2], [8, 4, 4], [12, 2, 4]],
  [[0, 2, 1], [1, 4, 1], [2, 7, 4], [8, 6, 2], [10, 4, 2], [12, 2, 2], [14, 4, 2]],
  [[0, 4, 6], [6, 2, 2], [8, 4, 2], [10, 5, 2], [12, 7, 4]],
];

export class Music {
  readonly input: GainNode;
  /** Tonart in Halbtönen relativ zu C */
  key = 0;

  private readonly c: AudioContext;
  private readonly getTarget: () => MusicState;
  private readonly silent: () => boolean;
  private readonly drums: Kit;
  private readonly bass: Kit;
  private readonly pad: Kit;
  private readonly comboDry: Kit;
  private readonly hats: Kit;
  private readonly arp: Kit;
  private readonly lead: Kit;
  private readonly pumpG: GainNode;
  private readonly comboG: GainNode;
  private readonly leadG: GainNode;
  private readonly delay: DelayNode;

  private timer: number | null = null;
  private next = 0;
  private step = 0;
  private bar = 0;
  private barIdx = 0;
  private tempo = BPM;
  private cur: MusicState = { combo: false, flow: false, tension: false };
  private prog: readonly number[] = PROGS[0];
  private chord = 0;
  private bassPat = 0;
  private kickPat = 0;
  private motifs: number[] = [0, 1, 0, 2];
  private intro = false;
  private tickTock = false;

  constructor(ctx: AudioContext, noiseBuf: AudioBuffer, getTarget: () => MusicState, silent: () => boolean) {
    const c = ctx;
    this.c = c;
    this.getTarget = getTarget;
    this.silent = silent;
    this.input = c.createGain();

    const drumsG = c.createGain();
    drumsG.gain.value = 0.9;
    drumsG.connect(this.input);

    const bassF = c.createBiquadFilter();
    bassF.type = 'lowpass';
    bassF.frequency.value = 680;
    bassF.Q.value = 2.5;
    bassF.connect(this.input);

    // Pad pumpt mit der Kick (Sidechain-Gefühl)
    const padF = c.createBiquadFilter();
    padF.type = 'lowpass';
    padF.frequency.value = 1500;
    padF.Q.value = 0.5;
    this.pumpG = c.createGain();
    padF.connect(this.pumpG).connect(this.input);

    this.comboG = c.createGain();
    this.comboG.gain.value = 0;
    this.comboG.connect(this.input);
    const hatF = c.createBiquadFilter();
    hatF.type = 'highpass';
    hatF.frequency.value = 6800;
    hatF.connect(this.comboG);

    const leadF = c.createBiquadFilter();
    leadF.type = 'lowpass';
    leadF.frequency.value = 3200;
    leadF.Q.value = 1;
    this.leadG = c.createGain();
    this.leadG.gain.value = 0;
    leadF.connect(this.leadG).connect(this.input);

    // Punktiertes Achtel-Delay für Arpeggio & Lead
    const send = c.createGain();
    send.gain.value = 0.28;
    this.delay = c.createDelay(1.5);
    this.delay.delayTime.value = (60 / BPM) * 0.75;
    const dF = c.createBiquadFilter();
    dF.type = 'lowpass';
    dF.frequency.value = 2300;
    const fb = c.createGain();
    fb.gain.value = 0.32;
    send.connect(this.delay).connect(dF);
    dF.connect(fb).connect(this.delay);
    dF.connect(this.input);
    this.leadG.connect(send);

    this.drums = makeKit(c, noiseBuf, drumsG);
    this.bass = makeKit(c, noiseBuf, bassF);
    this.pad = makeKit(c, noiseBuf, padF);
    this.comboDry = makeKit(c, noiseBuf, this.comboG);
    this.hats = makeKit(c, noiseBuf, hatF);
    this.arp = makeKit(c, noiseBuf, this.comboG, send);
    this.lead = makeKit(c, noiseBuf, leadF);
  }

  get running(): boolean {
    return this.timer !== null;
  }

  start(t: number): void {
    this.stop();
    this.step = 0;
    this.bar = 0;
    this.tempo = BPM;
    this.next = t;
    this.cur = { combo: false, flow: false, tension: false };
    for (const g of [this.comboG, this.leadG]) {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(0, t);
    }
    this.newSection();
    this.intro = true;
    this.timer = window.setInterval(this.run, 25);
    this.run();
  }

  stop(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  // ---------- Scheduler ----------
  private run = (): void => {
    const now = this.c.currentTime;
    if (this.next < now - 0.1) this.next = now + 0.05; // nach Hänger/Pause nicht nachholen
    while (this.next < now + LOOKAHEAD) {
      this.playStep(this.next);
      this.next += 60 / this.tempo / 4;
      this.step++;
    }
  };

  private newSection(): void {
    let p = pick(PROGS);
    while (p === this.prog) p = pick(PROGS);
    this.prog = p;
    this.bassPat = Math.floor(Math.random() * BASS.length);
    this.kickPat = Math.floor(Math.random() * KICKS.length);
    const a = Math.floor(Math.random() * MOTIFS.length);
    const b = (a + 1 + Math.floor(Math.random() * (MOTIFS.length - 1))) % MOTIFS.length;
    const c = Math.floor(Math.random() * MOTIFS.length);
    this.motifs = [a, b, a, c];
  }

  /** Weiche Ein-/Ausblendung einer Schicht ab Zeitpunkt t */
  private fade(g: GainNode, on: boolean, was: boolean, t: number, len: number): void {
    if (on === was) return;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(on ? 0 : 1, t);
    g.gain.linearRampToValueAtTime(on ? 1 : 0, t + len);
  }

  private note(deg: number, base: number, lo: number, hi: number): number {
    return fold(scaleNote(this.key, base, this.chord + deg), lo, hi);
  }

  private onBar(t: number, tg: MusicState, beat: number): void {
    this.barIdx = this.bar++;
    if (this.barIdx > 0 && this.barIdx % 8 === 0) this.newSection();
    const flow = tg.flow;
    const combo = tg.combo || flow;
    this.fade(this.comboG, combo, this.cur.combo, t, beat);
    this.fade(this.leadG, flow, this.cur.flow, t, beat * 0.5);
    this.cur.combo = combo;
    this.cur.flow = flow;
    this.chord = this.prog[this.barIdx % 4];
    this.delay.delayTime.setTargetAtTime(beat * 0.75, t, 0.05);
    const crash = this.intro || (flow && this.barIdx % 8 === 0);
    this.intro = false;
    if (this.silent()) return;

    // Akkord-Pad mit Septime (Lo-fi-Farbe), enge Lage durch Oktavfaltung
    const len = beat * 4;
    for (const d of [0, 2, 4, 6]) {
      tone(this.pad, { f: mtof(this.note(d, 48, 55, 71)), t, a: 0.06, hold: len - 0.05, d: len + 0.35, vol: 0.028, type: 'sawtooth', detune: (Math.random() * 2 - 1) * 9 });
    }
    if (crash) noise(this.drums, { t, d: 1.4, vol: 0.05, type: 'highpass', f0: 6000 });
  }

  private playStep(t: number): void {
    const s16 = this.step % 16;
    const sd = 60 / this.tempo / 4;
    const beat = sd * 4;
    const tg = this.getTarget();
    if (s16 === 0) this.onBar(t, tg, beat);
    if (s16 % 4 === 0) this.cur.tension = tg.tension;
    const goal = this.cur.tension ? BPM + 12 : this.cur.flow ? BPM + 6 : BPM;
    this.tempo += (goal - this.tempo) * 0.06;
    if (this.silent()) return;

    const { combo, flow, tension } = this.cur;
    const drive = flow || tension;
    const tt = s16 % 2 === 1 && !drive ? t + sd * SWING : t;
    const fillBar = this.barIdx % 8 === 7;

    // Kick (+ Pumpen des Pads)
    const kicks = drive ? KICK_DRIVE : KICKS[this.kickPat];
    if (kicks.includes(s16) || (fillBar && !combo && s16 === 14)) {
      tone(this.drums, { f: 140, to: 45, glide: 0.11, t, d: 0.3, vol: drive ? 0.58 : 0.5 });
      if (drive) noise(this.drums, { t, d: 0.015, vol: 0.05, type: 'highpass', f0: 2500 });
      this.pumpG.gain.setValueAtTime(0.4, t);
      this.pumpG.gain.linearRampToValueAtTime(1, t + beat * 0.55);
    }

    if (combo) {
      // Snap auf 2 & 4, Wirbel im letzten Takt des Abschnitts
      const roll = fillBar && s16 >= 12;
      if (s16 === 4 || s16 === 12 || roll) {
        const v = roll ? 0.08 + (s16 - 12) * 0.04 : flow ? 0.2 : 0.16;
        noise(this.comboDry, { t: tt, d: 0.12, vol: v, type: 'bandpass', f0: 1900, q: 1.1 });
        tone(this.comboDry, { f: 230, to: 170, glide: 0.05, t: tt, d: 0.06, vol: v * 0.4, type: 'triangle' });
      }
      // Hi-Hats
      if (s16 % 4 === 2) {
        const open = flow && (s16 === 6 || s16 === 14);
        noise(this.hats, { t: tt, d: open ? 0.18 : 0.04, vol: (open ? 0.07 : 0.1) * (0.85 + Math.random() * 0.3) });
      } else if (flow && s16 % 2 === 1) {
        noise(this.hats, { t: tt, d: 0.025, vol: 0.04 * (0.7 + Math.random() * 0.6) });
      }
      // Arpeggio (Achtel, im Flow Sechzehntel)
      if (flow || s16 % 2 === 0) {
        const i = flow ? s16 % 8 : (s16 / 2) % 8;
        tone(this.arp, { f: mtof(this.note(ARP[i], 72, 67, 88)), t: tt, d: 0.16, vol: flow ? 0.022 : 0.045, type: flow ? 'square' : 'triangle' });
      }
    }

    // Spannung: Uhr-Ticks auf Achteln
    if (tension && s16 % 2 === 0) {
      this.tickTock = !this.tickTock;
      tone(this.drums, { f: this.tickTock ? 1800 : 1350, t, d: 0.025, vol: 0.05 });
    }

    // Bass
    const pat = tension ? PULSE : BASS[this.bassPat];
    const b = pat[s16];
    if (b !== null) {
      let len = 1;
      while (len < 4 && pat[(s16 + len) % 16] === null) len++;
      const m = fold(scaleNote(this.key, 36, this.chord), 33, 45) + b;
      tone(this.bass, { f: mtof(m), t: tt, a: 0.006, hold: len * sd * 0.8, d: len * sd * 0.95 + 0.05, vol: tension ? 0.24 : 0.21, type: 'sawtooth' });
    }

    // Lead-Melodie im Flow
    if (flow) {
      const motif = MOTIFS[this.motifs[this.barIdx % 4]];
      for (const [st, deg, l] of motif) {
        if (st !== s16) continue;
        const f = mtof(this.note(deg, 72, 69, 88));
        const d = l * sd;
        tone(this.lead, { f, t: tt, a: 0.01, hold: d * 0.8, d: d + 0.06, vol: 0.04, type: 'square', detune: -6 });
        tone(this.lead, { f, t: tt, a: 0.01, hold: d * 0.8, d: d + 0.06, vol: 0.025, type: 'sawtooth', detune: 7 });
      }
    }
  }
}
