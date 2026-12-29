/* Anpassung an Bildschirmgröße und Seitenverhältnis.
 * Das Spiel ist für zwei Grundflächen gestaltet: Hochformat (mind. 400 × 640) und Querformat (mind. 760 × 420).
 * Je nach Seitenverhältnis wird eine davon gewählt und so skaliert, dass sie den Bildschirm ganz ausfüllt –
 * vom kleinen Handy bis zum Messe-Display bleibt die Bildaufteilung gleich, nichts muss scrollen.
 * CSS bekommt: Klassen `land`/`port`, `h-700`/`h-800` (niedrige Fläche), Variablen --fit, --ew, --eh, --vw, --vh. */
export const fit = { scale: 1, land: false, w: 400, h: 640 };

const PORT = { w: 400, h: 640 };
const LAND = { w: 760, h: 420 };
/** Ab diesem Seitenverhältnis (Breite / Höhe) gilt die Quer-Anordnung */
const LAND_FROM = 1.15;

// Alle Messungen im Spiel rechnen in Spiel-Einheiten (vor der Skalierung), damit Effekte und Ziehen exakt sitzen.
const rawRect = Element.prototype.getBoundingClientRect;
Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
  const r = rawRect.call(this);
  const s = fit.scale;
  return s === 1 ? r : new DOMRect(r.x / s, r.y / s, r.width / s, r.height / s);
};

/** Bildschirm-Pixel (z. B. Zeigerposition) → Spiel-Einheiten */
export function unit(v: number): number { return v / fit.scale; }

export function applyFit(): void {
  const W = Math.max(1, window.innerWidth);
  const H = Math.max(1, window.innerHeight);
  const land = W / H > LAND_FROM;
  const base = land ? LAND : PORT;
  const s = Math.min(W / base.w, H / base.h);
  fit.scale = s; fit.land = land; fit.w = W / s; fit.h = H / s;
  const root = document.documentElement;
  root.classList.toggle('land', land);
  root.classList.toggle('port', !land);
  root.classList.toggle('h-700', !land && fit.h <= 700);
  root.classList.toggle('h-800', !land && fit.h <= 800);
  root.classList.toggle('short', land && fit.h <= 470);
  const st = root.style;
  st.setProperty('--fit', String(s));
  st.setProperty('--ew', `${fit.w}px`);
  st.setProperty('--eh', `${fit.h}px`);
  st.setProperty('--vw', `${fit.w / 100}px`);
  st.setProperty('--vh', `${fit.h / 100}px`);
}

applyFit();
window.addEventListener('resize', applyFit);
window.addEventListener('orientationchange', applyFit);
