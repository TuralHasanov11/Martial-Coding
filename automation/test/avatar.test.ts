import { describe, expect, it } from "vitest";
import {
  BLINK_SECONDS,
  blinkAmount,
  breath,
  FIRST_BLINK_SECONDS,
  HOP_SECONDS,
  hopAmount,
  mouthOpen,
  NOD_SECONDS,
  nodAmount,
  SYLLABLE_SECONDS,
} from "../remotion/avatar-motion";

const words = [
  { start: 1.0, end: 1.34, emphasis: false }, // two syllables
  { start: 1.4, end: 1.57, emphasis: true }, // one syllable
  { start: 2.0, end: 2.5, emphasis: false },
];

describe("mouthOpen", () => {
  it("keeps the mouth shut in pauses and at the very edges of a word", () => {
    expect(mouthOpen(0.5, words)).toBe(0);
    expect(mouthOpen(1.37, words)).toBe(0);
    expect(mouthOpen(1.0, words)).toBe(0);
    expect(mouthOpen(1.34, words)).toBe(0); // end is exclusive
    expect(mouthOpen(3, words)).toBe(0);
    expect(mouthOpen(1, [])).toBe(0);
  });

  it("opens and closes once per estimated syllable", () => {
    // 0.34 s is two syllables: open at 1/4 and 3/4, closed in the middle.
    expect(mouthOpen(1.085, words)).toBeCloseTo(1, 5);
    expect(mouthOpen(1.17, words)).toBeCloseTo(0, 5);
    expect(mouthOpen(1.255, words)).toBeCloseTo(1, 5);
    // A word shorter than one syllable still opens once.
    expect(mouthOpen(1.4 + 0.085, words)).toBeCloseTo(1, 5);
    expect(Math.round(0.34 / SYLLABLE_SECONDS)).toBe(2);
  });

  it("stays within 0..1 everywhere", () => {
    for (let t = 0; t < 3; t += 1 / 30) {
      const v = mouthOpen(t, words);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe("blinkAmount", () => {
  it("does not blink during the entrance", () => {
    for (let t = 0; t < FIRST_BLINK_SECONDS; t += 1 / 30) expect(blinkAmount(t)).toBe(0);
  });

  it("closes fully mid-blink and is open again right after", () => {
    expect(blinkAmount(FIRST_BLINK_SECONDS + BLINK_SECONDS / 2)).toBeCloseTo(1, 5);
    expect(blinkAmount(FIRST_BLINK_SECONDS + BLINK_SECONDS + 0.01)).toBe(0);
  });

  it("blinks every 2.8 to 5 seconds over a long video, the same way each render", () => {
    const starts: number[] = [];
    let wasOpen = true;
    for (let f = 0; f < 60 * 30; f++) {
      const closed = blinkAmount(f / 30) > 0;
      if (closed && wasOpen) starts.push(f / 30);
      wasOpen = !closed;
    }
    expect(starts.length).toBeGreaterThan(10);
    for (let i = 1; i < starts.length; i++) {
      const gap = starts[i]! - starts[i - 1]!;
      expect(gap).toBeGreaterThan(2.7);
      expect(gap).toBeLessThan(5.1);
    }
    expect(new Set(starts.slice(1).map((s, i) => (s - starts[i]!).toFixed(2))).size).toBeGreaterThan(2);
  });
});

describe("nodAmount", () => {
  it("nods only after an emphasis word starts, then settles", () => {
    expect(nodAmount(1.2, words)).toBe(0); // before the emphasis word
    expect(nodAmount(1.4 + NOD_SECONDS * 0.4, words)).toBeGreaterThan(0.5);
    expect(nodAmount(1.4 + NOD_SECONDS, words)).toBe(0);
    expect(nodAmount(5, words)).toBe(0);
  });
});

describe("hopAmount", () => {
  it("hops on scene changes but not at the start of the video", () => {
    const starts = [0, 4, 9];
    expect(hopAmount(0.1, starts)).toBe(0);
    expect(hopAmount(4 + HOP_SECONDS * 0.4, starts)).toBeGreaterThan(0.5);
    expect(hopAmount(4 + HOP_SECONDS, starts)).toBe(0);
    expect(hopAmount(9.1, starts)).toBeGreaterThan(0);
  });
});

describe("breath", () => {
  it("is a slow cycle between -1 and 1", () => {
    expect(breath(0)).toBe(0);
    for (let t = 0; t < 10; t += 0.1) expect(Math.abs(breath(t))).toBeLessThanOrEqual(1);
  });
});
