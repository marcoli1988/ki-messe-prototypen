// Headless-Tests der Spiel-Logik (Node ≥ 22.18 / 24: TypeScript-Dateien werden direkt geladen).
// Start: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateCards } from '../src/data/validate.ts';
import { Deck, WARMUP, targetDifficulty } from '../src/game/deck.ts';
import { createRng } from '../src/game/rng.ts';
import { GameSession } from '../src/game/session.ts';
import { comboMultiplier, pointsFor, timeDeltaFor } from '../src/game/scoring.ts';
import { RULES } from '../src/game/config.ts';
import { parseParams } from '../src/game/params.ts';

const raw = JSON.parse(readFileSync(new URL('../src/data/cards.json', import.meta.url), 'utf8'));
const { cards, errors, warnings } = validateCards(raw);
const SPECIAL = ['rush', 'boss', 'trick', 'gold'];

const wrongFor = (c) => (c.type === 'risk' ? (c.answer === 'minimal' ? 'verboten' : 'minimal') : c.answer === 'hilfe' ? 'haftung' : 'hilfe');
const wavedFor = (c) => (c.type === 'risk' ? wrongFor(c) : 'hilfe');

test('Kartendatei ist gültig und groß genug', () => {
  assert.deepEqual(errors, []);
  if (warnings.length) console.log('Warnungen:\n' + warnings.join('\n'));
  assert.ok(cards.length >= 60, `nur ${cards.length} Karten`);
  for (const t of ['standard', 'risk', 'rush', 'boss', 'trick', 'gold']) assert.ok(cards.some((c) => c.type === t), `Typ ${t} fehlt`);
  for (const k of ['k1', 'k2', 'k3', 'k4', 'k5', 'k6']) assert.ok(cards.filter((c) => c.chapter === k).length >= 5, `Kapitel ${k} zu klein`);
  assert.ok(cards.filter((c) => c.consequenceText).length >= 6, 'mind. 6 Konsequenz-Karten');
  for (const c of cards) assert.ok(c.explain.length <= 140, `${c.id}: explain zu lang (${c.explain.length})`);
});

test('Validierung erkennt fehlerhafte Karten', () => {
  const r = validateCards({ cards: [
    { id: 'a', type: 'risk', chapter: 'k3', difficulty: 1, text: 'x', explain: 'y', answer: 'hilfe' },
    { id: 'a', type: 'trick', chapter: 'k9', difficulty: 5, text: '', explain: 'y', answer: 'haftung' },
  ] });
  assert.equal(r.cards.length, 0);
  assert.equal(r.errors.length, 2);
});

test('Deck: deterministisch mit Seed', () => {
  const a = new Deck(cards, createRng(123));
  const b = new Deck(cards, createRng(123));
  const sa = Array.from({ length: 40 }, () => a.draw().id);
  const sb = Array.from({ length: 40 }, () => b.draw().id);
  assert.deepEqual(sa, sb);
  const c = new Deck(cards, createRng(124));
  assert.notDeepEqual(sa, Array.from({ length: 40 }, () => c.draw().id));
});

test('Deck: Einstieg leicht, Risiko erst später, keine Sonderkarten direkt nacheinander, keine Wiederholung', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const d = new Deck(cards, createRng(seed));
    const seq = Array.from({ length: 60 }, () => d.draw());
    seq.slice(0, WARMUP).forEach((c) => { assert.equal(c.type, 'standard'); assert.equal(c.difficulty, 1); });
    seq.slice(0, 10).forEach((c) => assert.ok(c.type !== 'risk' && c.type !== 'trick', `seed ${seed}: ${c.type} zu früh`));
    for (let i = 1; i < seq.length; i++) {
      assert.ok(!(SPECIAL.includes(seq[i].type) && SPECIAL.includes(seq[i - 1].type)), `seed ${seed}: ${seq[i - 1].type} → ${seq[i].type} an Pos. ${i}`);
    }
    const ids = seq.map((c) => c.id);
    const first50 = ids.slice(0, 50);
    assert.equal(new Set(first50).size, first50.length, `seed ${seed}: Wiederholung innerhalb der ersten 50`);
    // Paar folgt direkt
    const p = ids.indexOf('k3-pair-newsletter');
    if (p >= 0 && p < 59) assert.equal(ids[p + 1], 'k3-pair-bewerbung');
    assert.ok(!ids.includes('k3-pair-bewerbung') || p >= 0, 'Folgekarte ohne Paar-Start');
  }
});

