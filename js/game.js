// Oberfläche und Spielablauf. Das Brett ist hier immer aus Sicht des Menschen gespeichert.
{
  "use strict";
  const $ = (id) => document.getElementById(id);
  const svg = $("board");
  const page = document.documentElement;
  const phone = matchMedia("(max-width: 559px) and (orientation: portrait), (max-height: 480px) and (orientation: landscape)");
  const portrait = matchMedia("(orientation: portrait)");
  const roomy = matchMedia("(min-height: 800px)");
  let tall = false;        // Handy im Hochformat: Brett um 90 Grad gedreht

  const LEVEL_NAMES = [
    "Zieht fast zufällig", "Anfänger", "Fortgeschrittener Anfänger", "Gelegenheitsspieler", "Solide",
    "Geübt", "Stark", "Sehr stark", "Experte, rechnet voraus", "Meister, rechnet weit voraus",
  ];

  // ---------------------------------------------------------------- Speicher

  const load = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem("backgammon." + key)) ?? fallback; } catch { return fallback; }
  };
  const store = (key, value) => {
    try { localStorage.setItem("backgammon." + key, JSON.stringify(value)); } catch { /* z. B. privater Modus */ }
  };

  const settings = Object.assign({ level: 3, auto: false, duo: false, sound: true, diceSound: "felt" }, load("settings", {}));
  const emptyStats = () => ({ score: [0, 0], wins: {}, duo: { score: [0, 0], wins: [0, 0] } });
  const MAX_HISTORY = 200;
  let past = Object.assign({ game: [], duo: [] }, load("history", {}));
  let stats = Object.assign(emptyStats(), load("stats", {}));

  // ---------------------------------------------------------------- Würfel und Computer

  function rollDice() {
    Sound.play("dice");
    return [rollDie(), rollDie()];
  }

  /** Gleichverteilter Würfel aus dem Zufallsgenerator des Browsers. */
  function rollDie() {
    const buf = new Uint8Array(1);
    do crypto.getRandomValues(buf); while (buf[0] >= 252);
    return 1 + (buf[0] % 6);
  }

  let worker = null;
  let nextId = 0;
  const waiting = new Map();
  let localNet = null;

  function thinkHere(q) {
    localNet ??= BG.unpackNet(BG_WEIGHTS);
    return BG.choosePlay(localNet, q.board, q.d1, q.d2, BG.LEVELS[q.level - 1]).steps;
  }

  // Ohne Webserver (Datei direkt geöffnet) gibt es keinen Worker: Dann hier rechnen.
  function dropWorker() {
    worker = null;
    for (const { q, resolve } of waiting.values()) resolve(thinkHere(q));
    waiting.clear();
  }
  try {
    worker = new Worker("js/worker.js");
    worker.onmessage = ({ data }) => {
      waiting.get(data.id)?.resolve(data.steps);
      waiting.delete(data.id);
    };
    worker.onerror = dropWorker;
  } catch { worker = null; }

  function think(board, [d1, d2], level) {
    const q = { id: ++nextId, board: Array.from(board), d1, d2, level };
    if (!worker) return new Promise((done) => setTimeout(() => done(thinkHere(q)), 30));
    return new Promise((resolve) => {
      waiting.set(q.id, { q, resolve });
      worker.postMessage(q);
    });
  }

  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

  // ---------------------------------------------------------------- Brett zeichnen

  const R = 33, COL = 70, TOP = 30, BOTTOM = 750, LEFT = 22, BAR_X = 442, RIGHT = 506, TRAY = 940;
  const NS = "http://www.w3.org/2000/svg";
  // Alles liegt in einer Gruppe, die auf dem Handy im Hochformat gedreht wird.
  let stage = svg;
  const el = (name, attrs, parent = stage) => {
    const node = document.createElementNS(NS, name);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    parent.append(node);
    return node;
  };

  /** Linke Kante eines Feldes. */
  const colX = (p) => {
    const c = p <= 12 ? 12 - p : p - 13;
    return c < 6 ? LEFT + c * COL : RIGHT + (c - 6) * COL;
  };

  /** Gruppe an einer festen Stelle, deren Inhalt auch auf dem gedrehten Brett aufrecht steht (Klasse up). */
  const upright = (parent, attrs = {}) => el("g", { class: "up" }, el("g", attrs, parent));

  stage = el("g", {});
  el("defs", {}).innerHTML = `
    <linearGradient id="wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a452c"/><stop offset="1" stop-color="#4b2518"/></linearGradient>
    <linearGradient id="felt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ecd7ab"/><stop offset="1" stop-color="#dcc08a"/></linearGradient>
    <linearGradient id="light" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#ecd9b4"/></linearGradient>
    <linearGradient id="dark" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#55343f"/><stop offset="1" stop-color="#2a161e"/></linearGradient>`;
  el("rect", { width: 1028, height: 780, rx: 20, fill: "url(#wood)" });
  for (const x of [LEFT, RIGHT]) {
    el("rect", { x: x - 3, y: TOP - 3, width: 426, height: 726, rx: 4, fill: "#3a1b11" });
    el("rect", { x, y: TOP, width: 420, height: 720, fill: "url(#felt)" });
  }
  for (const y of [TOP, 400]) el("rect", { x: TRAY, y, width: 68, height: 350, rx: 6, fill: "#38190f" });
  for (let p = 1; p <= 24; p++) {
    const x = colX(p), low = p <= 12, base = low ? BOTTOM : TOP, tip = low ? 440 : 340;
    el("path", { d: `M${x + 3} ${base}H${x + 67}L${x + 35} ${tip}Z`, fill: p % 2 ? "#1d6063" : "#c24a2e" });
    el("text", { class: "num", y: 7 }, upright(stage, { transform: `translate(${x + 35} ${low ? 765 : 15})` })).textContent = p;
  }

  // Zugrichtung für die leichten Stufen und zu zweit: Pfeile im Rahmen zwischen den Nummern.
  // Gezeichnet für Hell (oben nach links, unten nach rechts), für Dunkel wird gespiegelt.
  const HELP_LEVELS = 3;
  const way = el("g", { class: "way" });
  const wayArrows = el("g", {}, way);
  {
    const xs = [];
    for (const left of [LEFT, RIGHT]) for (let k = 1; k < 6; k++) xs.push(left + k * COL);
    xs.push(474);
    xs.sort((a, b) => a - b);
    const spots = [
      ...xs.slice().reverse().map((x) => [x, 14, 180]),
      ...[200, 390, 580].map((y) => [10, y, 90]),
      ...xs.map((x) => [x, 766, 0]),
    ];
    spots.forEach(([x, y, turned], i) => {
      const arrow = el("path", { d: "M-17-3H2V-9L18 0L2 9V3H-17Z", transform: `translate(${x} ${y}) rotate(${turned})` }, wayArrows);
      // Ein Lichtlauf wandert in Zugrichtung über die Pfeile.
      arrow.style.animationDelay = (i - spots.length) * 0.1 + "s";
    });
    el("rect", { x: TRAY + 2, y: 402, width: 64, height: 346, rx: 5 }, wayArrows);
  }
  const wayGoal = el("g", {}, way);
  el("text", { y: 8 }, upright(wayGoal)).textContent = "Ziel";

  // Klickflächen: 1..24 Felder, 25 Bar, 0 Ablage
  const hits = [];
  for (let p = 0; p <= 25; p++) {
    const box = p === 25 ? { x: BAR_X + 2, y: TOP, width: 60, height: 720 }
      : p === 0 ? { x: TRAY, y: 400, width: 68, height: 350 }
      : { x: colX(p), y: p <= 12 ? 400 : TOP, width: COL, height: 350 };
    hits[p] = el("rect", { ...box, class: "hit", rx: 6 });
    hits[p].addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      e.stopPropagation();
      tap(p);
    });
  }

  const checkerLayer = el("g", {});
  const landingLayer = el("g", { "pointer-events": "none" });
  const diceLayer = el("g", { "pointer-events": "none" });

  const makeChecker = (side) => {
    const piece = el("g", { class: "checker " + (side === 0 ? "light" : "dark") }, checkerLayer);
    const g = el("g", { class: "up" }, piece);
    const [fill, rim, ring] = side === 0 ? ["url(#light)", "#a3875a", "#cfb98d"] : ["url(#dark)", "#170a10", "#7d5361"];
    el("circle", { cx: 1, cy: 4, r: R - 1, fill: "#2a1208", "fill-opacity": .4 }, g);
    el("circle", { r: R - 1.5, fill, stroke: rim, "stroke-width": 2 }, g);
    el("circle", { r: 20, fill: "none", stroke: ring, "stroke-width": 3 }, g);
    el("circle", { class: "halo", r: R - 3 }, g);
    return piece;
  };
  const pieces = [0, 1].map((side) => Array.from({ length: 15 }, () => makeChecker(side)));

  // Stapel je Seite und Ort (Zählung des Menschen; Bar = 25, ausgewürfelt = 0)
  let stacks = null;

  function stacksFrom(board) {
    const s = [{}, {}];
    for (const side of [0, 1]) for (let p = 0; p <= 25; p++) s[side][p] = [];
    const pool = pieces.map((list) => list.slice());
    for (let p = 0; p <= 25; p++) {
      const n = board[p];
      if (n > 0) s[0][p] = pool[0].splice(0, n);
      // Die Bar des Computers ist im Brett Index 0, hier ebenfalls 25.
      if (n < 0) s[1][p === 0 ? 25 : p] = pool[1].splice(0, -n);
    }
    s[0][0] = pool[0];
    s[1][0] = pool[1];
    return s;
  }

  function place(node, x, y) { node.style.transform = `translate(${x}px, ${y}px)`; }

  /** Mitte des Steins Nummer i in einem Stapel aus n Steinen. */
  function spot(side, p, i, n) {
    const up = p === 0 || p === 25 ? side === 0 : p <= 12;
    let x, gap;
    if (p === 0) { x = TRAY + 34; gap = 19; }
    else if (p === 25) { x = 474; gap = Math.min(50, 250 / Math.max(1, n - 1)); }
    else { x = colX(p) + 35; gap = Math.min(66, 264 / Math.max(1, n - 1)); }
    if (p === 25) return [x, up ? 440 + i * gap : 340 - i * gap];
    return [x, up ? BOTTOM - R - 1 - i * gap : TOP + R + 1 + i * gap];
  }

  function layout() {
    for (const side of [0, 1]) {
      for (let p = 0; p <= 25; p++) {
        const list = stacks[side][p];
        list.forEach((node, i) => {
          const [x, y] = spot(side, p, i, list.length);
          node.pos = [x, y];
          if (!node.classList.contains("drag")) place(node, x, y);
        });
      }
    }
  }

  /** Bewegt einen Stein; Orte in der Zählung des Menschen, Ziel 0 = ausgewürfelt. */
  function slide(side, from, to, hit) {
    // Der Klang kommt, wenn der Stein aufsetzt.
    Sound.play(hit ? "hit" : to === 0 ? "off" : "place", 0.2);
    const node = stacks[side][from].pop();
    checkerLayer.append(node);
    node.getBoundingClientRect();
    if (hit) stacks[1 - side][25].push(stacks[1 - side][to].pop());
    stacks[side][to].push(node);
    layout();
    return node;
  }

  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

  /** dice: [{ value, side, used }] */
  let shownDice = [];

  /** Ein Würfel ohne Wert (null) wartet darauf, angetippt zu werden. */
  function drawDice(dice, thinking = false) {
    shownDice = dice;
    diceLayer.replaceChildren();
    for (const side of [0, 1]) {
      const own = dice.filter((d) => d.side === side);
      const mid = side === 0 ? RIGHT + 210 : LEFT + 210;
      own.forEach((d, i) => {
        const x = mid + (i - (own.length - 1) / 2) * 70;
        const die = el("g", { class: "die" + (d.used ? " used" : "") + (thinking && !d.used ? " thinking" : "") + (d.value === null ? " ask" : ""), transform: `translate(${x} 390)` }, diceLayer);
        const g = el("g", { class: "up" }, die);
        el("rect", { x: -27, y: -23, width: 56, height: 56, rx: 11, fill: "#2a1208", "fill-opacity": .4 }, g);
        el("rect", { x: -28, y: -28, width: 56, height: 56, rx: 11, fill: side ? "url(#dark)" : "url(#light)", stroke: side ? "#170a10" : "#a3875a", "stroke-width": 2 }, g);
        if (d.value === null) {
          el("text", { y: 12 }, g).textContent = "?";
          return;
        }
        for (const k of PIPS[d.value]) {
          el("circle", { cx: (k % 3 - 1) * 16, cy: (Math.floor(k / 3) - 1) * 16, r: 5.5, fill: side ? "#fbf1dc" : "#2a161e" }, g);
        }
      });
    }
  }

  // ---------------------------------------------------------------- Spielzustand

  let board = BG.startBoard();
  let saved = null;        // gespeicherte Partie, die auf „Weiterspielen“ wartet
  let turn = 0;            // 0 = Hell (unten), 1 = Dunkel (oben)
  let phase = "over";      // start | roll | move | cpu | over
  let dice = null;         // Wurf des laufenden Zuges [d1, d2]
  let rest = [];           // noch nicht gesetzte Würfel
  let turnStart = null;    // Brett zu Beginn des Zuges
  let undoList = [];
  let selected = null;     // gewähltes Feld
  let gameLevel = 10;      // niedrigste Stufe, die in dieser Partie eingestellt war
  let gameToken = 0;       // macht wartende Abläufe alter Partien ungültig
  let tipping = false;
  let gliding = false;     // ein Zug über mehrere Würfel läuft gerade Schritt für Schritt
  let log = [];            // Züge der Partie: [Seite, Wurf, Text]
  let moved = [];          // Steine, die in diesem Zug gezogen wurden
  let marks = { tip: [], last: [] };

  const say = (text) => { $("status").textContent = text; };
  const SIDES = ["Hell", "Dunkel"];
  const gameKey = () => (settings.duo ? "duo" : "game");
  const saveGame = () => store(gameKey(), { board: Array.from(turnStart ?? board), turn, dice, level: gameLevel, log });
  const clearGame = () => store(gameKey(), null);

  // Die Engine rechnet immer aus Sicht des Spielers am Zug, das Brett ist aus Sicht von Hell gespeichert.
  const viewOf = (b) => (turn === 0 ? Int8Array.from(b) : BG.flip(b));
  /** Rechnet Felder zwischen beiden Sichten um (Bar 25 und Ablage 0 bleiben). */
  const at = (p) => (turn === 0 || p === 0 || p === 25 ? p : 25 - p);
  const ownSteps = () => BG.legalSteps(viewOf(board), rest);
  const sayTurn = () => say(settings.duo ? SIDES[turn] + " ist am Zug." : "Du bist am Zug.");

  function describe(steps) {
    return steps.map((s) => (s.from === 25 ? "Bar" : s.from) + "/" + (s.to === 0 ? "raus" : s.to) + (s.hit ? "*" : "")).join(", ");
  }

  /** Alle Ziele eines Steins, auch über mehrere Würfel hinweg: Map Feld -> Schritte aus Sicht des Spielers. */
  function targetsFrom(from) {
    const found = new Map();
    if (phase !== "move") return found;
    let layer = [{ b: viewOf(board), dice: rest, at: at(from), path: [] }];
    while (layer.length) {
      const next = [];
      for (const n of layer) {
        for (const s of BG.legalSteps(n.b, n.dice).filter((s) => s.from === n.at).sort((x, y) => x.die - y.die)) {
          const path = n.path.concat(s);
          const old = found.get(s.to);
          // Bei gleich langen Wegen den nehmen, der unterwegs schlägt.
          const better = old && old.length === path.length && path.filter((q) => q.hit).length > old.filter((q) => q.hit).length;
          if (!old || better) found.set(s.to, path);
          if (s.to === 0) continue;
          const b = Int8Array.from(n.b);
          BG.applyStep(b, s.from, s.die);
          const left = n.dice.slice();
          left.splice(left.indexOf(s.die), 1);
          next.push({ b, dice: left, at: s.to, path });
        }
      }
      layer = next;
    }
    return new Map([...found].map(([p, path]) => [at(p), path]));
  }

  function refresh() {
    const steps = phase === "move" && !gliding ? ownSteps() : [];
    const sources = new Set(steps.map((s) => at(s.from)));
    hits[0].setAttribute("y", turn === 0 ? 400 : TOP);
    const targets = selected === null ? new Map() : targetsFrom(selected);
    for (let p = 0; p <= 25; p++) {
      const h = hits[p];
      const can = sources.has(p), target = targets.has(p);
      h.classList.toggle("can", can);
      h.classList.toggle("target", target);
      h.classList.toggle("tip", marks.tip.includes(p));
      if (can || target) {
        const name = p === 25 ? "Bar" : p === 0 ? "Auswürfeln" : "Feld " + p;
        const count = p === 0 ? "" : ", " + stacks[turn][p].length + " eigene, " + stacks[1 - turn][p].length + " gegnerische";
        h.setAttribute("tabindex", 0);
        h.setAttribute("role", "button");
        h.setAttribute("aria-label", name + count + (target ? ", mögliches Ziel" : ""));
      } else for (const a of ["tabindex", "role", "aria-label"]) h.removeAttribute(a);
    }
    for (const node of pieces.flat()) {
      node.classList.remove("movable", "selected");
      node.classList.toggle("moved", marks.last.includes(node));
    }
    landingLayer.replaceChildren();
    for (const p of targets.keys()) {
      const n = stacks[turn][p].length;
      const [cx, cy] = spot(turn, p, n, n + 1);
      el("circle", { class: "landing", cx, cy, r: R - 6 }, landingLayer);
    }
    for (const p of sources) stacks[turn][p].at(-1)?.classList.add(p === selected ? "selected" : "movable");

    $("undo").disabled = phase !== "move" || gliding || !undoList.length;
    $("hint").disabled = phase !== "move" || gliding || tipping;
    const showWay = (settings.duo || settings.level <= HELP_LEVELS) && (phase === "start" || phase === "roll" || phase === "move");
    way.classList.toggle("on", showWay);
    wayArrows.setAttribute("transform", turn === 0 ? "" : "translate(0 780) scale(1 -1)");
    wayGoal.setAttribute("transform", `translate(${TRAY + 34} ${turn === 0 ? 424 : 354})`);
    const main = $("main");
    // Auf dem Brett steht der Knopf nur, wenn er etwas tut; gewürfelt wird auf den Würfeln.
    main.hidden = phase === "cpu" || phase === "roll" || (phase === "move" && (gliding || steps.length > 0));
    main.dataset.at = phase === "move" ? (turn === 0 ? "left" : "right") : "middle";
    main.textContent = phase === "start" ? (saved ? "Weiterspielen" : "Spiel starten") : phase === "over" ? "Neues Spiel" : "Zug beenden";

    $("pipH").textContent = BG.pips(board);
    $("pipC").textContent = BG.pips(BG.flip(board));
    const score = settings.duo ? stats.duo.score : stats.score;
    $("scoreH").textContent = score[0];
    $("scoreC").textContent = score[1];
    const w = settings.duo ? stats.duo.wins : stats.wins[settings.level] ?? [0, 0];
    $("nameH").textContent = settings.duo ? SIDES[0] : "Du";
    $("nameC").textContent = settings.duo ? SIDES[1] : "Computer";
    $("winLabel").textContent = settings.duo ? "Siege" : phone.matches ? `Siege (Stufe ${settings.level})` : "Siege (Stufe)";
    $("levels").hidden = settings.duo;
    $("mode").textContent = settings.duo ? "Gegen Computer" : "Zu zweit";
    $("winH").textContent = w[0];
    $("winC").textContent = w[1];
    $("levelName").textContent = LEVEL_NAMES[settings.level - 1];
  }

  function showOwnDice() {
    const left = rest.slice();
    drawDice(BG.diceFor(...dice).map((value) => {
      const i = left.indexOf(value);
      if (i >= 0) left.splice(i, 1);
      return { value, side: turn, used: i < 0 };
    }));
  }

  // ---------------------------------------------------------------- Ablauf

  async function newGame() {
    const token = ++gameToken;
    gliding = false;
    saved = null;
    board = BG.startBoard();
    stacks = stacksFrom(board);
    layout();
    turnStart = null; dice = null; rest = []; undoList = []; selected = null; moved = [];
    marks = { tip: [], last: [] };
    gameLevel = settings.level;
    phase = "cpu";
    log = [];
    clearGame();
    let a, b;
    do { a = rollDie(); b = rollDie(); } while (a === b);
    Sound.play("dice");
    drawDice([{ value: a, side: 0 }, { value: b, side: 1 }]);
    turn = a > b ? 0 : 1;
    refresh();
    if (settings.duo) say(`Hell hat ${a}, Dunkel ${b}: ${SIDES[turn]} beginnt.`);
    else say(a > b ? `Du hast ${a}, der Computer ${b}: Du beginnst.` : `Du hast ${a}, der Computer ${b}: Der Computer beginnt.`);
    dice = [a, b];
    saveGame();
    await sleep(1600);
    if (token !== gameToken) return;
    if (turn === 0 || settings.duo) startMove([a, b]); else cpuTurn([a, b]);
  }

  function waitForRoll(text) {
    phase = "roll";
    dice = null;
    turnStart = null;
    undoList = [];
    saveGame();
    say(text + (settings.auto ? "" : " Tippe auf die Würfel."));
    // Der letzte Wurf des Gegners bleibt neben den eigenen Würfeln stehen.
    const old = shownDice.filter((d) => d.side !== turn && d.value !== null).map((d) => ({ ...d, used: true }));
    drawDice([...old, { value: null, side: turn }, { value: null, side: turn }]);
    const button = diceLayer.querySelector(".ask");
    for (const [k, v] of [["tabindex", 0], ["role", "button"], ["aria-label", "Würfeln"]]) button.setAttribute(k, v);
    button.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      e.stopPropagation();
      mainAction();
    });
    refresh();
    if (settings.auto) {
      const token = gameToken;
      sleep(700).then(() => { if (token === gameToken && phase === "roll") startMove(rollDice()); });
    }
  }

  async function startMove(roll) {
    dice = roll;
    rest = BG.diceFor(...roll);
    turnStart = Int8Array.from(board);
    undoList = [];
    selected = null;
    moved = [];
    marks = { tip: [], last: [] };
    phase = "move";
    saveGame();
    showOwnDice();
    if (ownSteps().length) {
      if (stacks[turn][25].length) say((settings.duo ? SIDES[turn] + ": " : "") + "Setze zuerst deinen Stein von der Bar ein.");
      else sayTurn();
      refresh();
      return;
    }
    phase = "cpu";
    refresh();
    Sound.play("stuck", 0.6);
    say(settings.duo ? SIDES[turn] + " kann mit diesem Wurf nicht ziehen." : "Du kannst mit diesem Wurf nicht ziehen.");
    const token = gameToken;
    await sleep(1800);
    if (token === gameToken) endTurn();
  }

  /** Schreibt den beendeten Zug mit; Felder in der Zählung des Bretts. */
  function logTurn(steps) {
    log.push([turn, dice.join("-"), steps.length ? describe(steps) : "kein Zug möglich"]);
  }

  function endTurn() {
    logTurn(undoList.map((u) => u.step));
    if (!settings.duo) { cpuTurn(); return; }
    selected = null;
    marks = { tip: [], last: moved };
    turn = 1 - turn;
    waitForRoll(SIDES[turn] + " ist dran.");
  }

  /** Setzt die Schritte nacheinander, damit jeder Würfel zu sehen ist (instant: ohne Pausen). */
  async function playPath(path, instant = false) {
    const token = gameToken;
    selected = null;
    marks.tip = [];
    if (path.length > 1 && !instant) {
      gliding = true;
      refresh();
    }
    for (const [i, s] of path.entries()) {
      if (i > 0 && !instant) {
        showOwnDice();
        await sleep(360);
        if (token !== gameToken) return;
      }
      undoList.push({ step: { ...s, from: at(s.from), to: at(s.to) }, board: Int8Array.from(board), rest: rest.slice(), stacks: stacks.map((side) => Object.fromEntries(Object.entries(side).map(([k, v]) => [k, v.slice()]))) });
      const view = viewOf(board);
      BG.applyStep(view, s.from, s.die);
      board = viewOf(view);
      rest.splice(rest.indexOf(s.die), 1);
      moved.push(slide(turn, at(s.from), at(s.to), s.hit));
    }
    gliding = false;
    showOwnDice();
    if (BG.result(board) !== 0) { logTurn(undoList.map((u) => u.step)); finish(); return; }
    if (ownSteps().length) sayTurn();
    else say(rest.length ? "Mehr geht nicht. Beende den Zug oder nimm ihn zurück." : "Beende den Zug oder nimm ihn zurück.");
    refresh();
  }

  function undo() {
    if (gliding) return;
    const last = undoList.pop();
    if (!last || phase !== "move") return;
    ({ board, rest, stacks } = last);
    moved.pop();
    selected = null;
    layout();
    showOwnDice();
    sayTurn();
    refresh();
  }

  async function cpuTurn(roll = rollDice()) {
    const token = gameToken;
    phase = "cpu";
    turn = 1;
    dice = roll;
    turnStart = null;
    undoList = [];
    selected = null;
    moved = [];
    marks = { tip: [], last: [] };
    saveGame();
    const shown = BG.diceFor(...roll).map((value) => ({ value, side: 1 }));
    drawDice(shown, true);
    say("Der Computer überlegt …");
    refresh();
    const [steps] = await Promise.all([think(BG.flip(board), roll, settings.level), sleep(800)]);
    if (token !== gameToken) return;
    drawDice(shown);
    const mirrored = steps.map((s) => ({ ...s, from: s.from === 25 ? 25 : 25 - s.from, to: s.to === 0 ? 0 : 25 - s.to }));
    const view = BG.flip(board);
    for (let i = 0; i < steps.length; i++) {
      BG.applyStep(view, steps[i].from, steps[i].die);
      board = BG.flip(view);
      moved.push(slide(1, mirrored[i].from, mirrored[i].to, steps[i].hit));
      shown[i === 0 || shown.length === 4 ? shown.findIndex((d) => !d.used && d.value === steps[i].die) : shown.findIndex((d) => !d.used)].used = true;
      drawDice(shown);
      await sleep(480);
      if (token !== gameToken) return;
    }
    logTurn(mirrored);
    if (BG.result(board) !== 0) { finish(); return; }
    marks.last = moved;
    turn = 0;
    waitForRoll(steps.length ? "Computer: " + describe(mirrored) + ". Du bist dran." : "Der Computer kann nicht ziehen. Du bist dran.");
  }

  function finish() {
    const r = BG.result(board);
    const points = Math.abs(r), winner = r > 0 ? 0 : 1;
    phase = "over";
    Sound.play(settings.duo || winner === 0 ? "win" : "lose", 0.5);
    undoList = [];
    clearGame();
    if (settings.duo) {
      stats.duo.score[winner] += points;
      stats.duo.wins[winner]++;
    } else {
      stats.score[winner] += points;
      (stats.wins[gameLevel] ??= [0, 0])[winner]++;
    }
    store("stats", stats);
    past[gameKey()].unshift({ time: Date.now(), winner, points, level: gameLevel, log });
    past[gameKey()].length = Math.min(past[gameKey()].length, MAX_HISTORY);
    store("history", past);
    const kind = ["", "", " mit Gammon", " mit Backgammon"][points];
    say((settings.duo ? SIDES[winner] + " gewinnt" : winner === 0 ? "Du gewinnst" : "Der Computer gewinnt") + `${kind}: ${points} ${points === 1 ? "Punkt" : "Punkte"}.`);
    refresh();
  }

  async function showTip() {
    if (phase !== "move" || gliding || tipping) return;
    tipping = true;
    say("Einen Moment, der beste Zug wird gesucht …");
    refresh();
    const token = gameToken, start = turnStart;
    const steps = await think(viewOf(start), dice, 10);
    tipping = false;
    if (token === gameToken && start === turnStart && phase === "move" && !gliding) {
      while (undoList.length) undo();
      const shown = steps.map((s) => ({ ...s, from: at(s.from), to: at(s.to) }));
      marks.tip = shown.flatMap((s) => [s.from, s.to]);
      say("Tipp: " + describe(shown));
    }
    refresh();
  }

  function mainAction() {
    if (gliding) return;
    if (phase === "roll") startMove(rollDice());
    else if (phase === "start") begin();
    else if (phase === "over") newGame();
    else if (phase === "move" && !ownSteps().length) endTurn();
  }

  // ---------------------------------------------------------------- Eingabe

  function tap(p) {
    if (phase === "roll") { mainAction(); return; }
    if (phase !== "move" || gliding) return;
    if (selected !== null && p !== selected) {
      const path = targetsFrom(selected).get(p);
      if (path) { playPath(path); return; }
    }
    const can = ownSteps().some((s) => at(s.from) === p);
    selected = can && selected !== p ? p : null;
    refresh();
  }

  const toBoard = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(stage.getScreenCTM().inverse());

  function locate({ x, y }) {
    if (x >= TRAY - 8) return 0;
    if (x >= BAR_X && x < RIGHT) return 25;
    const right = x >= RIGHT;
    const c = Math.max(0, Math.min(5, Math.floor((x - (right ? RIGHT : LEFT)) / COL))) + (right ? 6 : 0);
    return y > 390 ? 12 - c : 13 + c;
  }

  let drag = null;
  const markOver = (p) => hits.forEach((h, i) => h.classList.toggle("over", i === p));
  svg.addEventListener("pointerdown", (e) => {
    if ((phase !== "move" && phase !== "roll") || e.button !== 0 || drag || gliding) return;
    const start = toBoard(e), p = locate(start);
    const can = phase === "move" && ownSteps().some((s) => at(s.from) === p);
    drag = { p, start, node: can ? stacks[turn][p].at(-1) : null, moved: false, id: e.pointerId };
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener("pointermove", (e) => {
    if (!drag?.node || e.pointerId !== drag.id || phase !== "move") return;
    const now = toBoard(e), dx = now.x - drag.start.x, dy = now.y - drag.start.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 14) return;
      drag.moved = true;
      selected = drag.p;
      checkerLayer.append(drag.node);
      drag.node.classList.add("drag");
      refresh();
    }
    // Unter dem Finger wäre der Stein verdeckt, deshalb schwebt er etwas darüber.
    const lift = e.pointerType === "touch" ? 48 : 0;
    place(drag.node, drag.node.pos[0] + dx - (tall ? lift : 0), drag.node.pos[1] + dy - (tall ? 0 : lift));
    markOver(locate(now));
  });
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { p, node, moved, start } = drag;
    drag = null;
    if (!moved) { if (e.type !== "pointerup") return;
      // Fertig gezogen? Dann beendet ein Tipp auf die Würfel in der Brettmitte den Zug.
      const onDice = start.y > 355 && start.y < 425 && start.x < TRAY && start.x > LEFT;
      if (phase === "move" && onDice && !ownSteps().length) mainAction();
      else tap(p);
      return;
    }
    node.classList.remove("drag");
    markOver(-1);
    const path = e.type === "pointerup" && phase === "move" ? targetsFrom(p).get(locate(toBoard(e))) : null;
    // Beim Ziehen hat die Hand den Weg schon gezeigt, der Stein bleibt gleich am Ziel.
    if (path) { playPath(path, true); return; }
    selected = null;
    layout();
    refresh();
  }
  svg.addEventListener("pointerup", endDrag);
  svg.addEventListener("pointercancel", endDrag);

  $("main").addEventListener("click", mainAction);
  $("undo").addEventListener("click", undo);
  $("hint").addEventListener("click", showTip);
  $("menu").addEventListener("click", () => $("menuDialog").showModal());
  $("rules").addEventListener("click", () => $("rulesDialog").showModal());

  function ask(title, text, yes, action) {
    $("askTitle").textContent = title;
    $("askText").textContent = text;
    $("askYes").textContent = yes;
    const dialog = $("askDialog");
    dialog.returnValue = "no";
    dialog.onclose = () => { if (dialog.returnValue === "yes") action(); };
    dialog.showModal();
  }
  $("new").addEventListener("click", () => {
    if (phase === "over" || (phase === "start" && !saved)) newGame();
    else ask("Neues Spiel beginnen?", "Die laufende Partie wird abgebrochen und nicht gewertet.", "Neues Spiel", newGame);
  });
  $("reset").addEventListener("click", () => ask("Historie und Punkte löschen?", "Alle gespielten Partien, Punkte und Siege werden gelöscht, gegen den Computer und zu zweit. Die laufende Partie bleibt.", "Löschen", () => {
    stats = emptyStats();
    past = { game: [], duo: [] };
    store("stats", stats);
    store("history", past);
    refresh();
    fillHistory();
  }));

  // ---------------------------------------------------------------- Historie

  const node = (name, text, parent, cls) => {
    const n = document.createElement(name);
    n.textContent = text;
    if (cls) n.className = cls;
    parent.append(n);
    return n;
  };
  const sideName = (side) => (settings.duo ? SIDES[side] : ["Du", "Computer"][side]);

  function fillMoves(list, moves) {
    list.replaceChildren();
    if (!moves.length) node("li", "Noch keine Züge.", list, "empty");
    moves.forEach(([side, roll, text], i) => {
      const li = node("li", "", list);
      for (const part of [i + 1 + ".", sideName(side), roll, text]) node("span", part, li);
    });
  }

  function fillHistory() {
    $("historyTitle").textContent = settings.duo ? "Historie: zu zweit" : "Historie: gegen den Computer";
    fillMoves($("currentMoves"), phase === "over" ? [] : log);
    const box = $("pastGames"), games = past[gameKey()];
    box.replaceChildren();
    if (!games.length) node("p", "Noch keine Partie beendet.", box);
    for (const g of games) {
      const item = node("details", "", box);
      const won = settings.duo ? SIDES[g.winner] + " gewinnt" : g.winner === 0 ? "Du gewinnst" : "Computer gewinnt";
      const head = node("summary", won + ["", "", " mit Gammon", " mit Backgammon"][g.points] + ", " + g.points + (g.points === 1 ? " Punkt" : " Punkte"), item);
      const when = new Date(g.time).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
      node("span", when + (settings.duo ? "" : ", Stufe " + g.level) + ", " + g.log.length + " Züge", head);
      // Züge erst beim Aufklappen aufbauen, das hält lange Listen schnell.
      item.addEventListener("toggle", () => {
        if (item.open && !item.querySelector("ol")) fillMoves(node("ol", "", item, "moves"), g.log);
      });
    }
  }
  $("history").addEventListener("click", () => {
    fillHistory();
    $("historyDialog").showModal();
    $("currentMoves").scrollTop = $("currentMoves").scrollHeight;
  });

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector("dialog[open]")) return;
    if (e.key === " " && !e.target.closest("button, input")) { e.preventDefault(); mainAction(); }
    if (e.key.toLowerCase() === "z") undo();
  });

  document.querySelector(".scale").innerHTML = LEVEL_NAMES.map((name, i) =>
    `<label><input type="radio" name="level" id="level${i + 1}" value="${i + 1}" aria-label="Stufe ${i + 1}: ${name}"><span>${i + 1}</span></label>`).join("");
  $("level" + settings.level).checked = true;
  $("levels").addEventListener("change", (e) => {
    settings.level = Number(e.target.value);
    gameLevel = Math.min(gameLevel, settings.level);
    store("settings", settings);
    refresh();
  });
  $("mode").addEventListener("click", () => {
    settings.duo = !settings.duo;
    store("settings", settings);
    showStart();
  });

  $("sound").checked = Sound.enabled = settings.sound;
  $("sound").addEventListener("change", (e) => {
    settings.sound = Sound.enabled = e.target.checked;
    store("settings", settings);
    showDiceStyle();
    Sound.play("place");
  });
  function showDiceStyle() {
    Sound.diceStyle = settings.diceSound;
    for (const b of $("diceStyles").querySelectorAll("button")) {
      b.classList.toggle("primary", b.value === settings.diceSound);
      b.setAttribute("aria-pressed", b.value === settings.diceSound);
      b.disabled = !settings.sound;
    }
  }
  $("diceStyles").addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    settings.diceSound = button.value;
    store("settings", settings);
    showDiceStyle();
    Sound.play("dice");
  });
  showDiceStyle();
  $("auto").checked = settings.auto;
  $("auto").addEventListener("change", (e) => {
    settings.auto = e.target.checked;
    store("settings", settings);
    if (settings.auto && phase === "roll") mainAction();
  });

  // ---------------------------------------------------------------- Handy-Ansicht

  // Nur Handys: Tablets sind auch im Querformat höher und im Hochformat breiter.
  const moving = ["levels", "score", "links", "menu"].map((id) => {
    const home = document.createComment(id);
    $(id).before(home);
    return { node: $(id), home };
  });

  /** Räumt auf dem Handy alles Seltene ins Menü und dreht im Hochformat das Brett. */
  function applyView() {
    const isPhone = phone.matches;
    tall = isPhone && portrait.matches;
    page.classList.toggle("phone", isPhone);
    page.classList.toggle("tall", tall);
    svg.setAttribute("viewBox", tall ? "0 0 780 1028" : "0 0 1028 780");
    stage.setAttribute("transform", tall ? "matrix(0 1 -1 0 780 0)" : "");
    for (const { node, home } of moving) {
      if (!isPhone || (node.id === "score" && (!tall || roomy.matches))) home.after(node);
      else if (node.id === "menu") document.querySelector(".actions").append(node);
      else $("phoneMenu").append(node);
    }
    refresh();
  }
  // Auf dem Handy liegen diese Knöpfe im Menü: nach der Wahl schließen (der Menü-Knopf selbst öffnet es).
  $("links").addEventListener("click", (e) => {
    if (e.target.closest("button") && e.target.id !== "menu") $("menuDialog").close();
  });

  // ---------------------------------------------------------------- Vollbild und Installation

  const enterFull = page.requestFullscreen ?? page.webkitRequestFullscreen;
  const exitFull = document.exitFullscreen ?? document.webkitExitFullscreen;
  const isFull = () => Boolean(document.fullscreenElement ?? document.webkitFullscreenElement);
  // Als App gestartet? Nur beim Laden prüfen, der Vollbild-Knopf ändert den Anzeigemodus.
  const appFull = matchMedia("(display-mode: fullscreen)").matches && !isFull();
  const isApp = appFull || matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  $("full").hidden = !enterFull || appFull;
  $("full").addEventListener("click", async () => {
    try { await (isFull() ? exitFull.call(document) : enterFull.call(page)); }
    catch { say("Der Browser erlaubt hier kein Vollbild."); }
  });
  for (const name of ["fullscreenchange", "webkitfullscreenchange"]) {
    document.addEventListener(name, () => { $("full").textContent = isFull() ? "Vollbild aus" : "Vollbild"; });
  }

  let installPrompt = null;
  $("install").hidden = isApp;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; });
  window.addEventListener("appinstalled", () => { $("install").hidden = true; });
  $("install").addEventListener("click", () => {
    // Wo der Browser es anbietet, direkt installieren, sonst den Weg erklären.
    if (!installPrompt) { $("installDialog").showModal(); return; }
    installPrompt.prompt();
    installPrompt = null;
  });

  if (window.isSecureContext && navigator.serviceWorker) navigator.serviceWorker.register("sw.js").catch(() => {});

  // ---------------------------------------------------------------- Start: Partie fortsetzen oder neu

  /** Zeigt das Brett und wartet, bis jemand auf „Spiel starten“ oder „Weiterspielen“ drückt. */
  function showStart() {
    gameToken++;
    gliding = false;
    saved = load(gameKey(), null);
    if (saved?.board?.length !== 26) saved = null;
    phase = "start";
    board = saved ? Int8Array.from(saved.board) : BG.startBoard();
    turn = saved?.turn ?? 0;
    turnStart = null; dice = null; rest = []; undoList = []; selected = null; moved = [];
    marks = { tip: [], last: [] };
    gameLevel = Math.min(saved?.level ?? 10, settings.level);
    log = saved?.log ?? [];
    stacks = stacksFrom(board);
    layout();
    drawDice([]);
    const mode = settings.duo ? "Zu zweit" : "Gegen den Computer";
    say(saved ? mode + (settings.duo ? ": Eure" : ": Deine") + " Partie wartet." : mode + ": Bereit, wenn " + (settings.duo ? "ihr es seid." : "du es bist."));
    refresh();
  }

  function begin() {
    if (!saved) { newGame(); return; }
    const { dice: roll } = saved;
    saved = null;
    if (turn === 1 && !settings.duo) cpuTurn(roll ?? undefined);
    else if (roll) startMove(roll);
    else waitForRoll(settings.duo ? SIDES[turn] + " ist dran." : "Du bist dran.");
  }
  showStart();
  applyView();
  for (const query of [phone, portrait, roomy]) query.addEventListener("change", applyView);
}
