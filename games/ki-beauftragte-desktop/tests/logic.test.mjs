// Headless-Tests der Spiel-Logik (Node ≥ 22.18 / 24: TypeScript-Dateien werden direkt geladen).
// Start: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { validateRequests } from '../src/data/validate.ts';
import { Deck } from '../src/game/deck.ts';
import { createRng } from '../src/game/rng.ts';
import { Desk, comboFor } from '../src/game/desk.ts';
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
    assert.ok(r.subj.length <= 34, `${r.id}: Betreff zu lang`);
    assert.ok(r.e.length <= 120, `${r.id}: Erklärung zu lang (${r.e.length})`);
  }
});

test('Jede Person hat ein Avatar-Bild', () => {
  for (const p of people) assert.ok(existsSync(new URL(`../public/img/team-${p}.webp`, import.meta.url)), `Avatar fehlt: ${p}`);
});

test('Validierung verwirft fehlerhafte Anfragen', () => {
  const r = validateRequests({ people: { a: { name: 'A', dept: 'X' } }, requests: [
    { id: 'x', who: 'a', best: 'A', subj: 's', msg: 'm', e: 'e' },
    { id: 'y', who: 'b', best: 'F', subj: 's', msg: 'm', e: 'e' },
    { id: 'z', who: 'a', best: 'Q', subj: 's', msg: 'm', e: 'e' },
    { id: 'n', who: 'a', best: 'F', msg: 'm', e: 'e' },
    { id: 'ok', who: 'a', best: 'F', subj: 's', msg: 'm', e: 'e' },
  ] });
  assert.equal(r.requests.length, 1);
  assert.equal(r.errors.length, 4);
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

/** Schicht starten und die erste Anfrage eingehen lassen */
const open = (seed = 3, time) => { const d = new Desk(requests, createRng(seed), time); d.tick(0.01); return d; };

test('Posteingang: erste Anfrage sofort im Chat, mehrere gleichzeitig, Obergrenze', () => {
  const apps = new Set();
  assert.deepEqual([0, 2, 3, 6, 9, 30].map(comboFor), [1, 1, 2, 3, 4, 4]);
  for (let seed = 1; seed <= 50; seed++) {
    const d = new Desk(requests, createRng(seed));
    const first = d.tick(0.01).arrived;
    assert.equal(first.length, 1);
    assert.equal(first[0].app, 'chat');
    assert.equal(first[0].req.best, 'F');
    let max = 1;
    const ids = new Set([first[0].id]);
    while (!d.over && d.elapsed < 14) {
      const t = d.tick(0.1);
      for (const it of t.arrived) { assert.ok(!ids.has(it.id)); ids.add(it.id); assert.equal(it.left, it.patience); }
      max = Math.max(max, d.items.length);
      assert.ok(d.items.length <= RULES.maxOpen);
      assert.ok(d.items.filter((i) => i.app === 'call').length <= 1, 'nie zwei Anrufe gleichzeitig');
      for (const it of d.items) {
        if (it.kind === 'rush') assert.equal(it.app, 'call');
        if (it.kind === 'boss') assert.equal(it.app, 'mail');
        apps.add(it.app);
      }
    }
    assert.ok(max >= 2, 'ohne Antworten stauen sich die Anfragen');
  }
  for (const a of ['chat', 'mail', 'ticket']) assert.ok(apps.has(a), `Kanal ${a} kommt vor`);
});

test('Ist alles erledigt, kommt schnell die nächste Anfrage', () => {
  const d = open();
  d.answer(d.items[0].id, d.items[0].req.best);
  assert.equal(d.items.length, 0);
  let t = 0;
  while (!d.items.length) { d.tick(0.1); t += 0.1; }
  assert.ok(t <= RULES.idleGap + 0.25, `Leerlauf ${t.toFixed(1)} s`);
});

test('Punkte: Serie, Tempo, Balance', () => {
  const d = open();
  const it = d.items[0];
  const r = d.answer(it.id, it.req.best);
  assert.equal(r.verdict, 'correct');
  assert.ok(r.points > 100 && r.points <= 100 + RULES.speedBonus, `Punkte ${r.points}`);
  assert.equal(d.answer(it.id, 'F'), null, 'eine Anfrage lässt sich nur einmal entscheiden');
  // langsamer = weniger Tempo-Bonus
  const d2 = open();
  d2.tick(8);
  const slow = d2.answer(d2.items[0].id, d2.items[0].req.best);
  assert.ok(slow.points < r.points);
  // Balance verdoppelt
  const d3 = open();
  d3.compliance = 80; d3.productivity = 80;
  const dbl = d3.answer(d3.items[0].id, d3.items[0].req.best);
  assert.equal(dbl.points, r.points * 2);
});

test('Anzeigen: Wirkung aus der Tabelle, begrenzt auf 0–100', () => {
  for (const choice of ['F', 'A', 'V']) {
    const d = open(5);
    const it = d.items[0];
    const [c, p] = EFFECTS[it.req.best][choice];
    const r = d.answer(it.id, choice);
    assert.equal(r.dc, c);
    assert.equal(r.dp, p);
    assert.equal(d.compliance, RULES.startCompliance + c);
  }
  const d = open(5);
  d.productivity = 96;
  const r = d.answer(d.items[0].id, 'F');
  assert.equal(d.productivity, 100);
  assert.equal(r.dp, 4);
});

test('Geduld abgelaufen: zählt als Freigabe ohne Punkte, auch ungelesen', () => {
  const d = open();
  const it = d.items[0];
  let res = null;
  while (!res) { const t = d.tick(0.1); res = t.expired.find((x) => x.item === it) ?? null; }
  assert.equal(res.verdict, 'timeout');
  assert.equal(res.choice, null);
  assert.equal(res.points, 0);
  assert.equal(res.dp, EFFECTS[it.req.best].F[1]);
  assert.ok(!d.items.includes(it));
  assert.ok(Math.abs(d.elapsed - it.patience) < 0.2);
  assert.equal(d.log[0].verdict, 'timeout');
});

test('Ende: Compliance oder Produktivität auf 0, sonst Feierabend mit Bonus', () => {
  const d = open();
  d.productivity = 5;
  const r = d.answer(d.items[0].id, 'V');
  assert.equal(r.end, 'productivity');
  assert.ok(d.over);
  assert.equal(d.items.length, 0);
  assert.equal(d.summary().bonus, 0);
  assert.deepEqual(d.tick(1), { arrived: [], expired: [], timeUp: false });

  const t = open(3, 20);
  const res = t.tick(25);
  assert.ok(res.timeUp);
  assert.equal(t.endReason, 'time');
  assert.equal(t.summary().bonus, (RULES.startCompliance + RULES.startProductivity) * RULES.endBonusPerPoint);
  assert.equal(t.summary().duration, 20);
});

test('Board: zurückstellen gibt neue Frist, kostet den Tempo-Bonus, hat begrenzte Plätze', () => {
  const d = open();
  const it = d.items[0];
  d.tick(3);
  assert.equal(d.defer(it.id), it);
  assert.ok(it.deferred);
  assert.equal(it.left, RULES.boardTime);
  assert.equal(d.defer(it.id), null, 'nur einmal je Anfrage');
  assert.equal(d.inbox.length + d.board.length, d.items.length);
  // Board zählt nicht zum Posteingang: es kommt schnell Neues
  let idle = 0;
  while (!d.inbox.length) { d.tick(0.1); idle += 0.1; }
  assert.ok(idle <= RULES.idleGap + 0.25, `Leerlauf ${idle.toFixed(1)} s`);
  // Plätze begrenzt
  while (d.boardFree > 0) { while (!d.inbox.length) d.tick(0.1); assert.ok(d.defer(d.inbox[0].id)); }
  while (!d.inbox.length) d.tick(0.1);
  assert.equal(d.defer(d.inbox[0].id), null);
  assert.equal(d.board.length, RULES.boardSlots);
  // richtige Antwort vom Board: Grundpunkte ohne Tempo-Bonus
  const r = d.answer(it.id, it.req.best);
  assert.equal(r.verdict, 'correct');
  assert.equal(r.points, 100 * (it.kind === 'boss' ? RULES.bossPoints : 1));
  // Frist auf dem Board läuft ab wie jede andere
  const d2 = open();
  const it2 = d2.items[0];
  d2.defer(it2.id);
  let res = null;
  while (!res && !d2.over) { for (const x of d2.inbox) d2.answer(x.id, x.req.best); res = d2.tick(0.1).expired.find((x) => x.item === it2) ?? null; }
  assert.equal(res.verdict, 'timeout');
});

test('Board: liegen gebliebene To-dos kosten am Schichtende Punkte', () => {
  const d = open(3, 20);
  d.defer(d.items[0].id);
  while (!d.over) { for (const x of d.inbox) d.answer(x.id, x.req.best); d.tick(0.1); }
  const s = d.summary();
  assert.equal(s.endReason, 'time');
  assert.equal(s.backlog.length, 1);
  assert.equal(s.backlogPenalty, RULES.backlogPenalty);
  assert.equal(s.score, s.decisionPoints + s.eventPoints + s.bonus - RULES.backlogPenalty);
});

test('Ereignisse: Quartalsbericht und Stichprobe je einmal, zur richtigen Zeit', () => {
  const d = open();
  assert.equal(d.takeEvent(), null);
  d.elapsed = RULES.quarterAt + 0.1;
  const q = d.takeEvent();
  assert.equal(q.type, 'quarter');
  assert.equal(q.passed, true);
  assert.equal(d.takeEvent(), null);
  d.elapsed = RULES.auditAt + 0.1;
  d.compliance = 30;
  const a = d.takeEvent();
  assert.equal(a.type, 'audit');
  assert.equal(a.passed, false);
  assert.equal(d.eventPoints, RULES.quarterPoints);
  assert.equal(d.takeEvent(), null);
});

test('URL-Parameter', () => {
  const p = parseParams('?seed=5&time=30&end=1&fast=1&kiosk=1');
  assert.deepEqual(p, { seed: 5, time: 30, end: true, fast: true, kiosk: true });
  assert.deepEqual(parseParams(''), { seed: null, time: null, end: false, fast: false, kiosk: false });
  assert.equal(parseParams('?time=-3').time, null);
});

// Simulation: Punktespanne verschiedener Spielertypen – Grundlage für die Ränge.
// handle = Sekunden je Anfrage (Programm öffnen, lesen, entscheiden); bearbeitet wird immer die dringendste Anfrage.
function simulate(acc, handle, seed) {
  const rng = createRng(seed);
  const d = new Desk(requests, createRng(seed + 1000));
  let busy = 0;
  let target = null;
  const dt = 0.1;
  while (!d.over) {
    d.tick(dt);
    if (d.over) break;
    d.takeEvent();
    if (target && !d.find(target)) { target = null; }
    if (!target && d.items.length) {
      const it = d.items.slice().sort((a, b) => a.left - b.left)[0];
      target = it.id;
      busy = handle * (0.7 + rng() * 0.6);
    }
    if (target) {
      busy -= dt;
      if (busy <= 0) {
        const it = d.find(target);
        const right = rng() < acc;
        d.answer(it.id, right ? it.req.best : rng.pick(['F', 'A', 'V'].filter((c) => c !== it.req.best)));
        target = null;
      }
    }
  }
  return d.summary();
}

test('Simulation: Ränge passen zur Punktespanne', () => {
  const types = [['Neuling', 0.45, 7], ['Durchschnitt', 0.65, 5.5], ['gut', 0.8, 4.5], ['sehr gut', 0.9, 3.5], ['Experte', 0.97, 2.8]];
  const med = [];
  for (const [name, acc, handle] of types) {
    const runs = Array.from({ length: 400 }, (_, i) => simulate(acc, handle, i + 1));
    const scores = runs.map((r) => r.score).sort((a, b) => a - b);
    const m = scores[scores.length >> 1];
    med.push(m);
    const early = runs.filter((r) => r.endReason !== 'time').length / runs.length;
    const n = runs.reduce((a, r) => a + r.answered, 0) / runs.length;
    const to = runs.reduce((a, r) => a + r.log.filter((l) => l.verdict === 'timeout').length, 0) / runs.length;
    console.log(`${name.padEnd(13)} Median ${String(m).padStart(6)}  (10 %: ${scores[40]}, 90 %: ${scores[360]})  Anfragen ${n.toFixed(1)}  verpasst ${to.toFixed(1)}  vorzeitig beendet ${(early * 100).toFixed(0)} %`);
  }
  for (let i = 1; i < med.length; i++) assert.ok(med[i] > med[i - 1], 'bessere Spieler:innen holen mehr Punkte');
  assert.ok(med[0] < RANKS[2][0], 'Neuling bleibt unter dem dritten Rang');
  assert.ok(med[4] >= RANKS[RANKS.length - 2][0], 'Experte erreicht mindestens den zweithöchsten Rang');
});