test('Deck: Schwierigkeit steigt im Mittel', () => {
  let early = 0, late = 0, n = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const d = new Deck(cards, createRng(seed));
    const seq = Array.from({ length: 36 }, () => d.draw());
    early += seq.slice(0, 10).reduce((a, c) => a + c.difficulty, 0) / 10;
    late += seq.slice(20, 36).reduce((a, c) => a + c.difficulty, 0) / 16;
    n++;
  }
  assert.ok(late / n > early / n + 0.4, `früh ${(early / n).toFixed(2)} / spät ${(late / n).toFixed(2)}`);
  assert.ok(targetDifficulty(0) === 1 && targetDifficulty(100) <= 3);
});

test('Deck: Pool-Ende füllt nach, ?type erzwingt Typ', () => {
  const d = new Deck(cards, createRng(5));
  for (let i = 0; i < cards.length * 3; i++) assert.ok(d.draw());
  for (const t of ['boss', 'rush', 'trick', 'gold', 'risk']) {
    const f = new Deck(cards, createRng(9), { forceType: t });
    const seq = Array.from({ length: 30 }, () => f.draw());
    assert.equal(seq[0].type, t);
    const share = seq.filter((c) => c.type === t).length;
    assert.ok(share >= (t === 'gold' ? 3 : 4), `${t} zu selten (${share})`);
  }
});

test('Scoring: Combo bis ×4, Flow ×2, Gold ×3', () => {
  assert.equal(comboMultiplier(0), 1);
  assert.equal(comboMultiplier(3), 2);
  assert.equal(comboMultiplier(9), 4);
  assert.equal(comboMultiplier(50), 4);
  const std = cards.find((c) => c.type === 'standard' && c.difficulty === 1);
  const gold = cards.find((c) => c.type === 'gold' && c.difficulty === 1);
  assert.equal(pointsFor(std, 1, false), 100);
  assert.equal(pointsFor(std, 3, true), 400);
  assert.equal(pointsFor(gold, 1, false), 300);
  assert.equal(timeDeltaFor(gold, true), RULES.timeCorrectGold);
  assert.equal(timeDeltaFor(std, false), RULES.timeWrong);
});

test('Session Klassik: Zeit verdienen, Fehler kosten Zeit, Flow an/aus', () => {
  const s = new GameSession(cards, { mode: 'classic', seed: 42 });
  assert.equal(s.timeLeft, RULES.startTime);
  let flowStartedAt = -1;
  for (let i = 0; i < 6; i++) {
    const a = s.next();
    assert.equal(a.kind, 'card');
    const t0 = s.timeLeft;
    const r = s.answer(a.card.answer);
    assert.ok(r.correct);
    assert.equal(s.timeLeft, t0 + timeDeltaFor(a.card, true));
    assert.equal(s.answer(a.card.answer), null, 'doppeltes Entscheiden muss geblockt sein');
    if (r.flowStarted) flowStartedAt = i;
  }
  assert.equal(flowStartedAt, RULES.flowAt - 1);
  assert.ok(s.flow);
  s.tick(2);
  assert.ok(Math.abs(s.flowTime - 2) < 1e-9);
  const a = s.next();
  const t0 = s.timeLeft;
  const r = s.answer(wrongFor(a.card));
  assert.equal(r.correct, false);
  assert.ok(r.flowBroken);
  assert.equal(s.flow, false);
  assert.equal(s.streak, 0);
  assert.equal(s.timeLeft, t0 + RULES.timeWrong);
});

test('Session Klassik: Zeit läuft ab → Ende; Höchstdauer greift', () => {
  const s = new GameSession(cards, { mode: 'classic', seed: 1 });
  s.next();
  const r = s.tick(RULES.startTime + 1);
  assert.ok(r.ended);
  assert.equal(s.endReason, 'time');
  assert.throws(() => s.next());
  assert.equal(s.answer('hilfe'), null);

  const capped = new GameSession(cards, { mode: 'classic', seed: 1, startTime: 999 });
  assert.equal(capped.maxDuration, 999);
  const c2 = new GameSession(cards, { mode: 'classic', seed: 1 });
  // Sehr gute Spieler:innen: Zeit wächst, aber nach 150 s ist Schluss
  for (let i = 0; i < 400 && !c2.ended; i++) {
    const a = c2.next();
    if (a.kind === 'card') c2.answer(a.card.answer); else c2.acknowledge();
    c2.tick(0.5);
  }
  assert.ok(c2.ended);
  assert.equal(c2.endReason, 'cap');
  assert.ok(c2.elapsed <= RULES.maxDuration + 0.5);
});

