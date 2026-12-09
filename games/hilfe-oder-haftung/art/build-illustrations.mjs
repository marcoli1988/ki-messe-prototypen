// Erzeugt die 13 Themen-Illustrationen im Flat-Stil (public/img/<motiv>.svg).
// Aufruf: node art/build-illustrations.mjs
// Regeln: Flächen ohne Kontur, graue Szene, ein Amber-Akzent, keine Schrift (KI-Buchstaben sind Pfade).
// Format 320×200; die Karte beschneidet seitlich (object-fit: cover) – Wichtiges liegt zwischen x = 60 und 260.
import { writeFileSync, mkdirSync } from 'node:fs';

const C = {
  bg: '#ececef', light: '#f6f6f8', s9: '#3f3d56', s7: '#4e4d5c', s6: '#656478', s4: '#9a99a9', s3: '#b5b4c1', s2: '#d1d0d8',
  desk: '#c9c8d2', sky: '#e2e1e8', amber: '#ffb30f', amberL: '#ffd375', amberD: '#db9600', green: '#59a731', leaf: '#5e8058',
  sage: '#7c9b73', rose: '#d98282', roseD: '#c45f5f', blue: '#6182b6', blueL: '#e4ebf5', white: '#fff',
  skin: '#e5c7af', skin2: '#dbb79e', skinB: '#a9694f', skinB2: '#925240', hair: '#773f32', hairD: '#2d2d2d', tie: '#7b5e7b',
};

