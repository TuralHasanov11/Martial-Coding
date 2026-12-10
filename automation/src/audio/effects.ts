import type { CueKind } from "../../remotion/timing";
import { Biquad, envAD, envBell, SAMPLE_RATE, seconds, TWO_PI } from "./dsp";

/**
 * Procedurally synthesized sound effects. Each returns a mono Float32Array
 * starting at the moment the sound should "hit" (pre-roll is handled by the caller
 * via `preRollSeconds`).
 */

type Rand = () => number;

export const preRollSeconds: Record<CueKind, number> = {
  whoosh: 0.32, // the whoosh peaks on the cut
  riser: 0,
  pop: 0,
  tick: 0,
  impact: 0,
  chime: 0,
  type: 0,
};

/** Filtered-noise sweep: transitions between scenes. */
export function whoosh(rand: Rand, length = 0.55): Float32Array {
  const n = seconds(length);
  const out = new Float32Array(n);
  const bp = new Biquad("bandpass", 400, 1.2);
  const hp = new Biquad("highpass", 120);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const p = t / length;
    bp.set(300 + 5200 * Math.sin(p * Math.PI) ** 2);
    const noise = rand() * 2 - 1;
    out[i] = hp.process(bp.process(noise)) * envBell(t, length, 0.58) * 1.6;
  }
  return out;
}

/** Sub drop + transient click + noise tail: hook slam, stat reveal. */
export function impact(rand: Rand, length = 1.1): Float32Array {
  const n = seconds(length);
  const out = new Float32Array(n);
  const lp = new Biquad("lowpass", 2400);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const freq = 38 + 110 * Math.exp(-t / 0.07);
    phase += (TWO_PI * freq) / SAMPLE_RATE;
    const sub = Math.sin(phase) * envAD(t, 0.002, 0.32);
    const click = (rand() * 2 - 1) * envAD(t, 0.0005, 0.012);
    const tail = lp.process(rand() * 2 - 1) * envAD(t, 0.004, 0.18) * 0.35;
    out[i] = sub * 0.95 + click * 0.6 + tail;
  }
  return out;
}

/** Short pitched blip: list items and bars appearing. */
export function pop(rand: Rand, pitch = 1): Float32Array {
  const length = 0.16;
  const n = seconds(length);
  const out = new Float32Array(n);
  let phase = 0;
  const base = 520 * pitch;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const freq = base * (1 + 0.9 * Math.exp(-t / 0.02));
    phase += (TWO_PI * freq) / SAMPLE_RATE;
    out[i] = (Math.sin(phase) * 0.8 + Math.sin(phase * 2.01) * 0.15) * envAD(t, 0.002, 0.045) + (rand() - 0.5) * 0.02 * envAD(t, 0, 0.01);
  }
  return out;
}

/** UI tick: comparison points, quotes. */
export function tick(rand: Rand): Float32Array {
  const length = 0.08;
  const n = seconds(length);
  const out = new Float32Array(n);
  const bp = new Biquad("bandpass", 3200, 4);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    out[i] = bp.process(rand() * 2 - 1) * envAD(t, 0.0005, 0.015) * 2.2 + Math.sin(TWO_PI * 1800 * t) * envAD(t, 0.0005, 0.01) * 0.3;
  }
  return out;
}

/** Soft mechanical key click: code lines. */
export function typeClick(rand: Rand): Float32Array {
  const length = 0.06;
  const n = seconds(length);
  const out = new Float32Array(n);
  const hp = new Biquad("highpass", 1800);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    out[i] = hp.process(rand() * 2 - 1) * envAD(t, 0.0003, 0.008) * 1.4 + Math.sin(TWO_PI * 220 * t) * envAD(t, 0.0005, 0.02) * 0.2;
  }
  return out;
}

/** Rising noise + tone that builds into the next scene. */
export function riser(rand: Rand, length = 0.9): Float32Array {
  const n = seconds(length);
  const out = new Float32Array(n);
  const bp = new Biquad("bandpass", 500, 2);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const p = t / length;
    bp.set(400 + 6000 * p * p);
    phase += (TWO_PI * (220 + 660 * p * p)) / SAMPLE_RATE;
    const env = p ** 2 * (p < 0.96 ? 1 : (1 - p) / 0.04);
    out[i] = (bp.process(rand() * 2 - 1) * 1.2 + Math.sin(phase) * 0.25) * env;
  }
  return out;
}