test('Session: Eilkarte läuft ab = falsch', () => {
  const s = new GameSession(cards, { mode: 'classic', seed: 3, forceType: 'rush' });
  const a = s.next();
  assert.equal(a.card.type, 'rush');
  assert.equal(a.rushTotal, RULES.rushLimit + RULES.rushFirstBonus);
  let res = null;
  for (let i = 0; i < 100 && !res; i++) res = s.tick(0.1).rushTimeout;
  assert.ok(res);
  assert.equal(res.correct, false);
  assert.equal(res.choice, null);
  assert.equal(s.answer(a.card.answer), null);
});

test('Session: Konsequenz kommt 4–8 Karten später, kostet 5 s, landet in Haftungsfällen', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const s = new GameSession(cards, { mode: 'classic', seed, startTime: 999 });
    let failedAt = -1, seenAt = -1, cardIdx = 0;
    for (let i = 0; i < 60 && seenAt < 0; i++) {
      const a = s.next();
      if (a.kind === 'consequence') {
        seenAt = cardIdx;
        const t0 = s.timeLeft;
        const r = s.acknowledge();
        assert.equal(r.timeDelta, RULES.timeConsequence);
        assert.equal(s.timeLeft, t0 - 5);
        assert.equal(s.acknowledge(), null);
        break;
      }
      cardIdx++;
      if (failedAt < 0 && a.card.consequenceText) {
        const r = s.answer(wavedFor(a.card));
        assert.ok(r.consequenceScheduled);
        failedAt = cardIdx;
      } else s.answer(a.card.answer);
    }
    if (failedAt < 0) continue;
    assert.ok(seenAt >= 0, `seed ${seed}: keine Konsequenz`);
    const gap = seenAt - failedAt;
    assert.ok(gap >= RULES.consequenceMin && gap <= RULES.consequenceMax, `seed ${seed}: Abstand ${gap}`);
    assert.equal(s.summary().liabilities.length, 1);
  }
});

test('Session: richtige „Haftung“-Antwort löst keine Konsequenz aus; ?type=consequence erzwingt eine', () => {
  const s = new GameSession(cards, { mode: 'classic', seed: 7, startTime: 999 });
  for (let i = 0; i < 30; i++) {
    const a = s.next();
    assert.equal(a.kind, 'card');
    s.answer(a.card.answer);
  }
  assert.equal(s.pending.length, 0);
  const f = new GameSession(cards, { mode: 'classic', seed: 7, forceType: 'consequence' });
  assert.equal(f.next().kind, 'card');
  f.answer(f.current.card.answer);
  assert.equal(f.next().kind, 'consequence');
});

test('Sudden Death: 3 Abmahnungen = Ende, keine Zeitabzüge', () => {
  const s = new GameSession(cards, { mode: 'sudden', seed: 11 });
  const t0 = s.timeLeft;
  for (let i = 0; i < 3; i++) {
    const a = s.next();
    const r = s.answer(wrongFor(a.card));
    assert.equal(r.timeDelta, 0);
    assert.equal(r.strikes, i + 1);
    assert.equal(r.ended, i === 2);
  }
  assert.equal(s.endReason, 'strikes');
  s.tick(10);
  assert.equal(s.timeLeft, t0);
});

test('Joker: genau einmal, kostet 5 s, liefert Hinweis', () => {
  const s = new GameSession(cards, { mode: 'classic', seed: 2 });
  s.next();
  const t0 = s.timeLeft;
  const j = s.useJoker();
  assert.ok(j && j.hint.length > 3);
  assert.equal(s.timeLeft, t0 - 5);
  assert.equal(s.useJoker(), null);
});

test('Nochmal: neue Session startet sauber', () => {
  const a = new GameSession(cards, { mode: 'classic', seed: 5 });
  a.next(); a.answer('hilfe'); a.tick(3);
  const b = new GameSession(cards, { mode: 'classic', seed: 5 });
  assert.equal(b.score, 0); assert.equal(b.elapsed, 0); assert.equal(b.timeLeft, RULES.startTime); assert.equal(b.mistakes.length, 0);
});

test('URL-Parameter', () => {
  const p = parseParams('?seed=123&mode=sudden&type=boss&time=999&end=1&fast=1&kiosk=1');
  assert.deepEqual(p, { seed: 123, mode: 'sudden', forceType: 'boss', time: 999, end: true, fast: true, kiosk: true });
  const q = parseParams('?type=quatsch&time=-3');
  assert.equal(q.forceType, null); assert.equal(q.time, null); assert.equal(q.mode, null);
});