const rect = (x, y, w, h, fill, rx = 0, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}"${rx ? ` rx="${rx}"` : ''} fill="${fill}"${extra}/>`;
const circle = (cx, cy, r, fill, extra = '') => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${extra}/>`;
const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}"${extra}/>`;
const stroke = (d, color, w, extra = '') => {
  const butt = extra.includes('butt');
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="${butt ? 'butt' : 'round'}" stroke-linejoin="round"${extra.replace(' stroke-linecap="butt"', '')}/>`;
};
const g = (transform, ...kids) => `<g transform="${transform}">${kids.join('')}</g>`;

const wall = () => rect(0, 0, 320, 200, C.bg);
const desk = () => rect(0, 158, 320, 8, C.light) + rect(0, 166, 320, 34, C.desk);
const windowAt = (x) =>
  rect(x + 6, 0, 102, 160, C.light) +
  path(`M${x + 20} 160V96l22-12v76zM${x + 50} 160V60l28 14v86zM${x + 86} 160v-50l22-11v61z`, C.sky) +
  rect(x, 0, 8, 160, C.s3) + rect(x + 62, 0, 6, 160, C.s3);
const plant = (x) => g(`translate(${x} 0)`,
  path('M26 158c-3-26-12-40-22-48 14 2 22 12 26 26 0-22 4-38 14-50 4 16 2 34-6 52 6-12 16-20 28-22-6 14-18 28-30 42z', C.leaf),
  path('M16 140h36l-4 18H20z', C.rose));

/** Monitor mit Standfuß auf dem Tisch; inner = Inhalt in Bildschirmkoordinaten */
const monitor = (x, y, w, h, inner = '', bar = true) => {
  const cx = x + w / 2;
  return rect(cx - 7, y + h - 4, 14, 160 - (y + h), C.s4) + rect(cx - 29, 153, 58, 6, C.s6, 3) +
    rect(x, y, w, h, C.s6, 8) + rect(x + 6, y + 6, w - 12, h - 12, C.white, 3) +
    (bar ? path(`M${x + 6} ${y + 9}a3 3 0 0 1 3-3h${w - 18}a3 3 0 0 1 3 3v9H${x + 6}z`, C.amber) : '') + inner;
};

/** KI-Chip (44×44) mit Leiterbahnen; Buchstaben als Pfade, damit keine Schrift nötig ist */
const kiChip = (x, y, k = 1, lines = 'M44 22h18M14 0v-14M32 0v-10h14', dots = [[64, 22], [14, -16], [48, -10]]) => g(`translate(${x} ${y}) scale(${k})`,
  stroke(lines, C.s6, 3, ' stroke-linecap="butt"'),
  dots.map(([cx, cy]) => circle(cx, cy, 4, C.s6)).join(''),
  rect(0, 0, 44, 44, C.s6, 9),
  `<path d="M12.500 13v18M25.500 13l-9.500 9 10 9M33 13v18" fill="none" stroke="#fff" stroke-width="4.500" stroke-linejoin="round"/>`);

/** Gesichtslose Halbfigur, Unterkante bei y */
const person = (x, y, o = {}) => {
  const { coat = C.s6, skin = C.skin, neck = C.skin2, hair = C.hair, long = false, tie = null, shirt = C.light } = o;
  return (long ? path(`M${x - 23} ${y - 28}v-34c0-17 10-26 23-26s23 9 23 26v34z`, hair) : '') +
    path(`M${x - 40} ${y}c0-23 15-33 40-33s40 10 40 33z`, coat) +
    path(`M${x - 10} ${y - 32}L${x} ${y - 15}l10-17z`, shirt) +
    (tie ? path(`M${x - 3} ${y - 27}h6l3 27h-12z`, tie) : '') +
    rect(x - 7, y - 46, 14, 18, neck, 4) +
    `<ellipse cx="${x}" cy="${y - 59}" rx="17" ry="20" fill="${skin}"/>` +
    (long
      ? path(`M${x - 18} ${y - 62}c0-15 8-22 18-22s18 7 18 22c-9-2-15-6-19-13-3 7-9 11-17 13z`, hair)
      : path(`M${x - 18} ${y - 60}c-2-18 7-26 20-26 12 0 19 8 17 24-4-4-6-9-7-14-7 4-17 5-24 5-3 2-5 6-6 11z`, hair));
};

const sheet = (x, y, w, h, rows = 5, accentRow = -1) => {
  let s = rect(x + 4, y + 5, w, h, C.s2, 5) + rect(x, y, w, h, C.white, 5) + rect(x + 12, y + 14, w * 0.45, 7, C.s3, 3.500);
  for (let i = 0; i < rows; i++) {
    const ly = y + 34 + i * 15;
    const lw = (w - 24) * (i % 3 === 2 ? 0.7 : 1);
    if (i === accentRow) s += rect(x + 8, ly - 4, w - 16, 13, C.amberL, 4);
    s += rect(x + 12, ly, lw, 5, i === accentRow ? C.s6 : C.s2, 2.500);
  }
  return s;
};
const check = (cx, cy, r, fill = C.green) => circle(cx, cy, r, fill) + stroke(`M${cx - r * 0.45} ${cy + r * 0.05}l${r * 0.32} ${r * 0.34} ${r * 0.58}-${r * 0.68}`, '#fff', r * 0.3);

const ART = {
  // Kundenliste wandert in den Chatbot
  daten: () => wall() + windowAt(206) + desk() + plant(198) +
    monitor(62, 34, 142, 108,
      [0, 1, 2, 3].map((i) => circle(79, 65.500 + i * 16, 4.500, C.blue) + rect(88, 63 + i * 16, i % 2 ? 28 : 34, 5, C.s2, 2.500)).join('') +
      stroke('M128 90h10m-4-4.500 4.500 4.500-4.500 4.500', C.amber, 3) +
      rect(146, 62, 44, 24, C.bg, 8) + [159, 168, 177].map((cx) => circle(cx, 74, 2.500, C.s6)).join('') +
      rect(154, 94, 36, 16, C.amberL, 8) + rect(146, 118, 44, 10, C.bg, 5)) +
    kiChip(218, 28),

  // Chat auf dem Smartphone
  chatbot: () => wall() + desk() + plant(204) +
    rect(214, 34, 46, 30, C.amberL, 10) + path('M222 60l-8 14 18-12z', C.amberL) + rect(223, 43, 28, 4, C.white, 2) + rect(223, 51, 18, 4, C.white, 2) +
    kiChip(64, 62, 1, 'M44 22h12M14 0v-14M30 44v12', [[14, -16], [30, 58]]) +
    rect(118, 16, 84, 152, C.s6, 13) + rect(123, 24, 74, 136, C.white, 7) +
    path('M123 31a7 7 0 0 1 7-7h60a7 7 0 0 1 7 7v11h-74z', C.amber) + circle(134, 33, 4.500, C.white) + rect(143, 30.500, 26, 5, C.white, 2.500) +
    rect(128, 50, 44, 16, C.bg, 8) + rect(148, 72, 44, 16, C.amberL, 8) + rect(128, 94, 52, 22, C.bg, 8) +
    [142, 154, 166].map((cx) => circle(cx, 105, 3, C.s6)).join('') + rect(128, 140, 64, 12, C.bg, 6),

  // KI sortiert Bewerbungen
  recruiting: () => {
    const cv = (x, y, h, tone, hot) =>
      rect(x + 3, y + 4, 56, h, C.s2, 6) + rect(x, y, 56, h, C.white, 6, hot ? ` stroke="${C.amber}" stroke-width="3"` : '') +
      circle(x + 28, y + 24, 13, C.bg) + circle(x + 28, y + 21, 5.500, tone) + path(`M${x + 18} ${y + 34}a10 8 0 0 1 20 0z`, tone) +
      rect(x + 10, y + 46, 36, 5, C.s3, 2.500) + rect(x + 10, y + 57, 36, 4, C.s2, 2) + rect(x + 10, y + 66, 24, 4, C.s2, 2);
    return wall() + windowAt(-6) + desk() +
      stroke('M160 46v8M160 50H98v16M160 50h62v16', C.s3, 3, ' stroke-linecap="butt"') +
      kiChip(145, 12, 0.700, '', []) +
      cv(70, 74, 84, C.blue, false) + cv(194, 74, 84, C.s6, false) + cv(132, 62, 96, C.rose, true) + check(186, 64, 10);
  },

  // Täuschend echtes Video
  deepfake: () => wall() + desk() +
    monitor(70, 22, 180, 122,
      `<clipPath id="scr"><rect x="76" y="28" width="168" height="110" rx="3"/></clipPath><g clip-path="url(#scr)">` +
      rect(76, 28, 168, 110, C.blueL) + person(160, 140, { coat: C.s6, tie: C.tie }) +
      `<ellipse cx="170" cy="79" rx="17" ry="20" fill="${C.rose}" opacity=".6"/>` +
      `<ellipse cx="170" cy="79" rx="17" ry="20" fill="none" stroke="${C.roseD}" stroke-width="2.500" stroke-dasharray="5 4"/>` +
      rect(146, 70, 62, 5, C.amber) + rect(120, 90, 52, 4, C.roseD) + rect(168, 104, 40, 4, C.white) +
      rect(76, 126, 168, 12, C.s9, 0, ' opacity=".55"') + rect(102, 130.500, 132, 3, C.white, 1.500, ' opacity=".5"') + rect(102, 130.500, 50, 3, C.amber, 1.500) +
      path('M85 127.500v9l8-4.500z', C.white) + `</g>`, false),

  // Kamera erfasst ein Gesicht
  kamera: () => wall() +
    path('M118 60l-34 98h190z', C.amber, ' opacity=".22"') + person(196, 160, { coat: C.blue, hair: C.hairD, skin: C.skinB, neck: C.skinB2, long: true }) + desk() +
    stroke('M172 86v-10h10M220 86v-10h-10M172 112v10h10M220 112v10h-10', C.amber, 3.500) +
    rect(66, 0, 10, 34, C.s4) + rect(60, 28, 22, 10, C.s4, 3) +
    g('rotate(22 76 44)', rect(66, 34, 62, 26, C.s6, 6), rect(122, 38, 12, 18, C.s9, 3), circle(84, 47, 4, C.amber)),

  // Schulung dokumentiert
  schulung: () => wall() + windowAt(-6) +
    stroke('M108 118L94 158M180 118l14 40', C.s4, 5, ' stroke-linecap="butt"') + desk() +
    rect(80, 26, 128, 98, C.s3, 7) + rect(85, 31, 118, 88, C.white, 4) + rect(96, 42, 52, 7, C.s3, 3.500) +
    [0, 1, 2].map((i) => check(103, 66 + i * 18, 6.500) + rect(116, 63.500 + i * 18, i === 1 ? 54 : 70, 5, C.s2, 2.500)).join('') +
    path('M144 2l30 11-30 11-30-11z', C.s9) + path('M128 18v8c6 5 26 5 32 0v-8l-16 6z', C.s7) + stroke('M174 13v14', C.amber, 2.500) + circle(174, 29, 3.500, C.amber) +
    rect(214, 76, 50, 66, C.s2, 5) + rect(210, 72, 50, 66, C.white, 5) + rect(219, 82, 26, 5, C.s3, 2.500) + rect(219, 93, 32, 4, C.s2, 2) + rect(219, 101, 22, 4, C.s2, 2) +
    path('M229 122l-4 16 10-5 10 5-4-16z', C.amberD) + circle(235, 119, 10, C.amber) + circle(235, 119, 5, C.amberL),

  // Texte und Protokolle
  dokument: () => wall() + desk() + plant(34) +
    g('rotate(-8 150 100)', rect(104, 40, 98, 122, C.light, 5), rect(116, 56, 50, 6, C.s2, 3)) +
    sheet(118, 32, 100, 126, 6, 2) + path('M198 32h15a5 5 0 0 1 5 5v15z', C.s2) +
    g('rotate(24 244 96)', rect(239, 58, 11, 62, C.amber, 3), rect(239, 58, 11, 12, C.s6, 3), path('M239 120h11l-5.500 13z', C.skin), path('M242.500 127h4l-2 6z', C.s9)),

  // Code und Tools
  laptop: () => {
    const rows = [[C.amber, 0, 34], [C.s3, 12, 52], ['#8fa8d0', 12, 30], [C.sage, 24, 46], [C.s3, 24, 28], ['#8fa8d0', 12, 40], [C.amber, 0, 20]];
    return wall() + windowAt(206) + desk() +
      rect(246, 136, 18, 22, C.rose, 4) + stroke('M264 142h4a4 4 0 0 1 0 9h-4', C.rose, 3.500) +
      rect(84, 48, 152, 104, C.s6, 8) + rect(90, 54, 140, 92, C.s9, 3) +
      [0, 1, 2].map((i) => circle(98 + i * 8, 62, 2.500, i === 0 ? C.rose : i === 1 ? C.amber : C.sage)).join('') +
      rows.map(([c, ind, w], i) => rect(100 + ind, 74 + i * 10, w, 4.500, c, 2.250)).join('') +
      rect(66, 150, 188, 9, C.s3, 4.500) + rect(144, 150, 32, 3.500, C.s4, 1.750);
  },

  // Zahlen und Quellen prüfen
  fakten: () => {
    const bars = [[96, 26, C.s3], [116, 44, C.s3], [136, 34, C.s3], [156, 66, C.amber], [176, 50, C.s3]];
    return wall() + desk() + plant(30) +
      rect(84, 30, 126, 112, C.s2, 6, ' transform="translate(4 5)"') + rect(84, 30, 126, 112, C.white, 6) + rect(96, 42, 46, 6, C.s3, 3) +
      bars.map(([x, h, c]) => rect(x, 126 - h, 13, h, c, 2)).join('') + rect(92, 126, 108, 3, C.s4, 1.500) +
      stroke('M213 113l26 27', C.s6, 11) + circle(192, 90, 30, C.white, ` fill-opacity=".72" stroke="${C.s6}" stroke-width="7"`) +
      stroke('M184 82a8.500 8.500 0 1 1 12.500 7.500c-3 1.800-4.500 3.500-4.500 7', C.s9, 4.500) + circle(192, 105, 2.800, C.s9);
  },

  // Urheberrecht an Bildern
  urheber: () => wall() + desk() + plant(34) +
    rect(88, 26, 128, 104, C.s6, 6) + rect(96, 34, 112, 88, C.blueL) + circle(180, 58, 11, C.amber) +
    path('M96 122l32-44 22 28 18-20 40 36z', C.sage) + path('M96 122l32-44 12 15-22 29z', C.leaf) +
    circle(220, 128, 25, C.white, ` stroke="${C.s9}" stroke-width="5"`) + stroke('M228 119.500a12 12 0 1 0 0 17', C.s9, 5.500),

  // Richtlinie und Meldewege
  richtlinie: () => wall() + desk() +
    rect(100, 28, 108, 132, C.s6, 9) + rect(108, 40, 92, 112, C.white, 3) + rect(134, 20, 40, 20, C.s9, 6) + rect(146, 25, 16, 6, C.amber, 3) +
    [0, 1, 2, 3].map((i) => (i < 3 ? check(123, 62 + i * 22, 7.500) : circle(123, 62 + i * 22, 6, C.white, ` stroke="${C.s3}" stroke-width="3"`)) +
      rect(138, 59.500 + i * 22, i % 2 ? 40 : 52, 5, C.s2, 2.500)).join('') +
    path('M226 78l26 9v20c0 16-10 27-26 34-16-7-26-18-26-34V87z', C.blue) + stroke('M215 108l8 8.500 15-17', C.white, 5),

  // Druck von oben
  chef: () => wall() + windowAt(-6) + person(128, 162, { coat: C.s6, tie: C.tie }) + desk() +
    rect(170, 34, 88, 56, C.amberL, 14) + path('M184 84l-14 22 30-18z', C.amberL) +
    circle(196, 62, 14, C.white) + stroke('M196 54v9l6 4', C.s9, 3.500) + rect(218, 53, 30, 5.500, C.s9, 2.750, ' opacity=".7"') + rect(218, 65, 20, 5.500, C.s9, 2.750, ' opacity=".7"') +
    rect(96, 146, 64, 12, C.s3, 3) + rect(88, 156, 80, 4, C.s4, 2),

  // KI allgemein
  ki: () => wall() + circle(160, 100, 82, C.light) + circle(160, 100, 58, C.white) +
    stroke('M116 100H78M204 100h38M142 56V26M178 144v30M178 56V38h30M142 144v18h-30', C.s6, 4, ' stroke-linecap="butt"') +
    [[78, 100, C.s6], [242, 100, C.amber], [142, 24, C.amber], [178, 176, C.s6], [210, 38, C.s6], [110, 162, C.s6]].map(([x, y, c]) => circle(x, y, 6, c)).join('') +
    kiChip(116, 56, 2, '', []),
};

const out = new URL('../public/img/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const [name, draw] of Object.entries(ART)) {
  const body = draw().replace(/(\d)\.(\d*?)0+(?=[^\d])/g, (m, a, b) => (b ? `${a}.${b}` : a));
  writeFileSync(new URL(`${name}.svg`, out), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">${body}</svg>\n`);
}
console.log(`${Object.keys(ART).length} Illustrationen geschrieben.`);
