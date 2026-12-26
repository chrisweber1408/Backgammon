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

  const SOUNDS = {
    dice(c, d, t) {
      // Erst dicht und kräftig, dann rollen die Würfel aus.
      let at = 0;
      for (let i = 0; i < 9; i++) {
        const v = 1.4 * (1 - i / 11);
        click(c, d, t + at, 1700 + Math.random() * 1500, 0.045, v, 2.5);
        tone(c, d, t + at, 330 + Math.random() * 120, 200, 0.05, v * 0.3);
        at += 0.025 + i * 0.009 + Math.random() * 0.02;
      }
    },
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
    /** Spielt einen Klang, auf Wunsch um einige Sekunden verzögert. */
    play(name, delay = 0) {
      if (!enabled || !ctx || document.hidden) return;
      SOUNDS[name](ctx, out, ctx.currentTime + 0.01 + delay);
    },
    set enabled(value) {
      enabled = value;
      if (value) unlock();
    },
  };
})();
