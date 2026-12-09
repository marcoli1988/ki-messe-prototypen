// Ordnet jeder Karte eine Themen-Illustration (public/img/<motiv>.svg, erzeugt von art/build-illustrations.mjs) zu.
// Aufruf: node art/map-images.mjs   (schreibt src/data/cards.json neu, Formatierung 2 Leerzeichen)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const MAP = {
  daten: ['k2-kundenliste', 'k2-anonym', 'k2-zugangsdaten', 'k2-rush-passwort', 'k2-trick-arztbrief', 'k2-boss-datenbank', 'k6-privataccount', 'k2-uebernahme'],
  chatbot: ['k3-chatbot', 'k3-sprachassistent', 'k4-chatbot-rabatt', 'k5-chatbot-hinweis', 'k2-rolle-ziel'],
  recruiting: ['k3-ranking-bewerbung', 'k3-pair-bewerbung', 'k5-boss-bewerbungstool', 'k5-bias-50plus', 'k3-befoerderung', 'k3-kredit', 'k3-social-scoring'],
  deepfake: ['k3-deepfake-video', 'k5-deepfake-gf', 'k5-trick-stimme', 'k5-rush-bild'],
  kamera: ['k3-gesichtsdatenbank', 'k3-biometrie', 'k3-emotion-callcenter', 'k3-rush-emotion', 'k3-pruefungsaufsicht'],
  schulung: ['k1-schulung-doku', 'k1-keine-schulung', 'k1-gold-unterweisung', 'k1-boss-schulung', 'k1-externe', 'k1-nur-nutzer', 'k1-inventar'],
  dokument: ['k2-gliederung', 'k2-trick-protokoll', 'k3-rechtschreibung', 'k3-pair-newsletter', 'k4-trick-vertrag', 'k4-uebersetzung', 'k2-gold-platzhalter'],
  laptop: ['k2-trick-quellcode', 'k4-code-review', 'k6-plugin', 'k6-trick-tool', 'k2-firmentool'],
  fakten: ['k4-studie', 'k4-quellen-pruefen', 'k4-automation-bias', 'k4-rush-zahlen', 'k4-boss-presse', 'k3-lager'],
  urheber: ['k5-logo-wettbewerber', 'k5-urheber-exklusiv', 'k5-gold-kennzeichnung', 'k6-kennzeichnen'],
  richtlinie: ['k6-richtlinie', 'k6-melden', 'k6-human-oversight', 'k6-gold-nachfragen', 'k5-betriebsrat', 'k6-rush-fehler'],
  chef: ['k6-boss-neffe', 'k6-boss-ansprechperson'],
  ki: ['k1-ausland', 'k1-rush-2030', 'k4-gold-brainstorming', 'k3-manipulation', 'k3-spamfilter'],
};
// Fallback je Kapitel
const BY_CHAPTER = { k1: 'schulung', k2: 'daten', k3: 'ki', k4: 'fakten', k5: 'urheber', k6: 'richtlinie' };

const file = new URL('../src/data/cards.json', import.meta.url);
const data = JSON.parse(readFileSync(file, 'utf8'));
const byId = {};
for (const [art, ids] of Object.entries(MAP)) for (const id of ids) byId[id] = art;
let fallback = 0;
for (const c of data.cards) {
  let art = byId[c.id];
  if (!art) { art = c.type === 'boss' ? 'chef' : BY_CHAPTER[c.chapter]; fallback++; console.log('Fallback:', c.id, '→', art); }
  if (!existsSync(new URL(`../public/img/${art}.svg`, import.meta.url))) throw new Error('Bild fehlt: ' + art);
  c.image = `img/${art}.svg`;
}
writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
console.log(`${data.cards.length} Karten zugeordnet, ${fallback} per Fallback.`);
