/*
 * Backgammon-Regelwerk und Computergegner.
 * Läuft ohne Abhängigkeiten im Browser, im Web Worker und in Node.
 *
 * Brett: Int8Array(26), immer aus Sicht des Spielers am Zug.
 *   1..24 = Felder, eigene Steine positiv, gegnerische negativ.
 *   Eigene Steine ziehen von 24 nach 1, das eigene Heimfeld ist 1..6.
 *   25 = eigene Bar (positiv), 0 = gegnerische Bar (negativ).
 *   Ausgewürfelte Steine sind die Differenz zu 15.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BG = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const BAR = 25;
  const OPP_BAR = 0;
  /** Hausregel: höchstens so viele eigene Steine auf einem Feld. */
  const MAX_STACK = 5;

  // ---------------------------------------------------------------- Brett

  function startBoard() {
    const b = new Int8Array(26);
    b[24] = 2; b[13] = 5; b[8] = 3; b[6] = 5;
    b[1] = -2; b[12] = -5; b[17] = -3; b[19] = -5;
    return b;
  }

  /** Dasselbe Brett aus Sicht des anderen Spielers. */
  function flip(b, out = new Int8Array(26)) {
    for (let i = 0; i < 26; i++) out[i] = -b[25 - i];
    return out;
  }

  function borneOff(b) {
    let n = 15;
    for (let i = 1; i < 26; i++) if (b[i] > 0) n -= b[i];
    return n;
  }

  function oppBorneOff(b) {
    let n = 15;
    for (let i = 0; i < 25; i++) if (b[i] < 0) n += b[i];
    return n;
  }

  function pips(b) {
    let n = 0;
    for (let i = 1; i < 26; i++) if (b[i] > 0) n += b[i] * i;
    return n;
  }

  /**
   * Punkte, die der Spieler am Zug für ein beendetes Spiel bekommt:
   * 0 = läuft noch, 1 = einfach, 2 = Gammon, 3 = Backgammon, negativ = verloren.
   */
  function result(b) {
    if (borneOff(b) === 15) {
      if (oppBorneOff(b) > 0) return 1;
      for (let i = 0; i <= 6; i++) if (b[i] < 0) return 3;
      return 2;
    }
    if (oppBorneOff(b) === 15) {
      if (borneOff(b) > 0) return -1;
      for (let i = 19; i <= 25; i++) if (b[i] > 0) return -3;
      return -2;
    }
    return 0;
  }

  // ---------------------------------------------------------------- Züge

  function highest(b) {
    for (let i = 25; i > 0; i--) if (b[i] > 0) return i;
    return 0;
  }

  /** Darf ein Stein von `from` um `die` Felder ziehen? `high` = hinterster eigener Stein. */
  function canStep(b, from, die, high) {
    if (b[from] <= 0) return false;
    if (high === BAR && from !== BAR) return false;
    const to = from - die;
    if (to > 0) return b[to] >= -1 && b[to] < MAX_STACK;
    return high <= 6 && (to === 0 || from === high);
  }

  /** Zieht auf dem Brett selbst. Liefert true, wenn geschlagen wurde. */
  function applyStep(b, from, die) {
    b[from]--;
    const to = from - die;
    if (to <= 0) return false;
    if (b[to] === -1) {
      b[to] = 1;
      b[OPP_BAR]--;
      return true;
    }
    b[to]++;
    return false;
  }

  function undoStep(b, from, die, hit) {
    b[from]++;
    const to = from - die;
    if (to <= 0) return;
    if (hit) { b[to] = -1; b[OPP_BAR]++; }
    else b[to]--;
  }

  /** Wie viele der Würfel lassen sich höchstens noch setzen? */
  function maxUsable(b, dice) {
    if (dice.length === 0) return 0;
    const high = highest(b);
    let best = 0;
    for (let k = 0; k < dice.length; k++) {
      const die = dice[k];
      if (k > 0 && die === dice[k - 1]) continue;
      const rest = dice.slice(0, k).concat(dice.slice(k + 1));
      for (let from = high; from > 0; from--) {
        if (!canStep(b, from, die, high)) continue;
        const hit = applyStep(b, from, die);
        const n = 1 + maxUsable(b, rest);
        undoStep(b, from, die, hit);
        if (n > best) best = n;
        if (best === dice.length) return best;
      }
    }
    return best;
  }

  /**
   * Alle erlaubten nächsten Einzelschritte. Beachtet: So viele Würfel wie möglich
   * setzen; geht nur einer von zweien, dann muss es der höhere sein.
   */
  function legalSteps(board, dice) {
    const b = Int8Array.from(board);
    const high = highest(b);
    let best = 0;
    let steps = [];
    for (let k = 0; k < dice.length; k++) {
      const die = dice[k];
      if (dice.indexOf(die) !== k) continue;
      const rest = dice.slice(0, k).concat(dice.slice(k + 1));
      for (let from = high; from > 0; from--) {
        if (!canStep(b, from, die, high)) continue;
        const hit = applyStep(b, from, die);
        const n = 1 + maxUsable(b, rest);
        undoStep(b, from, die, hit);
        if (n > best) { best = n; steps = []; }
        if (n === best) steps.push({ from, to: Math.max(0, from - die), die, hit });
      }
    }
    if (best === 1 && dice.length === 2 && dice[0] !== dice[1]) {
      const larger = Math.max(dice[0], dice[1]);
      if (steps.some((s) => s.die === larger)) steps = steps.filter((s) => s.die === larger);
    }
    return steps;
  }

  function diceFor(d1, d2) {
    return d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
  }

  // Zufallstabelle zum Erkennen gleicher Endstellungen. Summen bleiben unter 2^53.
  const HASH = (() => {
    let s = 0x2545f491;
    const next = () => {
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      return s >>> 0;
    };
    const t = new Float64Array(26 * 31);
    for (let i = 0; i < t.length; i++) t[i] = (next() & 0xffff) * 4294967296 + next();
    return t;
  })();

  function hashOf(b) {
    let h = 0;
    for (let i = 0; i < 26; i++) h += HASH[i * 31 + b[i] + 15];
    return h;
  }

  /**
   * Alle vollständigen Züge für einen Wurf, jede Endstellung nur einmal.
   * Liefert [{ board, steps: [{from, to, die, hit}] }]; ohne Zugmöglichkeit genau
   * einen Eintrag ohne Schritte.
   */
  function generatePlays(board, d1, d2) {
    const b = Int8Array.from(board);
    let plays = [];
    let bestLen = 0;
    const seen = new Set();
    const stack = [];
    // Beim Pasch führen viele Reihenfolgen zur selben Zwischenstellung.
    const visited = [null, null, new Set(), new Set()];

    function record() {
      const len = stack.length;
      if (len < bestLen) return;
      if (len > bestLen) { bestLen = len; plays = []; seen.clear(); }
      const h = hashOf(b);
      if (seen.has(h)) return;
      seen.add(h);
      plays.push({ board: Int8Array.from(b), steps: stack.slice() });
    }

    function walk(order, depth) {
      if (d1 === d2 && depth > 1 && depth < 4) {
        const h = hashOf(b);
        if (visited[depth].has(h)) return;
        visited[depth].add(h);
      }
      let moved = false;
      if (depth < order.length) {
        const die = order[depth];
        const high = highest(b);
        for (let from = high; from > 0; from--) {
          if (!canStep(b, from, die, high)) continue;
          moved = true;
          const hit = applyStep(b, from, die);
          stack.push({ from, to: Math.max(0, from - die), die, hit });
          walk(order, depth + 1);
          stack.pop();
          undoStep(b, from, die, hit);
        }
      }
      if (!moved) record();
    }

    if (d1 === d2) {
      walk([d1, d1, d1, d1], 0);
    } else {
      const hi = Math.max(d1, d2);
      const lo = Math.min(d1, d2);
      walk([hi, lo], 0);
      walk([lo, hi], 0);
      if (bestLen === 1) {
        const larger = plays.filter((p) => p.steps[0].die === hi);
        if (larger.length) plays = larger;
      }
    }
    return plays;
  }

  // ---------------------------------------------------------------- Neuronales Netz

  /*
   * Bewertet eine Stellung aus Sicht des Spielers, der gleich würfelt.
   * Ausgänge: Gewinn, Gewinn mit Gammon, Verlust mit Gammon.
   * Gelernt durch Spielen gegen sich selbst (tools/train.js).
   */
  const INPUTS = 200;
  const OUTPUTS = 3;
  const activeIdx = new Int32Array(INPUTS);
  const activeVal = new Float32Array(INPUTS);

  /** Schreibt die von null verschiedenen Eingänge, liefert ihre Anzahl. */
  function encode(b) {
    let n = 0;
    let own = 0, opp = 0, ownPips = 0, oppPips = 0, back = 0, oppBack = 25;
    const put = (i, v) => { activeIdx[n] = i; activeVal[n++] = v; };
    for (let i = 1; i <= 24; i++) {
      const c = b[i];
      if (c === 0) continue;
      const a = c > 0 ? c : -c;
      const base = c > 0 ? (i - 1) * 4 : 96 + (24 - i) * 4;
      if (a === 1) put(base, 1);
      else {
        put(base + 1, 1);
        if (a >= 3) put(base + 2, 1);
        if (a > 3) put(base + 3, (a - 3) / 2);
      }
      if (c > 0) { own += a; ownPips += a * i; back = i; }
      else { opp += a; oppPips += a * (25 - i); if (i < oppBack) oppBack = i; }
    }
    if (b[25] > 0) { put(192, b[25] / 2); own += b[25]; ownPips += 25 * b[25]; back = 25; }
    if (b[0] < 0) { put(193, -b[0] / 2); opp -= b[0]; oppPips -= 25 * b[0]; oppBack = 0; }
    if (own < 15) put(194, (15 - own) / 15);
    if (opp < 15) put(195, (15 - opp) / 15);
    put(196, ownPips / 167);
    put(197, oppPips / 167);
    if (back > oppBack) put(198, 1);
    put(199, 1);
    return n;
  }

  class Net {
    constructor(hidden, weights) {
      this.hidden = hidden;
      this.w1 = weights.subarray(0, INPUTS * hidden);
      this.w2 = weights.subarray(INPUTS * hidden, Net.size(hidden));
      this.sum = new Float32Array(hidden);
      this.h = new Float32Array(hidden + 1);
      this.h[hidden] = 1;
      this.out = new Float64Array(OUTPUTS);
      this.active = 0;
    }

    static size(hidden) {
      return INPUTS * hidden + (hidden + 1) * OUTPUTS;
    }

    forward(b) {
      const H = this.hidden, w1 = this.w1, w2 = this.w2, sum = this.sum, h = this.h;
      const n = encode(b);
      this.active = n;
      sum.fill(0);
      for (let k = 0; k < n; k++) {
        const v = activeVal[k];
        const o = activeIdx[k] * H;
        if (v === 1) for (let j = 0; j < H; j++) sum[j] += w1[o + j];
        else for (let j = 0; j < H; j++) sum[j] += v * w1[o + j];
      }
      for (let j = 0; j < H; j++) h[j] = sum[j] / (1 + Math.abs(sum[j]));
      for (let o = 0; o < OUTPUTS; o++) {
        const base = o * (H + 1);
        let s = 0;
        for (let j = 0; j <= H; j++) s += w2[base + j] * h[j];
        this.out[o] = 1 / (1 + Math.exp(-s));
      }
      return this.out;
    }

    /** Ein Lernschritt auf das Ziel [Gewinn, Gammon-Gewinn, Gammon-Verlust]. */
    train(b, target, rate) {
      this.forward(b);
      const H = this.hidden, w1 = this.w1, w2 = this.w2, sum = this.sum, h = this.h;
      const e = [0, 0, 0];
      for (let o = 0; o < OUTPUTS; o++) e[o] = rate * (target[o] - this.out[o]);
      const back = new Float32Array(H);
      for (let j = 0; j < H; j++) {
        const d = 1 / (1 + Math.abs(sum[j]));
        back[j] = d * d * (e[0] * w2[j] + e[1] * w2[H + 1 + j] + e[2] * w2[2 * (H + 1) + j]);
      }
      for (let o = 0; o < OUTPUTS; o++) {
        const base = o * (H + 1);
        for (let j = 0; j <= H; j++) w2[base + j] += e[o] * h[j];
      }
      for (let k = 0; k < this.active; k++) {
        const v = activeVal[k];
        const o = activeIdx[k] * H;
        for (let j = 0; j < H; j++) w1[o + j] += v * back[j];
      }
    }

    /** Erwartete Punkte des Spielers, der gleich würfelt. */
    equity(b) {
      const r = result(b);
      if (r !== 0) return r;
      const o = this.forward(b);
      return 2 * o[0] - 1 + o[1] - o[2];
    }
  }

  /** Liest die gepackten Gewichte aus weights.js (Int16, Base64). */
  function unpackNet(packed) {
    const bin = atob(packed.data);
    const view = new DataView(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) view.setUint8(i, bin.charCodeAt(i));
    const w = new Float32Array(bin.length / 2);
    for (let i = 0; i < w.length; i++) w[i] = view.getInt16(i * 2, true) * packed.scale;
    return new Net(packed.hidden, w);
  }

  // ---------------------------------------------------------------- Computergegner

  /** Alle 21 verschiedenen Würfe mit ihrer Häufigkeit (von 36). */
  const ROLLS = [];
  for (let a = 1; a <= 6; a++) for (let c = 1; c <= a; c++) ROLLS.push([a, c, a === c ? 1 : 2]);

  /**
   * Die zehn Stufen. noise = Streuung der Fehleinschätzung in Punkten,
   * depth = wie viele Würfe vorausgerechnet wird, width = wie viele Züge dabei.
   */
  const LEVELS = [
    { noise: 1.2, depth: 0, width: 0 },
    { noise: 0.6, depth: 0, width: 0 },
    { noise: 0.4, depth: 0, width: 0 },
    { noise: 0.29, depth: 0, width: 0 },
    { noise: 0.21, depth: 0, width: 0 },
    { noise: 0.14, depth: 0, width: 0 },
    { noise: 0.08, depth: 0, width: 0 },
    { noise: 0, depth: 0, width: 0 },
    { noise: 0, depth: 1, width: 8 },
    { noise: 0, depth: 2, width: 4 },
  ];

  function gauss() {
    return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  }

  /** Bester Wert, den der Spieler am Zug mit diesem Wurf erreicht. */
  function bestReply(net, b, d1, d2) {
    const other = new Int8Array(26);
    let best = Infinity, bestBoard = null;
    for (const p of generatePlays(b, d1, d2)) {
      const e = net.equity(flip(p.board, other));
      if (e < best) { best = e; bestBoard = p.board; }
    }
    return { equity: -best, board: bestBoard };
  }

  /** Erwartete Punkte des Spielers, der gleich würfelt, mit Vorausrechnen. */
  function deepEquity(net, b, depth) {
    const r = result(b);
    if (r !== 0) return r;
    if (depth === 0) return net.equity(b);
    let total = 0;
    for (const [d1, d2, weight] of ROLLS) {
      const reply = bestReply(net, b, d1, d2);
      total += weight * (depth === 1 ? reply.equity : -deepEquity(net, flip(reply.board), depth - 1));
    }
    return total / 36;
  }

  /** Wählt den Zug einer Stufe (Eintrag aus LEVELS). Liefert { board, steps }. */
  function choosePlay(net, board, d1, d2, level) {
    const plays = generatePlays(board, d1, d2);
    if (plays.length === 1) return plays[0];
    const rated = plays.map((play) => ({
      play,
      equity: -net.equity(flip(play.board)) + (level.noise ? level.noise * gauss() : 0),
    }));
    rated.sort((x, y) => y.equity - x.equity);
    if (level.depth === 0) return rated[0].play;
    // Nur Züge in Reichweite des besten lohnen das Nachrechnen.
    const top = rated.slice(0, level.width).filter((r) => r.equity > rated[0].equity - 0.25);
    if (top.length === 1) return top[0].play;
    for (const r of top) r.equity = -deepEquity(net, flip(r.play.board), level.depth);
    top.sort((x, y) => y.equity - x.equity);
    return top[0].play;
  }

  return {
    BAR, OPP_BAR, MAX_STACK, INPUTS, OUTPUTS, LEVELS, ROLLS, Net,
    startBoard, flip, borneOff, oppBorneOff, pips, result,
    canStep, applyStep, legalSteps, diceFor, generatePlays,
    unpackNet, deepEquity, choosePlay,
  };
});
