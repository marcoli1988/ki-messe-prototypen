// Headless-Tests der Spiel-Logik (Node ≥ 22.18 / 24: TypeScript-Dateien werden direkt geladen).
// Start: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { validateRequests } from '../src/data/validate.ts';
import { Deck } from '../src/game/deck.ts';
import { createRng } from '../src/game/rng.ts';
import { Shift, comboFor } from '../src/game/shift.ts';
import { RULES, EFFECTS, RANKS } from '../src/game/config.ts';
import { parseParams } from '../src/game/params.ts';

const raw = JSON.parse(readFileSync(new URL('../src/data/requests.json', import.meta.url), 'utf8'));
const { requests, people, errors } = validateRequests(raw);
const wrongFor = (r) => (r.best === 'F' ? 'V' : 'F');

test('Anfragedatei ist gültig und ausgewogen', () => {
  assert.deepEqual(errors, []);
  assert.ok(requests.length >= 30, `nur ${requests.length} Anfragen`);
  for (const b of ['F', 'A', 'V']) assert.ok(requests.filter((r) => r.best === b).length >= 8, `zu wenige ${b}`);
  assert.ok(requests.some((r) => r.boss));
  for (const r of requests) {
    assert.ok(r.msg.length <= 130, `${r.id}: Text zu lang (${r.msg.length})`);
    assert.ok(r.e.length <= 120, `${r.id}: Erklärung zu lang (${r.e.length})`);
  }
});

test('Jede Person hat ein Avatar-Bild', () => {
  for (const p of people) assert.ok(existsSync(new URL(`../public/img/team-${p}.webp`, import.meta.url)), `Avatar fehlt: ${p}`);
});

test('Validierung verwirft fehlerhafte Anfragen', () => {
  const r = validateRequests({ people: { a: { name: 'A', dept: 'X' } }, requests: [
    { id: 'x', who: 'a', best: 'A', msg: 'm', e: 'e' },
    { id: 'y', who: 'b', best: 'F', msg: 'm', e: 'e' },
    { id: 'z', who: 'a', best: 'Q', msg: 'm', e: 'e' },
    { id: 'ok', who: 'a', best: 'F', msg: 'm', e: 'e' },
  ] });
  assert.equal(r.requests.length, 1);
  assert.equal(r.errors.length, 3);
});

test('Deck: deterministisch, Aufwärmen, keine Wiederholung, keine Dreierserie', () => {
  const seq = (seed) => { const d = new Deck(requests, createRng(seed)); return Array.from({ length: 60 }, () => d.draw()); };
  assert.deepEqual(seq(7).map((x) => x.req.id), seq(7).map((x) => x.req.id));
  for (let seed = 1; seed <= 200; seed++) {
    const s = seq(seed);
    assert.equal(s[0].req.best, 'F');
    assert.equal(s[0].kind, 'normal');
    assert.equal(new Set(s.slice(0, requests.length).map((x) => x.req.id)).size, requests.length, 'alle Anfragen einmal, bevor sich etwas wiederholt');
    for (let i = 0; i < RULES.bossFrom; i++) assert.notEqual(s[i].kind, 'boss');
    for (let i = 0; i < RULES.rushFrom; i++) assert.notEqual(s[i].kind, 'rush');
    for (let i = 2; i < 24; i++) assert.ok(!(s[i].req.best === s[i - 1].req.best && s[i].req.best === s[i - 2].req.best), `Dreierserie bei Seed ${seed}`);
    for (let i = 1; i < s.length; i++) assert.ok(!(s[i].kind === 'rush' && s[i - 1].kind === 'rush'));
  }
});

test('Punkte: Serie, Tempo, Balance', () => {
  assert.deepEqual([0, 2, 3, 6, 9, 30].map(comboFor), [1, 1, 2, 3, 4, 4]);
  const s = new Shift(requests, createRng(3));
  const a = s.next();
  const r = s.answer(a.req.best);
  assert.equal(r.verdict, 'correct');
  assert.equal(r.points, 100 + RULES.speedBonus); // sofort beantwortet, keine Balance, Serie 1
  assert.equal(s.streak, 1);
  const b = s.next();
  s.tick(b.patience / 2);
  const r2 = s.answer(b.req.best);
  const base = 100 * (b.kind === 'boss' ? 2 : 1) + (b.kind === 'rush' ? 50 : 0);
  assert.equal(r2.points, (base + RULES.speedBonus / 2) * (r.balance ? 2 : 1));
  const c = s.next();
  const r3 = s.answer(wrongFor(c.req));
  assert.equal(r3.points, 0);
  assert.equal(s.streak, 0);
});

test('Anzeigen: Wirkung aus der Tabelle, begrenzt auf 0–100, Balance ab Schwelle', () => {
  const s = new Shift(requests, createRng(11));
  let sawBalance = false;
  for (let i = 0; i < 25 && !s.over; i++) {
    const cur = s.next();
    const c0 = s.compliance; const p0 = s.productivity;
    const r = s.answer(cur.req.best);
    const [dc, dp] = EFFECTS[cur.req.best][cur.req.best];
    const k = cur.kind === 'boss' ? RULES.bossEffect : 1;
    assert.equal(s.compliance, Math.min(100, Math.round(c0 + dc * k)));
    assert.equal(s.productivity, Math.min(100, Math.round(p0 + dp * k)));
    assert.equal(r.balance, s.compliance >= RULES.balanceAt && s.productivity >= RULES.balanceAt);
    sawBalance ||= r.balance;
  }
  assert.ok(sawBalance, 'mit lauter richtigen Antworten wird Balance erreicht');
  assert.ok(!s.over);
});

