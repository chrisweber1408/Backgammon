// Rechnet die Züge des Computers im Hintergrund, damit die Seite flüssig bleibt.
"use strict";
importScripts("engine.js", "weights.js");
const net = BG.unpackNet(BG_WEIGHTS);

onmessage = ({ data }) => {
  const play = BG.choosePlay(net, Int8Array.from(data.board), data.d1, data.d2, BG.LEVELS[data.level - 1]);
  postMessage({ id: data.id, steps: play.steps });
};
