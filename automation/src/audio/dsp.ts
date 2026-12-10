/**
 * Tiny, dependency-free DSP toolkit for procedural sound design.
 * Everything is deterministic: noise comes from a seeded PRNG so the same
 * video always gets byte-identical sound.
 */

export const SAMPLE_RATE = 48_000;
const TAU = Math.PI * 2;

/** mulberry32: small, fast, seedable PRNG returning [0, 1). */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** RBJ biquad filter (direct form I) with per-sample cutoff support. */
export class Biquad {
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;

  constructor(
    private readonly type: "lowpass" | "highpass" | "bandpass",
    freq: number,
    private readonly q = 0.707,
  ) {
    this.set(freq);
  }

  set(freq: number): void {
    const f = Math.min(Math.max(freq, 10), SAMPLE_RATE * 0.45);
    const w0 = (TAU * f) / SAMPLE_RATE;
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * this.q);
    let b0: number, b1: number, b2: number;
    if (this.type === "lowpass") {
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = (1 - cos) / 2;
    } else if (this.type === "highpass") {
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
    } else {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
    }
    const a0 = 1 + alpha;
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  process(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** Attack/decay envelope with exponential decay, t in seconds. */
export function envAD(t: number, attack: number, decay: number): number {
  if (t < 0) return 0;
  if (t < attack) return t / attack;
  return Math.exp(-(t - attack) / decay);
}

/** Smooth bell envelope over [0, length]. */
export function envBell(t: number, length: number, peakAt = 0.5): number {
  if (t < 0 || t > length) return 0;
  const p = t / length;
  return p < peakAt ? Math.sin((p / peakAt) * (Math.PI / 2)) ** 2 : Math.cos(((p - peakAt) / (1 - peakAt)) * (Math.PI / 2)) ** 2;
}

/** A stereo buffer of float samples. */
export class StereoBuffer {
  readonly left: Float32Array;
  readonly right: Float32Array;

  constructor(readonly length: number) {
    this.left = new Float32Array(length);
    this.right = new Float32Array(length);
  }

  /** Mixes a mono signal at `startSample`, with constant-power panning (-1..1). */
  mix(signal: Float32Array, startSample: number, gain: number, pan = 0): void {
    const angle = ((pan + 1) / 2) * (Math.PI / 2);
    const gl = Math.cos(angle) * gain;
    const gr = Math.sin(angle) * gain;
    for (let i = 0; i < signal.length; i++) {
      const j = startSample + i;
      if (j < 0) continue;
      if (j >= this.length) break;
      this.left[j]! += signal[i]! * gl;
      this.right[j]! += signal[i]! * gr;
    }
  }
}

/** Simple feedback-delay "room" to glue effects together (Schroeder-style). */
export function addReverb(buf: StereoBuffer, wet = 0.18): void {
  const combs = [1557, 1617, 1491, 1422].map((d) => Math.round((d * SAMPLE_RATE) / 44_100));
  for (const [ch, data] of [buf.left, buf.right].entries()) {
    const out = new Float32Array(data.length);
    for (const [k, delay] of combs.entries()) {
      const d = delay + ch * 23 + k * 7;
      const line = new Float32Array(d);
      let idx = 0;
      let lp = 0;
      for (let i = 0; i < data.length; i++) {
        const y = line[idx]!;
        lp = y * 0.6 + lp * 0.4;
        line[idx] = data[i]! + lp * 0.78;
        out[i]! += y;
        idx = (idx + 1) % d;
      }
    }
    for (let i = 0; i < data.length; i++) data[i] = data[i]! + (out[i]! / combs.length) * wet;
  }
}

/** Soft clip + peak normalize to `ceilingDb`. */
export function master(buf: StereoBuffer, ceilingDb = -1): void {
  let peak = 0;
  for (const data of [buf.left, buf.right]) {
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.tanh(data[i]! * 1.2) / Math.tanh(1.2);
      peak = Math.max(peak, Math.abs(data[i]!));
    }
  }
  const target = 10 ** (ceilingDb / 20);
  if (peak > target) {
    const g = target / peak;
    for (const data of [buf.left, buf.right]) for (let i = 0; i < data.length; i++) data[i] = data[i]! * g;
  }
}

export const seconds = (s: number) => Math.round(s * SAMPLE_RATE);
export const TWO_PI = TAU;
