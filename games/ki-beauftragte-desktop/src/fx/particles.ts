import { fit } from './fit.ts';
/*
 * Partikel auf einem Canvas-Overlay (Pooling, kein GC-Druck, DPR begrenzt).
 * Läuft nur, solange Partikel leben oder Ambient (Flow) aktiv ist.
 */
import { gsap } from 'gsap';
import { motion } from './motion.ts';

type Kind = 'confetti' | 'spark' | 'diamond';

interface P {
  alive: boolean;
  kind: Kind;
  x: number; y: number;
  vx: number; vy: number;
  rot: number; vr: number;
  size: number;
  life: number; maxLife: number;
  color: string;
  gravity: number;
  drag: number;
}

const MAX = 360;

export interface BurstOptions {
  count?: number;
  colors?: string[];
  speed?: number;
  gravity?: number;
  kind?: Kind;
  /** Richtung in Radiant (Standard: alle Richtungen) */
  angle?: number;
  spread?: number;
}

export class Particles {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pool: P[] = [];
  private running = false;
  private last = 0;
  private dpr = 1;
  private w = 0;
  private h = 0;
  private ambientOn = false;
  private ambientAcc = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D nicht verfügbar');
    this.ctx = ctx;
    for (let i = 0; i < MAX; i++) {
      this.pool.push({ alive: false, kind: 'spark', x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, size: 4, life: 0, maxLife: 1, color: '#fff', gravity: 0, drag: 0 });
    }
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min((window.devicePixelRatio || 1) * fit.scale, 2.5);
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  /** Bildschirmkoordinaten → Canvas-Koordinaten */
  local(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  }

  burst(clientX: number, clientY: number, o: BurstOptions = {}): void {
    const { x, y } = this.local(clientX, clientY);
    let count = o.count ?? 40;
    if (motion.reduced) count = Math.ceil(count * 0.2);
    const colors = o.colors ?? ['#59a731', '#ffd375', '#ffb30f', '#ffffff'];
    const speed = o.speed ?? 520;
    for (let i = 0; i < count; i++) {
      const p = this.pool.find((q) => !q.alive);
      if (!p) break;
      const a = o.angle !== undefined ? o.angle + (Math.random() - 0.5) * (o.spread ?? Math.PI) : Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.65);
      p.alive = true;
      p.kind = o.kind ?? (Math.random() < 0.6 ? 'confetti' : 'spark');
      p.x = x; p.y = y;
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s - (o.kind === 'spark' ? 0 : 120);
      p.rot = Math.random() * Math.PI;
      p.vr = (Math.random() - 0.5) * 14;
      p.size = p.kind === 'spark' ? 2 + Math.random() * 3 : 5 + Math.random() * 6;
      p.maxLife = p.life = 0.7 + Math.random() * 0.7;
      p.color = colors[(Math.random() * colors.length) | 0];
      p.gravity = o.gravity ?? 900;
      p.drag = 2.2;
    }
    this.start();
  }

  /** Langsam aufsteigende Rauten im Flow-Modus */
  ambient(on: boolean): void {
    this.ambientOn = on && !motion.reduced;
    if (this.ambientOn) this.start();
  }

  clear(): void {
    this.pool.forEach((p) => (p.alive = false));
    this.ambientOn = false;
    this.ctx.clearRect(0, 0, this.w, this.h);
  }

  private spawnAmbient(): void {
    const p = this.pool.find((q) => !q.alive);
    if (!p) return;
    p.alive = true;
    p.kind = 'diamond';
    p.x = Math.random() * this.w;
    p.y = this.h + 10;
    p.vx = (Math.random() - 0.5) * 20;
    p.vy = -(40 + Math.random() * 60);
    p.rot = Math.PI / 4;
    p.vr = (Math.random() - 0.5) * 0.6;
    p.size = 6 + Math.random() * 12;
    p.maxLife = p.life = 4 + Math.random() * 3;
    p.color = Math.random() < 0.5 ? '#ffd375' : '#ffffff';
    p.gravity = 0;
    p.drag = 0;
  }

  private start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.loop);
  }

  private loop = (now: number): void => {
    // Zeitlupe am Rundenende wirkt auch auf Partikel
    const dt = Math.min(0.05, (now - this.last) / 1000) * gsap.globalTimeline.timeScale();
    this.last = now;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    if (this.ambientOn) {
      this.ambientAcc += dt;
      while (this.ambientAcc > 0.18) { this.ambientAcc -= 0.18; this.spawnAmbient(); }
    }
    let alive = 0;
    for (const p of this.pool) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; continue; }
      alive++;
      p.vx -= p.vx * p.drag * dt;
      p.vy -= p.vy * p.drag * dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      const k = p.life / p.maxLife;
      ctx.globalAlpha = p.kind === 'diamond' ? Math.min(1, k * 2) * 0.35 : Math.min(1, k * 1.6);
      ctx.fillStyle = p.color;
      if (p.kind === 'spark') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + k * 0.5), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        if (p.kind === 'diamond') ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        else ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    if (alive > 0 || this.ambientOn) requestAnimationFrame(this.loop);
    else { this.running = false; ctx.clearRect(0, 0, this.w, this.h); }
  };
}
