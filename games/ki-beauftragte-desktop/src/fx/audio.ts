/*
 * Effekte per WebAudio-Synthese; Musik aus Dateien (audio/tracks.ts): Titel/Auswertung mit Gesang, Runde instrumental.
 * Fehlen die Dateien (z. B. Start per Doppelklick von der Festplatte), spielt in der Runde die synthetische Musik.
 * Mix: Musik-Bus (Filter → Ducking) + SFX-Bus (+ Hall-Send) → Glue-Kompressor → Limiter → Mute → Ausgang.
 * AudioContext entsteht erst nach der ersten Nutzerinteraktion (unlock()), pausiert bei verstecktem Tab.
 * Bausteine: audio/core.ts (Stimmen), audio/sfx.ts (Effekte), audio/music.ts (adaptive Musik).
 */
import { makeImpulse, makeKit, makeNoise, pick, type Kit } from './audio/core.ts';
import { Music, type MusicState } from './audio/music.ts';
import * as fx from './audio/sfx.ts';
import { TRACKS, Tracks, prefetchTracks } from './audio/tracks.ts';

const MASTER = 0.9;
const MUSIC_LEVEL = 0.34; // Musik bewusst zurückhaltend
const SFX_LEVEL = 0.85;
/** Tonarten (Halbtöne relativ zu C): C, D, A, F, G – wechselt pro Runde */
const KEYS = [0, 2, -3, 5, -5];

