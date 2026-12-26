/*
 * Lässt Stufen gegeneinander spielen und misst Siege und Punkte.
 * Aufruf: node tools/arena.js [Partien] [Gegnerstufe] [höchste geprüfte Stufe]
 */
"use strict";
const { Worker, isMainThread, workerData, parentPort } = require("node:worker_threads");
const BG = require("../js/engine.js");
const d6 = () => 1 + Math.floor(Math.random() * 6);

if (isMainThread) {
  const games = Number(process.argv[2] || 400);
  const rival = Number(process.argv[3] || 8);
  const queue = BG.LEVELS.map((_, i) => i + 1).filter((l) => l !== rival);
  const run = () => {
    const level = queue.pop();
    if (!level || (process.argv[4] && level > Number(process.argv[4]))) return level && run();
    new Worker(__filename, { workerData: { games, rival, level } }).on("message", (m) => { console.log(m); run(); });
  };
  for (let i = 0; i < 6; i++) run();
} else {
  const { games, rival, level } = workerData;
  const net = BG.unpackNet(require("../js/weights.js"));
  let wins = 0, points = 0, time = 0, moves = 0, slowest = 0;
  for (let g = 0; g < games; g++) {
    let b = BG.startBoard(), side = g % 2, r;
    while ((r = BG.result(b)) === 0) {
      const t = performance.now();
      b = BG.flip(BG.choosePlay(net, b, d6(), d6(), BG.LEVELS[(side ? rival : level) - 1]).board);
      if (!side) { const dt = performance.now() - t; time += dt; moves++; slowest = Math.max(slowest, dt); }
      side = 1 - side;
    }
    const own = side ? -r : r;
    points += own;
    if (own > 0) wins++;
  }
  parentPort.postMessage(`Stufe ${level} gegen ${rival}: ${(100 * wins / games).toFixed(1)} % Siege, ` +
    `${(points / games).toFixed(3)} Punkte/Partie, ${(time / moves).toFixed(1)} ms/Zug, höchstens ${slowest.toFixed(0)} ms`);
}
