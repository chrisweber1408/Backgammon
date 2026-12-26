/*
 * Trainiert das Netz durch Spielen gegen sich selbst (TD-Lernen).
 * Aufruf: node tools/train.js [Partien] [Kerne]   -> schreibt js/weights.js
 */
"use strict";
const { Worker, isMainThread, workerData, parentPort } = require("node:worker_threads");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const BG = require("../js/engine.js");

const HIDDEN = 80;
const d6 = () => 1 + Math.floor(Math.random() * 6);

if (isMainThread) {
  const games = Number(process.argv[2] || 400000);
  const cores = Number(process.argv[3] || Math.max(1, os.cpus().length - 2));
  const shared = new SharedArrayBuffer(BG.Net.size(HIDDEN) * 4);
  const counter = new SharedArrayBuffer(4);
  const w = new Float32Array(shared);
  for (let i = 0; i < w.length; i++) w[i] = (Math.random() - 0.5) * 0.2;
  const save = () => {
    const snap = Float32Array.from(w); // die Threads lernen beim Speichern weiter
    let max = 0;
    for (const x of snap) max = Math.max(max, Math.abs(x));
    if (!Number.isFinite(max)) throw new Error("Gewichte sind entgleist");
    const scale = max / 32767;
    const buf = Buffer.alloc(w.length * 2);
    snap.forEach((x, i) => buf.writeInt16LE(Math.round(x / scale), i * 2));
    const packed = { hidden: HIDDEN, scale, data: buf.toString("base64") };
    fs.writeFileSync(path.join(__dirname, "../js/weights.js"),
      "// Erzeugt von tools/train.js, nicht von Hand bearbeiten.\n" +
      "(typeof self !== \"undefined\" ? self : globalThis).BG_WEIGHTS = " + JSON.stringify(packed) + ";\n" +
      "if (typeof module === \"object\") module.exports = globalThis.BG_WEIGHTS;\n");
  };
  const start = Date.now();
  let running = cores;
  for (let i = 0; i < cores; i++) {
    const worker = new Worker(__filename, { workerData: { shared, counter, games } });
    worker.on("error", (e) => { throw e; });
    worker.on("exit", () => { if (--running === 0) { save(); clearInterval(timer); console.log("fertig"); } });
  }
  const timer = setInterval(() => {
    save();
    console.log(`${Atomics.load(new Int32Array(counter), 0)} Partien, ${Math.round((Date.now() - start) / 1000)} s`);
  }, 30000);
} else {
  const { shared, counter, games } = workerData;
  const net = new BG.Net(HIDDEN, new Float32Array(shared));
  const count = new Int32Array(counter);
  let g;
  while ((g = Atomics.add(count, 0, 1)) < games) {
    const progress = g / games;
    const rate = 0.1 * Math.pow(0.02, progress);
    const lambda = progress < 0.1 ? 0.7 : 0.3;
    // Partie spielen; jede Stellung aus Sicht dessen, der gleich würfelt.
    const history = [];
    let b = BG.startBoard();
    let r = 0;
    while ((r = BG.result(b)) === 0) {
      history.push(b);
      let best = Infinity, next = null;
      for (const p of BG.generatePlays(b, d6(), d6())) {
        const f = BG.flip(p.board);
        const e = net.equity(f);
        if (e < best) { best = e; next = f; }
      }
      b = next;
    }
    // Rückwärts lernen: Ziel = Mischung aus nächster Schätzung und späterem Verlauf.
    let target = [r > 0 ? 1 : 0, r > 1 ? 1 : 0, r < -1 ? 1 : 0];
    for (let i = history.length - 1; i >= 0; i--) {
      target = [1 - target[0], target[2], target[1]];
      const own = Array.from(net.forward(history[i]));
      net.train(history[i], target, rate);
      target = target.map((t, k) => lambda * t + (1 - lambda) * own[k]);
    }
  }
  parentPort.close();
}