export type SwipeDir = 'left' | 'right' | 'up' | 'down';
/** Wo das Spiel gerade ist: Titel, Countdown vor der Runde, Runde, Auswertung */
export type Scene = 'title' | 'countdown' | 'game' | 'end';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private outGain!: GainNode;
  private sfxBus!: GainNode;
  private musicFilter!: BiquadFilterNode;
  private musicDuck!: GainNode;
  private musicVol!: GainNode;
  private kit!: Kit;
  private music: Music | null = null;
  private tracks: Tracks | null = null;
  private scene: Scene = 'title';
  /** Runde läuft mit Datei-Musik (sonst synthetisch) */
  private fileGame = false;
  muted = false;

  // Zustand
  private musicOn = false;
  private musicGen = 0;
  private streak = 0;
  private flow = false;
  private tensionUntil = 0;
  private tensionForced = false;
  private consequenceOpen = false;
  private roundOver = false;
  private key = pick(KEYS);
  private tock = false;
  private autoSuspended = false;

  /** Muss aus einem Nutzer-Event heraus aufgerufen werden */
  unlock(): void {
    if (!this.ctx) this.init();
    const c = this.ctx;
    if (!c || document.hidden) return;
    if (c.state !== 'running') c.resume().catch(() => undefined);
  }

  get ready(): boolean {
    return !!this.ctx;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (!this.ctx) return;
    const g = this.outGain.gain;
    const t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.setTargetAtTime(m ? 0 : MASTER, t, 0.04); // Rampe statt Sprung → kein Klick
  }

  // ---------- Aufbau ----------
  private init(): void {
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const AC = w.AudioContext ?? w.webkitAudioContext;
    if (!AC) return;
    let c: AudioContext;
    try {
      c = new AC({ latencyHint: 'interactive' });
    } catch {
      try { c = new AC(); } catch { return; }
    }
    this.ctx = c;

    // Master: Glue-Kompressor → Limiter → Mute-Gain
    const glue = c.createDynamicsCompressor();
    glue.threshold.value = -16;
    glue.knee.value = 10;
    glue.ratio.value = 3;
    glue.attack.value = 0.004;
    glue.release.value = 0.18;
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.06;
    this.outGain = c.createGain();
    this.outGain.gain.value = this.muted ? 0 : MASTER;
    glue.connect(limiter).connect(this.outGain).connect(c.destination);

    // SFX + kleiner Raumhall
    this.sfxBus = c.createGain();
    this.sfxBus.gain.value = SFX_LEVEL;
    this.sfxBus.connect(glue);
    const verbSend = c.createGain();
    verbSend.gain.value = 1;
    const verb = c.createConvolver();
    verb.buffer = makeImpulse(c);
    const verbRet = c.createGain();
    verbRet.gain.value = 0.32;
    verbSend.connect(verb).connect(verbRet).connect(glue);

    // Musik: Filter (Helligkeit/Sweeps) → Ducking → Lautstärke
    this.musicFilter = c.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.Q.value = 0.7;
    this.musicFilter.frequency.value = this.filterTarget();
    this.musicDuck = c.createGain();
    this.musicVol = c.createGain();
    this.musicVol.gain.value = 0;
    // Synthetische Musik: Volume → Filter; Datei-Musik geht direkt in den Filter (eigene Pegel und Blenden)
    this.musicVol.connect(this.musicFilter);
    this.musicFilter.connect(this.musicDuck).connect(glue);

    const noiseBuf = makeNoise(c);
    this.kit = makeKit(c, noiseBuf, this.sfxBus, verbSend);
    this.music = new Music(c, noiseBuf, () => this.target(), () => this.muted || document.hidden);
    this.music.input.connect(this.musicVol);
    this.tracks = new Tracks(c, this.musicFilter, () => this.applyScene());
    this.applyScene();

    // iOS: stummer Puffer „entsperrt“ die Ausgabe
    const s = c.createBufferSource();
    s.buffer = c.createBuffer(1, 1, c.sampleRate);
    s.connect(c.destination);
    s.onended = () => s.disconnect();
    s.start(0);

    // Tab versteckt → pausieren, sichtbar → fortsetzen
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pageshow', this.onVisibility);
  }

  private onVisibility = (): void => {
    const c = this.ctx;
    if (!c) return;
    if (document.hidden) {
      if (c.state === 'running') { this.autoSuspended = true; c.suspend().catch(() => undefined); }
    } else if (this.autoSuspended || (c.state as string) === 'interrupted') {
      this.autoSuspended = false;
      c.resume().catch(() => undefined);
    }
  };

  /** Kit nur, wenn Ton hörbar sein kann (spart CPU bei Mute/verstecktem Tab) */
  private k(): Kit | null {
    if (!this.ctx || this.muted || document.hidden) return null;
    return this.kit;
  }

  private get now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  private target(): MusicState {
    return {
      combo: this.streak >= 3,
      flow: this.flow,
      tension: this.tensionForced || this.now < this.tensionUntil,
    };
  }

  private filterTarget(): number {
    // Datei-Musik klingt ungefiltert; der Filter dient dort nur dem kurzen „Abtauchen“ bei Fehlern
    if (this.tracks?.current) return 18000;
    const tg = this.target();
    return (tg.flow ? 7500 : tg.combo ? 3300 : 1800) + (tg.tension ? 700 : 0);
  }

  private updateFilter(): void {
    if (!this.ctx) return;
    const f = this.musicFilter.frequency;
    const t = this.now;
    f.cancelScheduledValues(t);
    f.setValueAtTime(f.value, t);
    f.setTargetAtTime(this.filterTarget(), t, 0.35);
  }

  /** Fehler: Musik kurz „abtauchen“ lassen */
  private sweepDown(): void {
    if (!this.ctx || !(this.musicOn || this.tracks?.current)) return;
    const f = this.musicFilter.frequency;
    const t = this.now;
    f.cancelScheduledValues(t);
    f.setValueAtTime(Math.max(300, f.value), t);
    f.exponentialRampToValueAtTime(260, t + 0.22);
    f.setTargetAtTime(this.filterTarget(), t + 0.5, 0.45);
  }

  /** Musik unter wichtigen SFX absenken */
  private duck(depth: number, hold: number, rel: number): void {
    if (!this.ctx || !(this.musicOn || this.tracks?.current)) return;
    const g = this.musicDuck.gain;
    const t = this.now;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(depth, t + 0.025);
    g.setValueAtTime(depth, t + 0.025 + hold);
    g.linearRampToValueAtTime(1, t + 0.025 + hold + rel);
  }

  // ---------- Effekte (bestehende API) ----------
  /** Swipe-Whoosh; pan −1 (links) … 1 (rechts) */
  whoosh(pan = 0): void {
    const k = this.k();
    if (k) fx.whoosh(k, this.now, pan);
  }

  /** Richtig-Pling, Tonhöhe steigt mit der Combo (in der Tonart der Musik) */
  pling(streak: number): void {
    const k = this.k();
    if (!k) return;
    fx.pling(k, this.now, this.key, streak);
    // Combo-Stufen automatisch (5 = Flow hat eigenen Sound)
    if (this.musicOn && (streak === 3 || (streak >= 10 && streak % 5 === 0))) fx.combo(k, this.now + 0.08, this.key, streak >= 10 ? 2 : 1);
  }

  /**
   * Stempel. 'fine' = Bußgeld (Stempel + „Wah“ + Musik-Sweep), 'plain' = nur Stempel.
   * Ohne Angabe: nach Konsequenz-Akte bzw. Rundenende automatisch 'plain'.
   */
  stamp(kind?: 'fine' | 'plain'): void {
    const auto = this.consequenceOpen || this.roundOver ? 'plain' : 'fine';
    const mode = kind ?? auto;
    this.consequenceOpen = false;
    const k = this.k();
    if (!k) return;
    const t = this.now;
    fx.stamp(k, t, this.roundOver && mode === 'plain');
    if (mode === 'fine') {
      fx.wah(k, t + 0.07, this.key);
      this.duck(0.45, 0.3, 0.6);
      this.sweepDown();
    }
  }

  /** Countdown 3-2-1 bzw. „Los!“ (final) */
  beep(final = false): void {
    const k = this.k();
    if (k) fx.countdown(k, this.now, this.key, final);
  }

  /** Herzschlag (letzte 10 s) – schaltet die Musik automatisch in den Spannungsmodus */
  heartbeat(): void {
    const was = this.target().tension;
    this.tensionUntil = this.now + 1.4;
    if (!was) this.updateFilter();
    const k = this.k();
    if (k) fx.heartbeat(k, this.now);
  }

  /** Konsequenz-Akte: tiefer Aufprall + Papier */
  consequence(): void {
    this.consequenceOpen = true;
    const k = this.k();
    if (!k) return;
    fx.consequence(k, this.now, this.key);
    this.duck(0.22, 0.9, 0.9);
    this.sweepDown();
  }

  flowStart(): void {
    const k = this.k();
    if (!k) return;
    fx.flowStart(k, this.now, this.key);
    this.duck(0.55, 0.2, 0.5);
  }

  /** Flow-Ende */
  flowBreak(): void {
    const k = this.k();
    if (!k) return;
    fx.flowBreak(k, this.now, this.key);
    this.sweepDown();
  }

  timeBonus(): void {
    const k = this.k();
    if (k) fx.timeBonus(k, this.now, this.key);
  }

  /** Eilkarten-Ticken (Tick/Tack abwechselnd) */
  tick(): void {
    this.tock = !this.tock;
    const k = this.k();
    if (k) fx.tick(k, this.now, this.tock);
  }

  joker(): void {
    const k = this.k();
    if (k) fx.joker(k, this.now, this.key);
  }

  /** Trickkarte aufdecken (Lupe/Shimmer) */
  reveal(): void {
    const k = this.k();
    if (k) fx.reveal(k, this.now, this.key);
  }

  /** UI-Klick */
  click(): void {
    const k = this.k();
    if (k) fx.click(k, this.now);
  }

  /** Rekord-Fanfare */
  fanfare(): void {
    const k = this.k();
    if (!k) return;
    fx.fanfare(k, this.now, this.key);
    this.duck(0.3, 2, 1);
  }

  /** Rundenende (Gong) – folgende stamp()-Aufrufe werden zum schweren Schluss-Stempel */
  gameOver(): void {
    this.roundOver = true;
    this.tensionUntil = 0;
    const k = this.k();
    if (k) fx.gameOver(k, this.now, this.key);
  }

  // ---------- Neue Effekte ----------
  /** Karte greifen (Drag-Start) */
  grab(): void {
    const k = this.k();
    if (k) fx.grab(k, this.now);
  }

  /** Richtungs-Whoosh beim Wegwischen */
  swipe(dir: SwipeDir): void {
    const k = this.k();
    if (!k) return;
    const pan = dir === 'left' ? -0.8 : dir === 'right' ? 0.8 : 0;
    const bright = dir === 'up' ? 1.4 : dir === 'down' ? 0.7 : 1;
    fx.whoosh(k, this.now, pan, bright);
  }

  /** Combo-Stufe explizit (level 1 = klein, 2 = groß). pling() spielt Stufen 3/10/15… bereits automatisch */
  combo(level = 1): void {
    const k = this.k();
    if (k) fx.combo(k, this.now, this.key, level);
  }

  /** Bußgeld-Stempel explizit (= stamp('fine')) */
  fine(): void {
    this.stamp('fine');
  }

  /** Goldkarte: Münzen */
  gold(): void {
    const k = this.k();
    if (k) fx.gold(k, this.now, this.key);
  }

  /** Punkte-Hochzählen auf dem Endscreen: Tick-Serie über `duration` Sekunden (Verlauf wie power2.out) */
  countUp(duration: number): void {
    const k = this.k();
    if (k && duration > 0) fx.countUp(k, this.now + 0.02, this.key, duration);
  }

  /** Kurzer Endscreen-Jingle (ohne Rekord; bei Rekord fanfare()) */
  endJingle(): void {
    const k = this.k();
    if (k) fx.endJingle(k, this.now, this.key);
  }

  /** Spannungsmodus explizit setzen (sonst automatisch über heartbeat()) */
  setTension(on: boolean): void {
    this.tensionForced = on;
    if (!on) this.tensionUntil = 0;
    this.updateFilter();
  }

  // ---------- Musik ----------
  /**
   * Szenenwechsel: Titel und Auswertung spielen den Song mit Gesang, der Countdown blendet ihn aus.
   * Die Runde selbst startet startMusic() (nach dem Countdown) und beendet stopMusic().
   */
  setScene(s: Scene): void {
    this.scene = s;
    this.applyScene();
  }

  private applyScene(): void {
    const tr = this.tracks;
    if (!this.ctx || !tr) return;
    const s = this.scene;
    if (s === 'countdown') {
      if (tr.current === 'title') tr.stop(0.7);
    } else if (s === 'title' || s === 'end') {
      if (this.musicOn || tr.current === 'title') return; // läuft schon bzw. Runde blendet noch aus
      // Titel: von vorn mit Intro. Auswertung: direkt am Schleifenanfang (voller Einsatz), weich eingeblendet.
      const ok = s === 'title'
        ? tr.play('title', { fadeIn: 0.8, fadeOut: 0.8 })
        : tr.play('title', { offset: TRACKS.title.loopStart, fadeIn: 2.2, delay: 0.4, fadeOut: 0.8 });
      if (ok) this.updateFilter();
    }
  }

  startMusic(): void {
    if (!this.ctx || !this.music || this.musicOn) return;
    this.musicOn = true;
    this.musicGen++;
    this.roundOver = false;
    this.consequenceOpen = false;
    this.scene = 'game';
    const t = this.now;
    this.musicDuck.gain.cancelScheduledValues(t);
    this.musicDuck.gain.setValueAtTime(1, t);
    if (this.tracks?.play('game', { fadeIn: 0.06, fadeOut: 0.2 })) {
      this.fileGame = true;
      this.updateFilter();
      return;
    }
    this.fileGame = false;
    this.music.key = this.key;
    this.musicVol.gain.cancelScheduledValues(t);
    this.musicVol.gain.setValueAtTime(this.musicVol.gain.value, t);
    this.musicVol.gain.setTargetAtTime(MUSIC_LEVEL, t, 0.08);
    this.updateFilter();
    this.music.start(t + 0.05);
  }

  stopMusic(fade = 0.4): void {
    if (!this.ctx || !this.musicOn) return;
    this.musicOn = false;
    this.tensionUntil = 0;
    this.tensionForced = false;
    if (this.fileGame) {
      this.fileGame = false;
      if (this.tracks?.current === 'game') this.tracks.stop(fade);
      // Wurde die Szene schon gewechselt (z. B. zurück zum Start), jetzt den Titelsong holen
      this.applyScene();
      return;
    }
    const t = this.now;
    const g = this.musicVol.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.setTargetAtTime(0, t, Math.max(0.02, fade / 3));
    // Scheduler erst nach dem Ausblenden stoppen (außer die Musik wurde inzwischen neu gestartet)
    const gen = ++this.musicGen;
    window.setTimeout(() => { if (gen === this.musicGen) this.music?.stop(); }, fade * 1000 + 60);
  }

  /** streak: aktuelle Serie, flow: Flow aktiv (Combo-Schicht ab 3, Flow-Schicht im Flow) */
  setIntensity(streak: number, flow: boolean): void {
    const changed = (streak >= 3) !== (this.streak >= 3) || flow !== this.flow;
    this.streak = streak;
    this.flow = flow;
    // Rundenstart (Musik aus): Zustand zurücksetzen, neue Tonart für Abwechslung am Messestand
    if (streak === 0 && !flow && !this.musicOn) {
      this.roundOver = false;
      this.consequenceOpen = false;
      let next = pick(KEYS);
      while (next === this.key) next = pick(KEYS);
      this.key = next;
    }
    if (changed) this.updateFilter();
  }
}

export const audio = new AudioEngine();
prefetchTracks();
