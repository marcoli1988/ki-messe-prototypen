/*
 * Schlichte Linien-Icons (24er-Raster, 2 px Strich, currentColor) – ersetzen alle Emojis.
 * Einbinden: el.innerHTML = icon('clock')  bzw.  iconEl('clock', 'ico')
 */
const P: Record<string, string> = {
  clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/>',
  alert: '<path d="M12 3.5 2.5 20h19L12 3.5z"/><path d="M12 10v4.5M12 17.5v.01"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8.5 7V5.5a1.5 1.5 0 0 1 1.5-1.5h4a1.5 1.5 0 0 1 1.5 1.5V7M3 12.5h18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9l-5.4 2.9 1.1-6.1-4.5-4.3 6.1-.8L12 3z"/>',
  scale: '<path d="M12 4v16M7 20h10M5 7h14M12 4l-1 3M12 4l1 3"/><path d="m5 7-3 6a3 3 0 0 0 6 0L5 7zM19 7l-3 6a3 3 0 0 0 6 0l-3-6z"/>',
  volume: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  ban: '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>',
  diamond: '<path d="M12 3.5 20.5 12 12 20.5 3.5 12z"/><path d="M12 9v3.5M12 15.5v.01"/>',
  chat: '<path d="M4 5.5h16v10H10l-4.5 4v-4H4z"/><path d="M8.5 10.5h7"/>',
  check: '<path d="m4.5 12.5 5 5 10-11"/>',
  checkCircle: '<circle cx="12" cy="12" r="8.5"/><path d="m8 12.3 2.8 2.8L16.3 9.5"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8.5 20h7M10 17h4"/>',
  folder: '<path d="M3.5 6.5a1.5 1.5 0 0 1 1.5-1.5h4.5l2 2.5H19a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
  chart: '<path d="M4 20h16M7 16.5V11M12 16.5V7M17 16.5v-3"/>',
  flame: '<path d="M12 21a6 6 0 0 0 6-6c0-3.5-2.5-5.5-3.5-8.5-1 2-2 3-3.5 3.5.5-2.5-.5-5-2.5-6.5 0 4-4.5 6-4.5 11a6 6 0 0 0 8 5.5"/>',
  arrowLeft: '<path d="M19.5 12h-15M10 6l-6 6 6 6"/>',
  arrowRight: '<path d="M4.5 12h15M14 6l6 6-6 6"/>',
  arrowUpDown: '<path d="M12 3.5v17M7 8l5-4.5L17 8M7 16l5 4.5 5-4.5"/>',
  alarm: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2 2M4 5.5 7 3M20 5.5 17 3"/>',
  flag: '<path d="M5 21V4M5 4.5h11l-2 4 2 4H5"/>',
  sparkle: '<path d="M12 3.5 13.8 10.2 20.5 12l-6.7 1.8L12 20.5l-1.8-6.7L3.5 12l6.7-1.8z"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.5 3.2 8 7.5 9.5 4.3-1.5 7.5-5 7.5-9.5V6L12 3z"/><path d="m8.8 12 2.4 2.4 4.2-4.6"/>',
  trend: '<path d="M3.5 17 9 11.5l3.5 3.5 8-8M15 7h5.5v5.5"/>',
  clipboard: '<rect x="5" y="4.5" width="14" height="16" rx="2"/><path d="M9 4.5v-1h6v1M8.5 11l1.5 1.5 2.5-3M14.5 11.5H16M8.5 16.5h7.5"/>',
  bolt: '<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6l1-8z"/>',
  arrowUp: '<path d="M12 19.5v-15M6 10l6-6 6 6"/>',
  newspaper: '<path d="M4 5.5h13v13a1.5 1.5 0 0 0 3 0V9h-3M7 9.5h7M7 13h7M7 16.5h4"/>',
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 7.5 8.5 6 8.5-6"/>',
  phone: '<path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  board: '<rect x="3.5" y="4" width="5" height="14" rx="1.2"/><rect x="9.5" y="4" width="5" height="9" rx="1.2"/><rect x="15.5" y="4" width="5" height="16" rx="1.2"/>',
  repeat: '<path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19M16 3l3 3-3 3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5M8 21l-3-3 3-3"/>',
};

export type IconName = keyof typeof P;

export function icon(name: IconName, cls = 'ico'): string {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name]}</svg>`;
}

/** Icon als Element (für DOM-Aufbau ohne innerHTML-Strings) */
export function iconEl(name: IconName, cls = 'ico'): Element {
  const t = document.createElement('template');
  t.innerHTML = icon(name, cls);
  return t.content.firstElementChild as Element;
}

/** Statische Platzhalter im HTML: <i data-icon="clock"></i> → SVG */
export function hydrateIcons(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('i[data-icon]').forEach((i) => {
    const n = i.dataset.icon as IconName;
    if (!P[n]) return;
    i.outerHTML = icon(n, `ico ${i.className}`.trim());
  });
}
