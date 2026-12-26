/**
 * When the presenter avatar moves. Pure functions of time with no Remotion imports,
 * like timing.ts, so every motion is deterministic (the same frame always renders the
 * same pose) and testable. All times are in seconds on the video timeline.
 */

/** Rough length of one spoken syllable: the mouth opens and closes once per syllable. */
export const SYLLABLE_SECONDS = 0.17;
/** How long one blink takes, closed and open again. */
export const BLINK_SECONDS = 0.16;
/** No blink before this, so the entrance reads cleanly. */
export const FIRST_BLINK_SECONDS = 1.2;
/** A nod (and brow raise) after an emphasis word starts. */
export const NOD_SECONDS = 0.6;
/** One breath: the slow idle bob. */
export const BREATH_SECONDS = 3.6;
/** The hop when a new scene starts. */
export const HOP_SECONDS = 0.45;

export interface SpokenWord {
  start: number;
  end: number;
  emphasis: boolean;
}

/** The word being spoken at `t`, or undefined in a pause. `words` is sorted and non-overlapping. */
function wordAt<W extends SpokenWord>(t: number, words: readonly W[]): W | undefined {
  let lo = 0;
  let hi = words.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const w = words[mid]!;
    if (t < w.start) hi = mid - 1;
    else if (t >= w.end) lo = mid + 1;
    else return w;
  }
  return undefined;
}

/** How open the mouth is (0 closed, 1 wide): one open-close per estimated syllable while a word is spoken. */
export function mouthOpen(t: number, words: readonly SpokenWord[]): number {
  const w = wordAt(t, words);
  if (!w) return 0;
  const duration = w.end - w.start;
  const syllables = Math.max(1, Math.round(duration / SYLLABLE_SECONDS));
  const p = ((t - w.start) / duration) * syllables;
  return Math.sin(Math.PI * (p - Math.floor(p)));
}

/** Gap before blink k: 2.8 to 5 seconds, varied but fixed, so blinks never look mechanical or random per render. */
function blinkGap(k: number): number {
  return 2.8 + (((k * 7919) % 13) / 12) * 2.2;
}

/** How closed the eyes are (0 open, 1 shut). */
export function blinkAmount(t: number): number {
  let start = FIRST_BLINK_SECONDS;
  for (let k = 0; start <= t; k++) {
    if (t < start + BLINK_SECONDS) return Math.sin((Math.PI * (t - start)) / BLINK_SECONDS);
    start += blinkGap(k);
  }
  return 0;
}

/** A 0..1..0 pulse that rises fast and settles, for `length` seconds after `since`. */
function pulse(t: number, since: number, length: number): number {
  const p = (t - since) / length;
  if (p < 0 || p >= 1) return 0;
  return Math.sin(Math.PI * p) * (1 - p * 0.5);
}

/** Nod strength (0..1) after the latest emphasis word began; the brows lift with it. */
export function nodAmount(t: number, words: readonly SpokenWord[]): number {
  let latest = -Infinity;
  for (const w of words) {
    if (w.start > t) break;
    if (w.emphasis) latest = w.start;
  }
  return pulse(t, latest, NOD_SECONDS);
}

/** Hop strength (0..1) right after a scene change; the first scene is the entrance, not a hop. */
export function hopAmount(t: number, sceneStarts: readonly number[]): number {
  let latest = -Infinity;
  for (const s of sceneStarts.slice(1)) {
    if (s > t) break;
    latest = s;
  }
  return pulse(t, latest, HOP_SECONDS);
}

/** Idle breathing, -1..1. */
export function breath(t: number): number {
  return Math.sin((2 * Math.PI * t) / BREATH_SECONDS);
}