/** Bell-like FM chime: outro. */
export function chime(_rand: Rand): Float32Array {
  const length = 1.8;
  const n = seconds(length);
  const out = new Float32Array(n);
  const notes = [659.25, 987.77, 1318.5]; // E5, B5, E6
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    let v = 0;
    notes.forEach((f, k) => {
      const tk = t - k * 0.07;
      if (tk < 0) return;
      const mod = Math.sin(TWO_PI * f * 3.5 * tk) * 1.8 * Math.exp(-tk / 0.25);
      v += Math.sin(TWO_PI * f * tk + mod) * envAD(tk, 0.003, 0.55) * (1 - k * 0.25);
    });
    out[i] = v * 0.45;
  }
  return out;
}

export function renderCue(kind: CueKind, rand: Rand, variant: number): Float32Array {
  switch (kind) {
    case "whoosh":
      return whoosh(rand, 0.5 + (variant % 3) * 0.05);
    case "impact":
      return impact(rand);
    case "pop":
      return pop(rand, [1, 1.12, 1.26, 1.5, 1.68, 2][variant % 6]!);
    case "tick":
      return tick(rand);
    case "type":
      return typeClick(rand);
    case "riser":
      return riser(rand);
    case "chime":
      return chime(rand);
  }
}

/**
 * Background atmosphere: an evolving minor-key pad (detuned saws through a slowly
 * moving low-pass) plus a soft pulse, generated for the full video length.
 */
export function ambience(rand: Rand, lengthSeconds: number, bpm = 96): { left: Float32Array; right: Float32Array } {
  const n = seconds(lengthSeconds);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const chords = [
    [110.0, 130.81, 164.81], // Am
    [87.31, 130.81, 174.61], // F
    [98.0, 146.83, 196.0], // G
    [82.41, 123.47, 164.81], // Em
  ];
  const barSeconds = (60 / bpm) * 4;
  const lpL = new Biquad("lowpass", 800, 0.9);
  const lpR = new Biquad("lowpass", 800, 0.9);
  const phases = new Float64Array(12);
  const detune = [-0.11, 0.07, 0.13, -0.05];
  const beat = 60 / bpm;
  const kickLp = new Biquad("lowpass", 120);
  let kickPhase = 0;
  let lastBeat = -1;

  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const bar = Math.floor(t / (barSeconds * 2));
    const chord = chords[bar % chords.length]!;
    const fade = Math.min(1, t / 1.5, (lengthSeconds - t) / 2.0);
    let l = 0;
    let r = 0;
    chord.forEach((f, k) => {
      for (let d = 0; d < 2; d++) {
        const idx = k * 4 + d;
        const freq = f * (1 + detune[(k + d) % 4]! / 100) * (d === 1 ? 2 : 1);
        phases[idx] = (phases[idx]! + freq / SAMPLE_RATE) % 1;
        const saw = phases[idx]! * 2 - 1;
        if (d === 0) l += saw;
        else r += saw;
      }
    });
    const cutoff = 500 + 450 * (0.5 + 0.5 * Math.sin((TWO_PI * t) / 11));
    if (i % 32 === 0) {
      lpL.set(cutoff);
      lpR.set(cutoff * 1.08);
    }
    // Soft four-on-the-floor pulse gives the edit forward motion without stealing focus.
    const beatIndex = Math.floor(t / beat);
    const tb = t - beatIndex * beat;
    if (beatIndex !== lastBeat) {
      kickPhase = 0;
      lastBeat = beatIndex;
    }
    kickPhase += (TWO_PI * (45 + 70 * Math.exp(-tb / 0.03))) / SAMPLE_RATE;
    const kick = kickLp.process(Math.sin(kickPhase) * envAD(tb, 0.002, 0.11));
    const air = (rand() * 2 - 1) * 0.004;
    left[i] = (lpL.process(l) * 0.09 + kick * 0.22 + air) * fade;
    right[i] = (lpR.process(r) * 0.09 + kick * 0.22 + air) * fade;
  }
  return { left, right };
}
