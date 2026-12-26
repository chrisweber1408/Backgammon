// Regeltests: node --test
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const BG = require("../js/engine.js");

const board = (o) => { const b = new Int8Array(26); for (const k in o) b[k] = o[k]; return b; };
const key = (b) => Array.from(b).join(",");
const d6 = () => 1 + Math.floor(Math.random() * 6);

/** Unabhängige, langsame Referenz: alle Reihenfolgen durchprobieren. */
function reference(b, dice) {
  const all = [];
  (function rec(cur, rest, used) {
    let any = false;
    const onBar = cur[25] > 0;
    let far = 0;
    for (let i = 1; i <= 25; i++) if (cur[i] > 0) far = i;
    rest.forEach((d, k) => {
      for (let f = 1; f <= 25; f++) {
        if (cur[f] <= 0 || (onBar && f !== 25)) continue;
        const t = f - d;
        const n = Int8Array.from(cur);
        n[f]--;
        if (t >= 1) {
          if (cur[t] < -1 || cur[t] >= 5) continue;
          if (cur[t] === -1) { n[t] = 1; n[0]--; } else n[t]++;
        } else {
          if (far > 6) continue;
          if (t < 0 && f !== far) continue;
        }
        any = true;
        rec(n, rest.filter((_, j) => j !== k), used.concat(d));
      }
    });
    if (!any) all.push({ k: key(cur), used });
  })(b, dice, []);
  const len = all.reduce((m, x) => Math.max(m, x.used.length), 0);
  let out = all.filter((x) => x.used.length === len);
  if (len === 1 && dice.length === 2) {
    const hi = Math.max(...out.map((x) => x.used[0]));
    out = out.filter((x) => x.used[0] === hi);
  }
  return [...new Set(out.map((x) => x.k))].sort();
}

/** Alle Endstellungen, die man in der Oberfläche Schritt für Schritt erreichen kann. */
function viaSteps(b, dice) {
  const out = new Set();
  const seen = new Set();
  (function rec(cur, rest) {
    const id = key(cur) + "|" + rest;
    if (seen.has(id)) return;
    seen.add(id);
    const steps = BG.legalSteps(cur, rest);
    if (!steps.length) { out.add(key(cur)); return; }
    for (const s of steps) {
      const n = Int8Array.from(cur);
      BG.applyStep(n, s.from, s.die);
      const r = rest.slice();
      r.splice(r.indexOf(s.die), 1);
      rec(n, r);
    }
  })(b, dice);
  return [...out].sort();
}

test("Startstellung: 167 Augen je Seite, gespiegelt gleich", () => {
  const b = BG.startBoard();
  assert.equal(BG.pips(b), 167);
  assert.equal(key(BG.flip(b)), key(b));
});

test("Zuggenerator und Einzelschritte stimmen in Zufallspartien mit der Referenz überein", () => {
  let positions = 0;
  for (let g = 0; g < 60; g++) {
    let b = BG.startBoard();
    while (BG.result(b) === 0) {
      const x = d6(), y = d6();
      const plays = BG.generatePlays(b, x, y);
      const got = plays.map((p) => key(p.board)).sort();
      if (x !== y || positions % 5 === 0) {
        assert.deepEqual(got, reference(b, BG.diceFor(x, y)), `${key(b)} ${x}${y}`);
      }
      assert.deepEqual(viaSteps(b, BG.diceFor(x, y)), got, `${key(b)} ${x}${y}`);
      const p = plays[Math.floor(Math.random() * plays.length)];
      for (const side of [p.board, BG.flip(p.board)]) {
        const n = side.reduce((s, c) => s + Math.max(0, c), 0);
        assert.equal(n + BG.borneOff(side), 15);
      }
      b = BG.flip(p.board);
      positions++;
    }
  }
  assert.ok(positions > 1000);
});

test("Von der Bar muss zuerst eingesetzt werden", () => {
  const b = board({ 25: 1, 6: 5, 24: -2, 19: -5 });
  assert.ok(BG.legalSteps(b, [3, 2]).every((s) => s.from === 25));
  assert.equal(BG.legalSteps(b, [6, 1]).length, 0);
});

test("Geht nur ein Würfel, muss es der höhere sein", () => {
  const b = board({ 24: 1, 13: -2 });
  const steps = BG.legalSteps(b, [6, 5]);
  assert.deepEqual(steps.map((s) => s.die), [6]);
});

test("Höchstens fünf Steine auf einem Feld", () => {
  const b = BG.startBoard();
  assert.ok(!BG.legalSteps(b, [2, 1]).some((s) => s.to === 6 || s.to === 13));
  // Beim Pasch darf erst Platz gemacht und dann nachgerückt werden.
  const full = board({ 8: 1, 6: 5, 24: -2 });
  assert.ok(BG.generatePlays(full, 2, 2).some((p) => p.board[8] === 0 && p.board[6] <= 5));
  assert.ok(BG.generatePlays(full, 2, 2).every((p) => p.board.every((c) => c <= 5)));
});

test("Auswürfeln: hoher Wurf nimmt den hintersten Stein", () => {
  const b = board({ 4: 1, 2: 2, 24: -2 });
  assert.ok(BG.legalSteps(b, [6]).every((s) => s.from === 4));
  assert.equal(BG.legalSteps(board({ 7: 1, 2: 2 }), [2]).filter((s) => s.from === 2).length, 0);
});

test("Einfach, Gammon und Backgammon", () => {
  assert.equal(BG.result(board({ 24: -14 })), 1);
  assert.equal(BG.result(board({ 12: -15 })), 2);
  assert.equal(BG.result(board({ 12: -14, 3: -1 })), 3);
  assert.equal(BG.result(board({ 12: -14, 0: -1 })), 3);
  assert.equal(BG.result(BG.flip(board({ 12: -15 }))), -2);
  assert.equal(BG.result(BG.startBoard()), 0);
});
