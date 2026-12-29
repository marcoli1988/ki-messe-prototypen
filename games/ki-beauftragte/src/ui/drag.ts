import { unit } from '../fx/fit.ts';
/*
 * Karten-Ziehen mit eigener Feder-Physik:
 *  – Karte folgt dem Finger mit Nachlauf (gedämpfte Feder),
 *  – Rotation abhängig von x-Versatz und Greifpunkt (oben/unten), leichte 3D-Neigung,
 *  – Loslassen unter Schwelle → federt mit Overshoot zurück,
 *  – über Schwelle oder per Flick (Geschwindigkeit) → Entscheidung.
 * Transforms werden über GSAP-QuickSetter gesetzt, damit GSAP-Tweens nahtlos übernehmen können.
 */
import { gsap } from 'gsap';
import type { Dir } from '../data/types.ts';
import { vibrate } from '../fx/haptics.ts';

export interface DragOptions {
  fourWay: boolean;
  /** Gedrückthalten löst onHold aus (Trickkarte) */
  hold: boolean;
  /** Wischen nach unten zählt nicht als Entscheidung */
  noDown?: boolean;
}

export interface DragHandlers {
  canDrag(): boolean;
  onProgress(x: number, y: number, progress: number, dir: Dir | null): void;
  onCommit(dir: Dir, vx: number, vy: number): void;
  onHold?(): void;
  onHoldState?(holding: boolean): void;
  onGrab?(): void;
}

const HOLD_MS = 600;
const FLICK_SPEED = 0.55; // px/ms

type Setter = (v: number) => void;

export class DragController {
  private readonly el: HTMLElement;
  private readonly opts: DragOptions;
  private readonly h: DragHandlers;
  private readonly set: { x: Setter; y: Setter; r: Setter; ry: Setter; rx: Setter };
  private x = 0; private y = 0; private vx = 0; private vy = 0;
  private tx = 0; private ty = 0;
  private dragging = false;
  private active = false;
  private pointerId: number | null = null;
  private sx = 0; private sy = 0;
  private lastPx = 0; private lastPy = 0; private lastT = 0;
  private pvx = 0; private pvy = 0;
  private grabSign = 1;
  private holdTimer: number | null = null;
  private holdFired = false;
  private hapticArmed = true;
  private enabled = true;
  private destroyed = false;