test('Zeit abgelaufen: zählt als Freigabe ohne Punkte', () => {
  const s = new Shift(requests, createRng(5));
  let cur = s.next();
  while (cur.req.best !== 'V') { s.answer(cur.req.best); cur = s.next(); }
  const c0 = s.compliance;
  const t = s.tick(cur.patience + 0.1);
  assert.ok(t.expired);
  const before = s.points;
  const r = s.answer(null);
  assert.equal(r.verdict, 'timeout');
  assert.equal(s.points, before);
  assert.ok(s.compliance < c0);
});

test('Ende: Compliance oder Produktivität auf 0, sonst Schichtende mit Bonus', () => {
  const allow = new Shift(requests, createRng(9));
  while (!allow.over) { allow.next(); allow.answer('F'); }
  assert.equal(allow.endReason, 'compliance');
  assert.equal(allow.summary().bonus, 0);
  const block = new Shift(requests, createRng(9));
  while (!block.over) { block.next(); block.answer('V'); }
  assert.equal(block.endReason, 'productivity');

  const good = new Shift(requests, createRng(9));
  while (!good.over) { const c = good.next(); good.tick(4); if (!good.over) good.answer(c.req.best); }
  assert.equal(good.endReason, 'time');
  const sum = good.summary();
  assert.equal(sum.bonus, (sum.compliance + sum.productivity) * RULES.endBonusPerPoint);
  assert.equal(sum.score, sum.decisionPoints + sum.eventPoints + sum.bonus);
  assert.equal(sum.accuracy, 1);
  assert.ok(Math.abs(sum.duration - RULES.shiftTime) < 1e-9);
});

test('Ereignisse: Quartalsbericht und Stichprobe je einmal, zur richtigen Zeit', () => {
  const s = new Shift(requests, createRng(4));
  assert.equal(s.takeEvent(), null);
  s.next(); s.tick(RULES.quarterAt + 1); s.answer('F');
  const q = s.takeEvent();
  assert.equal(q.type, 'quarter');
  assert.equal(q.points, q.passed ? RULES.quarterPoints : 0);
  assert.equal(s.takeEvent(), null);
  s.next(); s.tick(RULES.auditAt - RULES.quarterAt); s.answer('F');
  const a = s.takeEvent();
  assert.equal(a.type, 'audit');
  assert.equal(s.takeEvent(), null);
  assert.equal(s.eventPoints, q.points + a.points);
});

test('Uhr: Schicht endet nach der eingestellten Zeit, Geduld läuft nur bei offener Anfrage', () => {
  const s = new Shift(requests, createRng(2), 20);
  const cur = s.next();
  s.tick(3, false);
  assert.equal(cur.left, cur.patience);
  s.tick(3);
  assert.equal(cur.left, cur.patience - 3);
  const t = s.tick(20);
  assert.ok(t.timeUp && !t.expired);
  assert.equal(s.endReason, 'time');
  assert.equal(s.answer('F'), null);
  assert.equal(s.next(), null);
});

test('URL-Parameter', () => {
  const p = parseParams('?seed=5&time=30&end=1&fast=1&kiosk=1');
  assert.deepEqual(p, { seed: 5, time: 30, end: true, fast: true, kiosk: true });
  assert.deepEqual(parseParams(''), { seed: null, time: null, end: false, fast: false, kiosk: false });
  assert.equal(parseParams('?time=-3').time, null);
});

// Simulation: Punktespanne verschiedener Spielertypen – Grundlage für die Ränge
function simulate(acc, think, seed) {
  const rng = createRng(seed);
  const s = new Shift(requests, createRng(seed + 1000));
  while (!s.over) {
    const cur = s.next();
    s.tick(0.9, false); // Einblenden
    if (s.over) break;
    const t = Math.min(cur.patience + 0.01, think * (0.7 + rng() * 0.6));
    const { expired } = s.tick(t);
    if (s.over) break;
    const right = rng() < acc;
    const r = s.answer(expired ? null : right ? cur.req.best : rng.pick(['F', 'A', 'V'].filter((c) => c !== cur.req.best)));
    if (s.over) break;
    s.tick(r.verdict === 'correct' ? 0.9 : 0.5); // Rückmeldung (bei Fehlern steht die Uhr)
    if (!s.over) s.takeEvent();
  }
  return s.summary();
}

test('Simulation: Ränge passen zur Punktespanne', () => {
  const types = [['Neuling', 0.45, 7], ['Durchschnitt', 0.65, 5.5], ['gut', 0.8, 4.5], ['sehr gut', 0.9, 3.5], ['Experte', 0.97, 2.8]];
  const med = [];
  for (const [name, acc, think] of types) {
    const runs = Array.from({ length: 400 }, (_, i) => simulate(acc, think, i + 1));
    const scores = runs.map((r) => r.score).sort((a, b) => a - b);
    const m = scores[scores.length >> 1];
    med.push(m);
    const early = runs.filter((r) => r.endReason !== 'time').length / runs.length;
    const n = runs.reduce((a, r) => a + r.answered, 0) / runs.length;
    console.log(`${name.padEnd(13)} Median ${String(m).padStart(6)}  (10 %: ${scores[40]}, 90 %: ${scores[360]})  Anfragen ${n.toFixed(1)}  vorzeitig beendet ${(early * 100).toFixed(0)} %`);
  }
  for (let i = 1; i < med.length; i++) assert.ok(med[i] > med[i - 1], 'bessere Spieler:innen holen mehr Punkte');
  assert.ok(med[0] < RANKS[2][0], 'Neuling bleibt unter dem dritten Rang');
  assert.ok(med[4] >= RANKS[RANKS.length - 2][0], 'Experte erreicht mindestens den zweithöchsten Rang');
});
