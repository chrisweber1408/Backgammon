// Zeichnet die Symbole für den Startbildschirm (wie favicon.svg): node tools/icons.js
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

/** Farbe an einer Stelle des 64x64 großen Motivs. */
function colorAt(x, y) {
  const r = Math.hypot(x - 32, y - 44);
  if (r < 14) return r > 7 && r < 9 ? [205, 183, 140] : [251, 241, 220];
  for (const [mid, color] of [[32, [224, 89, 58]], [16, [29, 96, 99]], [48, [29, 96, 99]]]) {
    if (y >= 8 && y <= 48 && Math.abs(x - mid) <= (48 - y) / 5) return color;
  }
  return [91, 48, 32];
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(zlib.crc32(body), body.length + 4);
  return out;
}

const dir = path.join(__dirname, "../icons");
fs.mkdirSync(dir, { recursive: true });
for (const size of [180, 192, 512]) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0];
      for (let k = 0; k < 16; k++) {
        const c = colorAt((x + (k % 4 + .5) / 4) * 64 / size, (y + (Math.floor(k / 4) + .5) / 4) * 64 / size);
        for (let i = 0; i < 3; i++) sum[i] += c[i];
      }
      for (let i = 0; i < 3; i++) raw[y * (size * 3 + 1) + 1 + x * 3 + i] = Math.round(sum[i] / 16);
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  fs.writeFileSync(path.join(dir, `icon-${size}.png`), Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0)),
  ]));
}