  constructor(el: HTMLElement, opts: DragOptions, handlers: DragHandlers) {
    this.el = el;
    this.opts = opts;
    this.h = handlers;
    this.set = {
      x: gsap.quickSetter(el, 'x', 'px') as Setter,
      y: gsap.quickSetter(el, 'y', 'px') as Setter,
      r: gsap.quickSetter(el, 'rotation', 'deg') as Setter,
      ry: gsap.quickSetter(el, 'rotationY', 'deg') as Setter,
      rx: gsap.quickSetter(el, 'rotationX', 'deg') as Setter,
    };
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onUp);
    el.addEventListener('lostpointercapture', this.onUp);
    el.addEventListener('contextmenu', this.prevent);
  }

  /** Entscheidungsschwelle in px */
  threshold(): number {
    const w = this.el.parentElement?.getBoundingClientRect().width ?? 320;
    return Math.min(130, Math.max(80, w * 0.3));
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.cancelHold();
  }

  /** Physik anhalten (GSAP übernimmt) und aktuellen Zustand liefern */
  freeze(): { x: number; y: number; vx: number; vy: number } {
    this.stopLoop();
    this.dragging = false;
    this.cancelHold();
    this.enabled = false;
    return { x: this.x, y: this.y, vx: this.vx, vy: this.vy };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopLoop();
    this.cancelHold();
    const el = this.el;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointercancel', this.onUp);
    el.removeEventListener('lostpointercapture', this.onUp);
    el.removeEventListener('contextmenu', this.prevent);
  }

  private prevent = (e: Event): void => e.preventDefault();

  private onDown = (e: PointerEvent): void => {
    if (!this.enabled || this.dragging || !this.h.canDrag()) return;
    if (e.button !== undefined && e.button > 0) return;
    e.preventDefault();
    this.dragging = true;
    this.holdFired = false;
    this.pointerId = e.pointerId;
    try { this.el.setPointerCapture(e.pointerId); } catch { /* ignorieren */ }
    this.sx = unit(e.clientX) - this.x;
    this.sy = unit(e.clientY) - this.y;
    this.lastPx = unit(e.clientX); this.lastPy = unit(e.clientY); this.lastT = performance.now();
    this.pvx = this.pvy = 0;
    this.tx = this.x; this.ty = this.y;
    // Greifpunkt: oben gegriffen → Rotation in Zugrichtung, unten → entgegengesetzt
    const r = this.el.getBoundingClientRect();
    const rel = (unit(e.clientY) - r.top) / Math.max(1, r.height);
    const g = (0.5 - rel) * 2;
    this.grabSign = Math.abs(g) < 0.35 ? (g < 0 ? -0.35 : 0.35) : Math.max(-1, Math.min(1, g));
    this.h.onGrab?.();
    if (this.opts.hold) {
      this.h.onHoldState?.(true);
      this.holdTimer = window.setTimeout(() => {
        this.holdTimer = null;
        if (!this.dragging) return;
        this.holdFired = true;
        this.h.onHoldState?.(false);
        this.h.onHold?.();
      }, HOLD_MS);
    }
    this.startLoop();
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.dragging || e.pointerId !== this.pointerId) return;
    const now = performance.now();
    const dt = Math.max(1, now - this.lastT);
    this.pvx = this.pvx * 0.6 + ((unit(e.clientX) - this.lastPx) / dt) * 0.4;
    this.pvy = this.pvy * 0.6 + ((unit(e.clientY) - this.lastPy) / dt) * 0.4;
    this.lastPx = unit(e.clientX); this.lastPy = unit(e.clientY); this.lastT = now;
    const dx = unit(e.clientX) - this.sx;
    const dy = unit(e.clientY) - this.sy;
    if (this.holdTimer !== null && Math.hypot(dx, dy) > 10) this.cancelHold();
    if (this.holdFired) return; // nach dem Aufdecken erst loslassen
    this.tx = dx;
    this.ty = this.opts.fourWay ? dy : dy * 0.25;
  };

  private onUp = (e: PointerEvent): void => {
    if (!this.dragging || (e.pointerId !== this.pointerId && e.type !== 'lostpointercapture')) return;
    this.dragging = false;
    this.cancelHold();
    try { if (this.pointerId !== null) this.el.releasePointerCapture(this.pointerId); } catch { /* ignorieren */ }
    this.pointerId = null;
    if (!this.enabled) return;
    // Seit dem letzten Move zu lange her → kein Flick
    if (performance.now() - this.lastT > 90) { this.pvx = 0; this.pvy = 0; }
    const { dist, dir } = this.measure(this.tx, this.ty);
    const th = this.threshold();
    let speed = 0;
    if (dir === 'left') speed = -this.pvx; else if (dir === 'right') speed = this.pvx;
    else if (dir === 'up') speed = -this.pvy; else if (dir === 'down') speed = this.pvy;
    const flick = dir !== null && dist > 30 && speed > FLICK_SPEED;
    if (dir && (dist > th || flick)) {
      this.enabled = false;
      this.stopLoop();
      this.h.onCommit(dir, this.pvx * 1000, this.pvy * 1000);
      return;
    }
    // Zurückfedern
    this.tx = 0; this.ty = 0;
    this.startLoop();
  };

  private measure(x: number, y: number): { dist: number; dir: Dir | null } {
    if (this.opts.fourWay) {
      const dist = Math.hypot(x, y);
      if (dist < 4) return { dist, dir: null };
      const dir: Dir = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
      if (dir === 'down' && this.opts.noDown) return { dist: 0, dir: null };
      return { dist, dir };
    }
    const dist = Math.abs(x);
    return { dist, dir: dist < 4 ? null : x > 0 ? 'right' : 'left' };
  }

  private cancelHold(): void {
    if (this.holdTimer !== null) {
      window.clearTimeout(this.holdTimer);
      this.holdTimer = null;
      this.h.onHoldState?.(false);
    }
  }

  private startLoop(): void {
    if (this.active || this.destroyed) return;
    this.active = true;
    gsap.ticker.add(this.tick);
  }

  private stopLoop(): void {
    if (!this.active) return;
    this.active = false;
    gsap.ticker.remove(this.tick);
  }

  private tick = (_t: number, deltaMs: number): void => {
    const dt = Math.min(0.05, deltaMs / 1000);
    // Beim Ziehen straffe Feder mit leichtem Nachlauf, beim Zurückfedern weicher mit Overshoot
    const k = this.dragging ? 900 : 380;
    const c = this.dragging ? 2 * 0.8 * Math.sqrt(k) : 2 * 0.42 * Math.sqrt(k);
    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.vx += (k * (this.tx - this.x) - c * this.vx) * h;
      this.vy += (k * (this.ty - this.y) - c * this.vy) * h;
      this.x += this.vx * h;
      this.y += this.vy * h;
    }
    const w = this.el.getBoundingClientRect().width || 300;
    this.set.x(this.x);
    this.set.y(this.y);
    this.set.r((this.x / w) * 18 * this.grabSign);
    this.set.ry(Math.max(-14, Math.min(14, this.x * 0.05)));
    this.set.rx(Math.max(-10, Math.min(10, -this.y * 0.05)));

    const { dist, dir } = this.measure(this.x, this.y);
    const progress = dist / this.threshold();
    this.h.onProgress(this.x, this.y, progress, dir);
    if (this.dragging && progress > 0.85 && this.hapticArmed) { this.hapticArmed = false; vibrate(10); }
    if (progress < 0.6) this.hapticArmed = true;

    if (!this.dragging && Math.abs(this.x) < 0.3 && Math.abs(this.y) < 0.3 && Math.abs(this.vx) < 5 && Math.abs(this.vy) < 5) {
      this.x = this.y = this.vx = this.vy = 0;
      this.set.x(0); this.set.y(0); this.set.r(0); this.set.ry(0); this.set.rx(0);
      this.h.onProgress(0, 0, 0, null);
      this.stopLoop();
    }
  };
}
