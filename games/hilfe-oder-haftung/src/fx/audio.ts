/*
 * Sound komplett per WebAudio-Synthese (keine Audiodateien).
 * AudioContext entsteht erst nach der ersten Nutzerinteraktion (unlock()).
 * Adaptive Musik: Bass + Kick immer, Hi-Hat ab Combo, Arpeggio + hellerer Filter + mehr Tempo im Flow.
 */

const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];
const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private musicBus!: GainNode;
  private musicFilter!: BiquadFilterNode;
  private noise!: AudioBuffer;
  muted = false;

  // Musik-Zustand
  private musicOn = false;
  private timer: number | null = null;
  private nextTime = 0;
  private step = 0;
  private intensity = 0; // 0 = Basis, 1 = Hi-Hat, 2 = Flow
  private tempo = 108;

  /** Muss aus einem Nutzer-Event heraus aufgerufen werden */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.ctx.destination);
      this.sfx = this.ctx.createGain();
      this.sfx.gain.value = 0.8;
      this.sfx.connect(this.master);
      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 900;
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0;
      this.musicFilter.connect(this.musicBus);
      this.musicBus.connect(this.master);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  get ready(): boolean {
    return !!this.ctx;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.03);
  }

  // ---------- Bausteine ----------
  private tone(freq: number, t: number, d: number, type: OscillatorType, vol: number, out?: AudioNode, slideTo?: number): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(out ?? this.sfx);
    o.start(t);
    o.stop(t + d + 0.02);
  }

  private noiseHit(t: number, d: number, vol: number, filter: BiquadFilterType, f0: number, f1?: number, q = 1, out?: AudioNode): void {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + d);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(f).connect(g).connect(out ?? this.sfx);
    s.start(t, Math.random() * 0.5);
    s.stop(t + d + 0.02);
  }

  private get now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  // ---------- Effekte ----------
  whoosh(): void {
    if (!this.ctx) return;
    this.noiseHit(this.now, 0.28, 0.35, 'bandpass', 500, 2600, 1.2);
  }

  /** Richtig-Pling, Tonhöhe steigt mit der Combo */
  pling(streak: number): void {
    if (!this.ctx) return;
    const t = this.now;
    const m = 76 + PENTA[Math.min(PENTA.length - 1, Math.max(0, streak - 1))];
    this.tone(mtof(m), t, 0.35, 'sine', 0.35);
    this.tone(mtof(m + 12), t + 0.005, 0.18, 'triangle', 0.08);
  }

  /** Stempel / Fehler: dumpfer Schlag + Klack */
  stamp(): void {
    if (!this.ctx) return;
    const t = this.now;
    this.tone(110, t, 0.35, 'sine', 0.7, undefined, 38);
    this.noiseHit(t, 0.12, 0.5, 'lowpass', 1800, 300);
    this.tone(155, t + 0.01, 0.25, 'square', 0.06, undefined, 70);
  }

  beep(final = false): void {
    if (!this.ctx) return;
    this.tone(final ? 988 : 660, this.now, final ? 0.45 : 0.16, 'square', 0.12);
  }

  heartbeat(): void {
    if (!this.ctx) return;
    const t = this.now;
    this.tone(70, t, 0.16, 'sine', 0.6, undefined, 45);
    this.tone(62, t + 0.2, 0.2, 'sine', 0.45, undefined, 40);
  }

  /** Konsequenz: tiefer Schlag + Grollen + Dissonanz */
  consequence(): void {
    if (!this.ctx) return;
    const t = this.now;
    this.tone(55, t, 1.1, 'sine', 0.8, undefined, 30);
    this.noiseHit(t, 0.9, 0.25, 'lowpass', 400, 80);
    this.tone(mtof(45), t + 0.05, 0.9, 'sawtooth', 0.05);
    this.tone(mtof(46), t + 0.05, 0.9, 'sawtooth', 0.05);
  }

  flowStart(): void {
    if (!this.ctx) return;
    const t = this.now;
    [0, 4, 7, 12, 16].forEach((s, i) => this.tone(mtof(69 + s), t + i * 0.06, 0.25, 'triangle', 0.18));
  }

  /** Flow-Abbruch: „Tape-Stop“ */
  flowBreak(): void {
    if (!this.ctx) return;
    const t = this.now;
    this.tone(440, t, 0.6, 'sawtooth', 0.12, undefined, 60);
    this.tone(660, t, 0.5, 'triangle', 0.08, undefined, 90);
  }

  timeBonus(): void {
    if (!this.ctx) return;
    this.tone(1320, this.now, 0.08, 'sine', 0.12);
  }

  tick(): void {
    if (!this.ctx) return;
    this.noiseHit(this.now, 0.04, 0.25, 'highpass', 4000);
  }

  joker(): void {
    if (!this.ctx) return;
    const t = this.now;
    this.tone(mtof(72), t, 0.2, 'triangle', 0.2);
    this.tone(mtof(79), t + 0.1, 0.3, 'triangle', 0.2);
  }

  reveal(): void {
    if (!this.ctx) return;
    this.tone(mtof(84), this.now, 0.4, 'sine', 0.15, undefined, mtof(96));
  }

  click(): void {
    if (!this.ctx) return;
    this.tone(1000, this.now, 0.03, 'square', 0.05);
  }

  fanfare(): void {
    if (!this.ctx) return;
    const t = this.now;
    [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => this.tone(mtof(72 + s), t + i * 0.09, i === 6 ? 0.7 : 0.18, 'triangle', 0.22));
  }

  gameOver(): void {
    if (!this.ctx) return;
    const t = this.now;
    [7, 4, 0, -5].forEach((s, i) => this.tone(mtof(64 + s), t + i * 0.16, 0.3, 'triangle', 0.18));
  }

  // ---------- Musik ----------
  startMusic(): void {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.08;
    this.musicBus.gain.cancelScheduledValues(this.ctx.currentTime);
    this.musicBus.gain.setTargetAtTime(0.55, this.ctx.currentTime, 0.2);
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  stopMusic(fade = 0.4): void {
    if (!this.ctx || !this.musicOn) return;
    this.musicOn = false;
    this.musicBus.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 3);
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  /** combo: aktuelle Serie, flow: Flow aktiv */
  setIntensity(streak: number, flow: boolean): void {
    this.intensity = flow ? 2 : streak >= 2 ? 1 : 0;
    this.tempo = flow ? 126 : 108;
    if (this.ctx) this.musicFilter.frequency.setTargetAtTime(flow ? 3800 : streak >= 2 ? 1500 : 900, this.ctx.currentTime, 0.3);
  }

  private schedule(): void {
    const c = this.ctx;
    if (!c) return;
    while (this.nextTime < c.currentTime + 0.12) {
      this.playStep(this.step, this.nextTime);
      this.nextTime += 60 / this.tempo / 4;
      this.step = (this.step + 1) % 64;
    }
  }

  private playStep(step: number, t: number): void {
    const out = this.musicFilter;
    const s16 = step % 16;
    const bar = Math.floor(step / 16);
    const roots = [0, -4, 3, -2]; // Am – F – C – G
    const root = 45 + roots[bar];
    // Kick (weich)
    if (s16 % 4 === 0) this.tone(130, t, 0.18, 'sine', 0.55, out, 45);
    // Bass
    const bassPat = [0, null, 0, null, 12, null, 0, 7, null, 0, null, 12, null, 7, 0, null];
    const b = bassPat[s16];
    if (b !== null) this.tone(mtof(root + b - 12), t, 0.16, 'sawtooth', 0.16, out);
    // Hi-Hat ab Combo
    if (this.intensity >= 1 && s16 % 4 === 2) this.noiseHit(t, 0.05, 0.18, 'highpass', 7000, undefined, 1, out);
    if (this.intensity >= 2 && s16 % 2 === 1) this.noiseHit(t, 0.03, 0.1, 'highpass', 9000, undefined, 1, out);
    // Arpeggio im Flow
    if (this.intensity >= 2) {
      const arp = [0, 7, 12, 16, 19, 16, 12, 7];
      const third = roots[bar] === 0 ? 3 : 4; // Moll auf Am, sonst Dur
      const n = arp[s16 % 8] === 16 ? 12 + third : arp[s16 % 8];
      this.tone(mtof(root + 24 + n), t, 0.12, 'triangle', 0.07, out);
    }
  }
}

export const audio = new AudioEngine();
