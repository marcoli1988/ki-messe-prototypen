// Erzeugt die Guide-Figur im Sprecher-Stil in fünf Posen (public/img/guide-<pose>.svg).
// Aufruf: node art/build-guide.mjs
// Halbfigur, 240×240, transparent; Farben wie die Sprecher-Figur aus den Lecturio-Kursen.
import { writeFileSync, mkdirSync } from 'node:fs';

const C = {
  coat: '#656478', coatD: '#4e4d5c', shirt: '#f6f7fb', tie: '#7b5e7b', skin: '#e5c7af', skinD: '#dbb79e',
  hair: '#773f32', hairL: '#8f5142', cheek: '#e0ad98', accent: '#ffb30f', frame: '#2d2d2d', temple: '#e88c26', eye: '#3f3d56', mouth: '#a8605a', white: '#fff',
};

const line = (pts, color, w, cap = 'round') =>
  `<path d="M${pts.map((p) => p.join(' ')).join('L')}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="${cap}" stroke-linejoin="round"/>`;

/** Arm als dicke Linie mit Manschette und Hand am Ende; finger = ausgestreckter Zeigefinger */
function arm(pts, { hand = true, finger = false } = {}) {
  const [ax, ay] = pts[pts.length - 2];
  const [bx, by] = pts[pts.length - 1];
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const dx = (bx - ax) / len, dy = (by - ay) / len;
  let s = line(pts, C.coatD, 27.5) + line(pts, C.coat, 25);
  if (hand) {
    s += line([[bx - dx * 4, by - dy * 4], [bx + dx * 5, by + dy * 5]], C.shirt, 23, 'butt');
    if (finger) s += line([[bx + dx * 14, by + dy * 14], [bx + dx * 38, by + dy * 38]], C.skin, 9);
    s += `<circle cx="${bx + dx * 15}" cy="${by + dy * 15}" r="12.5" fill="${C.skin}"/>`;
  }
  return s;
}

/** Arm, der sich um die Schulter leicht bewegt (cls: wl = links, wr = rechts) */
const wave = (cls, ox, oy, inner) => `<g class="${cls}" style="transform-origin:${ox}px ${oy}px">${inner}</g>`;

// Leise Dauerbewegung direkt im SVG: Blinzeln, Kopf atmet, Arme schwingen. Läuft auch als <img>.
const STYLE = `<style>
.eye{transform-box:fill-box;transform-origin:center;animation:bl 4.6s infinite}
.hd{animation:br 3.2s ease-in-out infinite}
.wl{animation:wl 1.1s ease-in-out infinite alternate}
.wr{animation:wr 1.1s ease-in-out infinite alternate}
@keyframes bl{0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
@keyframes br{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.6px)}}
@keyframes wl{from{transform:rotate(-4deg)}to{transform:rotate(5deg)}}
@keyframes wr{from{transform:rotate(4deg)}to{transform:rotate(-5deg)}}
@media (prefers-reduced-motion:reduce){.eye,.hd,.wl,.wr{animation:none}}
</style>`;

const torso = () =>
  `<path d="M62 240c0-42 6-72 34-84l24-6 24 6c28 12 34 42 34 84z" fill="${C.coat}"/>` +
  `<path d="M104 151l16 40 16-40-16-4z" fill="${C.shirt}"/>` +
  `<path d="M115 160h10l5 44-10 12-10-12z" fill="${C.tie}"/>` +
  `<path d="M104 151l16 40-26-18zM136 151l-16 40 26-18z" fill="${C.coatD}"/>` +
  // Hemdkragen, Einstecktuch als Akzent, Knopf
  `<path d="M104 151l9-5 7 12zM136 151l-9-5-7 12z" fill="${C.white}"/>` +
  `<path d="M143 188l13-4 2 7-13 3z" fill="${C.accent}"/>` +
  `<circle cx="120" cy="226" r="2.6" fill="${C.coatD}"/>`;

