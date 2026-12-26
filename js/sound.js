// Alle Klänge werden hier berechnet, es gibt keine Audiodateien.
"use strict";
const Sound = (() => {
  let ctx = null;
  let out = null;
  let enabled = true;

  /** Kurzes Rauschen durch einen Bandpass: das Klacken von Holz und Würfeln. */
  function click(c, dest, t, freq, length, volume, q = 1.5) {
    const n = Math.ceil(c.sampleRate * length);
    const buffer = c.createBuffer(1, n, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-6 * i / n);
    const source = c.createBufferSource();
    source.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = c.createGain();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(dest);
    source.start(t);
  }

  /** Ton, der schnell einsetzt und ausklingt. */
  function tone(c, dest, t, from, to, length, volume, type = "sine") {
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length);
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(dest);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  const knock = (c, d, t, pitch, volume) => {
    tone(c, d, t, pitch, pitch * 0.6, 0.11, volume);
    click(c, d, t, pitch * 7, 0.035, volume * 1.6);
  };

  /** Klingt sofort an und schnell aus, wie ein angeschlagener harter Körper. */
  function ring(c, dest, t, freq, length, volume) {
    const osc = c.createOscillator();
    osc.frequency.value = freq;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.0008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(dest);
    osc.start(t);
    osc.stop(t + length + 0.01);
  }

  /** Ein Würfel trifft auf: heller Eigenklang des Würfels, dazu das dumpfe Brett darunter. */
  function impact(c, dest, t, volume, { pitch, clear, board }) {
    const f = pitch * (0.9 + Math.random() * 0.2);
    [[1, 1, 0.034], [1.47, 0.6, 0.024], [2.09, 0.35, 0.016]].forEach(([ratio, level, length]) => {
      ring(c, dest, t, f * ratio, length, volume * level * clear);
    });
    click(c, dest, t, f * 1.6, 0.007, volume * clear, 0.8);
    ring(c, dest, t, 170 + Math.random() * 30, 0.075, volume * board);
    ring(c, dest, t, 390 + Math.random() * 50, 0.04, volume * board * 0.5);
  }

  /** Zwei Würfel springen aus und bleiben liegen: Abstände und Kraft werden immer kleiner. */
  function throwDice(c, dest, t, volume, material, bounces, spring) {
    for (const start of [0, 0.05 + Math.random() * 0.03]) {
      let at = t + start, gap = 0.12 + Math.random() * 0.04, v = volume;
      for (let i = 0; i < bounces; i++) {
        impact(c, dest, at, v, material);
        at += gap;
        gap *= spring + Math.random() * 0.1;
        v *= 0.62;
      }
    }
  }

  const WOOD = { pitch: 2300, clear: 0.3, board: 0.75 };
  const DICE = {
    /** Direkt auf das Holzbrett geworfen. */
    wood(c, d, t) { throwDice(c, d, t, 0.6, WOOD, 7, 0.6); },
    /** Erst im Becher geschüttelt, dann geworfen. */
    cup(c, d, t) {
      const muffled = c.createBiquadFilter();
      muffled.type = "lowpass";
      muffled.frequency.value = 1500;
      muffled.connect(d);
      for (let i = 0; i < 8; i++) {
        const accent = i % 2 ? 0.5 : 0.8;
        impact(c, muffled, t + i * 0.062 + Math.random() * 0.018, accent, { pitch: 1050, clear: 0.4, board: 0.3 });
      }
      throwDice(c, d, t + 0.62, 0.6, WOOD, 6, 0.6);
    },
    /** Auf weichem Filz: dumpf, wenige Sprünge. */
    felt(c, d, t) { throwDice(c, d, t, 0.65, { pitch: 1500, clear: 0.07, board: 0.85 }, 4, 0.55); },
  };
  let diceStyle = "felt";

  const SOUNDS = {
    dice(c, d, t) { DICE[diceStyle](c, d, t); },
    place(c, d, t) { knock(c, d, t, 210 + Math.random() * 30, 0.5); },
    hit(c, d, t) {
      knock(c, d, t, 260, 0.7);
      knock(c, d, t + 0.09, 130, 0.75);
    },
    off(c, d, t) {
      knock(c, d, t, 290, 0.4);
      tone(c, d, t + 0.03, 880, 875, 0.3, 0.14);
    },
    stuck(c, d, t) {
      tone(c, d, t, 175, 165, 0.16, 0.4, "triangle");
      tone(c, d, t + 0.19, 131, 122, 0.24, 0.4, "triangle");
    },
    win(c, d, t) {
      [523, 659, 784, 1047].forEach((f, i) => {
        tone(c, d, t + i * 0.13, f, f, i === 3 ? 0.9 : 0.35, 0.3, "triangle");
        tone(c, d, t + i * 0.13, f * 2, f * 2, 0.25, 0.07);
      });
    },
    lose(c, d, t) {
      [392, 349, 311, 262].forEach((f, i) => tone(c, d, t + i * 0.19, f, f * 0.985, i === 3 ? 0.8 : 0.32, 0.28, "triangle"));
    },
  };

  // Browser erlauben Ton erst nach einer Berührung, auf dem iPad auch nach jeder Pause wieder.
  function unlock() {
    if (!enabled) return;
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (!Context) return;
    if (!ctx) {
      ctx = new Context();
      out = ctx.createGain();
      out.gain.value = 0.7;
      out.connect(ctx.destination);
    }
    if (ctx.state !== "running") ctx.resume().catch(() => {});
  }
  for (const name of ["pointerdown", "pointerup", "keydown"]) window.addEventListener(name, unlock, true);

  return {
    SOUNDS,
    DICE,
    /** Spielt einen Klang, auf Wunsch um einige Sekunden verzögert. */
    play(name, delay = 0) {
      if (!enabled || !ctx || document.hidden) return;
      SOUNDS[name](ctx, out, ctx.currentTime + 0.01 + delay);
    },
    set diceStyle(name) { diceStyle = DICE[name] ? name : "felt"; },
    set enabled(value) {
      enabled = value;
      if (value) unlock();
    },
  };
})();
