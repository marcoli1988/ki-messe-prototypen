/*
 * Musik aus Dateien (public/music): Titel-/Auswertungssong mit Gesang und Instrumental für die Runde.
 * Beide Dateien haben eine eingebackene Schleife: Abspielen ab 0 (Intro), danach loopStart → loopEnd.
 * Die Naht ist in der Datei überblendet, und hinter loopEnd steht noch einmal der Schleifenanfang –
 * so bleibt die Schleife auch dann sauber, wenn ein MP3-Dekoder den Puffer um einige Millisekunden versetzt.
 * Schleifenpunkte in Sekunden, auf den Schlag gelegt (Titel 32 Takte bei 111 BPM, Runde 40 Takte bei 112 BPM).
 */
export type TrackId = 'title' | 'game';

interface TrackDef {
  url: string;
  loopStart: number;
  loopEnd: number;
  /** Lautstärke relativ zum Musik-Bus (beide Dateien liegen bei rund −20 LUFS) */
  level: number;
}

export const TRACKS: Record<TrackId, TrackDef> = {
  title: { url: 'music/title.mp3', loopStart: 26.2439, loopEnd: 95.4362, level: 0.8 },
  // Während der Runde leiser, damit Rückmeldungs-Töne und Telefon klar hörbar bleiben
  game: { url: 'music/game.mp3', loopStart: 28.6732, loopEnd: 114.2705, level: 0.5 },
};

interface Playing {
  id: TrackId;
  src: AudioBufferSourceNode;
  gain: GainNode;
}

export interface PlayOptions {
  /** Startposition in Sekunden (Standard 0 = mit Intro) */
  offset?: number;
  /** Einblendzeit in Sekunden */
  fadeIn?: number;
  /** Verzögerung bis zum Start in Sekunden */
  delay?: number;
  /** Ausblendzeit eines noch laufenden anderen Titels */
  fadeOut?: number;
}

/** Dateien schon vor der ersten Nutzerinteraktion laden (dekodiert wird erst mit AudioContext) */
const raw: Partial<Record<TrackId, Promise<ArrayBuffer | null>>> = {};
export function prefetchTracks(): void {
  (Object.keys(TRACKS) as TrackId[]).forEach((id) => {
    if (raw[id]) return;
    raw[id] = fetch(new URL(TRACKS[id].url, document.baseURI).href)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null); // z. B. file:// – dann bleibt es bei der synthetischen Musik
  });
}

export class Tracks {
  private readonly c: AudioContext;
  private readonly out: AudioNode;
  private readonly bufs: Partial<Record<TrackId, AudioBuffer>> = {};
  private cur: Playing | null = null;

  constructor(ctx: AudioContext, out: AudioNode, onReady: (id: TrackId) => void) {
    this.c = ctx;
    this.out = out;
    prefetchTracks();
    (Object.keys(TRACKS) as TrackId[]).forEach((id) => {
      raw[id]?.then((ab) => {
        if (!ab) return;
        // Callback-Form: läuft auch in älteren Safari-Versionen; Kopie, weil der Puffer dabei verbraucht wird
        ctx.decodeAudioData(ab.slice(0), (buf) => { this.bufs[id] = buf; onReady(id); }, () => undefined);
      });
    });
  }

  has(id: TrackId): boolean {
    return !!this.bufs[id];
  }

  get current(): TrackId | null {
    return this.cur ? this.cur.id : null;
  }

  /** Startet einen Titel; ein anderer laufender Titel wird dabei ausgeblendet. */
  play(id: TrackId, o: PlayOptions = {}): boolean {
    const buf = this.bufs[id];
    if (!buf) return false;
    if (this.cur?.id === id) return true;
    this.stop(o.fadeOut ?? 0.6);
    const def = TRACKS[id];
    const t0 = this.c.currentTime + (o.delay ?? 0) + 0.02;
    const fadeIn = Math.max(0.02, o.fadeIn ?? 0.05);
    const src = this.c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = def.loopStart;
    src.loopEnd = Math.min(def.loopEnd, buf.duration - 0.05);
    const gain = this.c.createGain();
    gain.gain.setValueAtTime(0, this.c.currentTime);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(def.level, t0 + fadeIn);
    src.connect(gain).connect(this.out);
    src.start(t0, Math.max(0, Math.min(o.offset ?? 0, src.loopEnd - 0.1)));
    this.cur = { id, src, gain };
    return true;
  }

  /** Blendet den laufenden Titel aus und gibt ihn frei. */
  stop(fade = 0.6): void {
    const p = this.cur;
    if (!p) return;
    this.cur = null;
    const t = this.c.currentTime;
    const f = Math.max(0.03, fade);
    const g = p.gain.gain;
    const v = g.value;
    g.cancelScheduledValues(t);
    g.setValueAtTime(v, t);
    g.linearRampToValueAtTime(0, t + f);
    try { p.src.stop(t + f + 0.05); } catch { /* bereits gestoppt */ }
    p.src.onended = () => { p.src.disconnect(); p.gain.disconnect(); };
  }
}