function head({ brows, eyes = 2.8, mouth, shades = false, tilt = 0 }) {
  const lens = (x) => shades
    ? `<rect x="${x}" y="83" width="23" height="17" rx="7" fill="${C.frame}"/>`
    : `<rect x="${x}" y="83" width="22" height="17" rx="7" fill="#fff" fill-opacity=".35" stroke="${C.frame}" stroke-width="3"/>`;
  return `<g class="hd"><g transform="rotate(${tilt} 120 130)">` +
    `<rect x="109" y="120" width="22" height="36" rx="9" fill="${C.skinD}"/>` +
    `<ellipse cx="87" cy="96" rx="6" ry="9" fill="${C.skinD}"/><ellipse cx="153" cy="96" rx="6" ry="9" fill="${C.skinD}"/>` +
    `<path d="M109 128h22v8q-11 7-22 0z" fill="#c9a58d"/>` +
    `<ellipse cx="120" cy="92" rx="33" ry="39" fill="${C.skin}"/>` +
    `<ellipse cx="99" cy="106" rx="7" ry="4.5" fill="${C.cheek}" opacity=".55"/><ellipse cx="141" cy="106" rx="7" ry="4.5" fill="${C.cheek}" opacity=".55"/>` +
    `<path d="M86 90c-5-36 13-54 37-54 25 0 40 15 35 50-6-9-10-19-12-28-15 9-36 11-49 11-6 5-9 12-11 21z" fill="${C.hair}"/>` +
    `<path d="M104 52q16-10 36-3" fill="none" stroke="${C.hairL}" stroke-width="4" stroke-linecap="round"/>` +
    `<path d="M120 97q-4 7 1 9" fill="none" stroke="${C.skinD}" stroke-width="2.6" stroke-linecap="round"/>` +
    (shades ? '' : `<g class="eye"><circle cx="107" cy="92" r="${eyes}" fill="${C.eye}"/><circle cx="133" cy="92" r="${eyes}" fill="${C.eye}"/></g>`) +
    line([[86, 89], [96, 90]], C.temple, 3.5, 'butt') + line([[144, 90], [154, 89]], C.temple, 3.5, 'butt') +
    lens(shades ? 95 : 96) + lens(shades ? 122 : 122) + line([[118, 90], [122, 90]], C.frame, 3, 'butt') +
    brows.map((d) => `<path d="${d}" fill="none" stroke="${C.hair}" stroke-width="3.5" stroke-linecap="round"/>`).join('') +
    mouth + `</g></g>`;
}

const smile = `<path d="M109 113q11 8 22 0" fill="none" stroke="${C.mouth}" stroke-width="3.2" stroke-linecap="round"/>`;
const grin = `<path d="M105 109q15 19 30 0z" fill="${C.white}" stroke="${C.mouth}" stroke-width="3" stroke-linejoin="round"/>`;
const gasp = `<ellipse cx="120" cy="115" rx="7" ry="9" fill="#7a4a44"/>`;
const talk = `<path d="M108 111q12 12 24 0z" fill="#7a4a44"/><path d="M111 112q9 4 18 0" fill="none" stroke="${C.white}" stroke-width="2.5" stroke-linecap="round"/>`;
const smirk = `<path d="M108 113q13 7 24-3" fill="none" stroke="${C.mouth}" stroke-width="3.2" stroke-linecap="round"/>`;

const POSES = {
  // steht ruhig, Arme locker
  neutral: () => arm([[76, 170], [68, 244]], { hand: false }) + arm([[164, 170], [172, 244]], { hand: false }) + torso() +
    head({ brows: ['M98 77q9-4 17 0', 'M125 77q8-4 17 0'], mouth: smile }),
  // beide Arme hoch
  happy: () => torso() + head({ brows: ['M98 74q9-6 17-1', 'M125 73q8-5 17 1'], mouth: grin, tilt: -3 }) +
    wave('wl', 78, 170, arm([[78, 170], [44, 150], [36, 98]])) + wave('wr', 162, 170, arm([[162, 170], [196, 150], [204, 98]])),
  // Hände an die Wangen
  shock: () => torso() + head({ brows: ['M97 70q9-6 18-2', 'M125 68q9-4 18 2'], eyes: 3.8, mouth: gasp }) +
    arm([[78, 172], [52, 200], [68, 140]]) + arm([[162, 172], [188, 200], [172, 140]]),
  // erklärt mit erhobenem Zeigefinger
  explain: () => arm([[76, 170], [64, 244]], { hand: false }) + torso() +
    head({ brows: ['M98 77q9-4 17 0', 'M125 72q8-5 17 0'], mouth: talk, tilt: 3 }) +
    wave('wr', 194, 186, arm([[162, 170], [194, 186], [200, 132]], { finger: true })),
  // Sonnenbrille, verschränkte Arme
  cool: () => torso() + head({ brows: ['M98 78q9-2 17 1', 'M125 79q8-3 17-1'], mouth: smirk, shades: true, tilt: -4 }) +
    arm([[162, 172], [178, 206], [96, 216]]) + arm([[78, 172], [62, 204], [150, 206]], { hand: false }),
};

const out = new URL('../public/img/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const [name, draw] of Object.entries(POSES)) {
  writeFileSync(new URL(`guide-${name}.svg`, out), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">${STYLE}${draw()}</svg>\n`);
}
console.log(`${Object.keys(POSES).length} Posen geschrieben.`);
