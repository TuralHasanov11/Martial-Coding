/**
 * Single source of truth for *when* things happen inside a scene.
 * Pure functions with no Remotion imports, so both the React scene components
 * (visuals) and src/audio/sound-design.ts (synthesized SFX) use the same numbers
 * and every sound lands exactly on its animation.
 */
import { type Timeline, wordKey } from "../src/captions/timeline";
import type { Scene } from "../src/storyboard/schema";

/** Frames for a scene's heading/title to animate in. */
export const ENTER_FRAMES = 12;
/** Frames used by scene-to-scene transitions (overlap at the start of a scene). */
export const TRANSITION_FRAMES = 10;
/** Frames the stat counter takes to count up. */
export const COUNT_FRAMES = 40;
/** Every video ends on the subscribe scene, this long. TAIL_SECONDS in src/captions/timeline.ts makes room for it. */
export const END_SCENE_SECONDS = 3.6;
/** What happens in the subscribe scene, in frames from its start. */
export const END_SCENE = {
  /** The belt starts to sweep in from both sides. */
  belt: 8,
  /** Both halves meet and the knot snaps tight. */
  knot: 20,
  /** The Like button is pressed. */
  like: 40,
  /** The Subscribe button is pressed. */
  subscribe: 56,
  /** Nothing moves from here on: Shorts loop, and this is the frame a viewer sees on pause. */
  settled: 78,
} as const;
/** Longest stretch without anything new appearing on screen. */
export const MAX_STATIC_SECONDS = 4.5;
/** Playback gain of the sound-design stem in the video (the narration plays at 1). */
export const SFX_VOLUME = 0.9;

export type CueKind = "whoosh" | "pop" | "tick" | "impact" | "riser" | "chime" | "type";

export interface Cue {
  /** Frame relative to the start of the scene (may be negative for pre-roll sounds). */
  frame: number;
  kind: CueKind;
  /** 0..1 relative loudness. */
  gain: number;
}

export interface ScenePlan {
  /** Frame (relative to the scene start) at which each item appears, in item order. */
  items: number[];
  /** Frame at which each callout (hook/stat/quote) pops in. */
  callouts: number[];
  /** Extra frames where a spotlight moves to the next item, wherever the screen would otherwise sit still. */
  beats: number[];
  /** Frames the scene is on screen; for the last scene this stops where the subscribe scene begins. */
  visibleFrames: number;
}

export function endSceneFrames(fps: number): number {
  return Math.round(END_SCENE_SECONDS * fps);
}

/** Sound cues of the subscribe scene, in frames from its start. */
export function endSceneCues(): Cue[] {
  return [
    { frame: 0, kind: "whoosh", gain: 0.6 },
    { frame: END_SCENE.knot, kind: "impact", gain: 0.7 },
    { frame: END_SCENE.like, kind: "pop", gain: 0.7 },
    { frame: END_SCENE.subscribe, kind: "chime", gain: 0.7 },
  ];
}

/** Item order used by every scene type (comparison: left title, left points, right title, right points). */
export function itemCount(scene: Scene): number {
  switch (scene.type) {
    case "bullets":
    case "icon_grid":
      return scene.items.length;
    case "steps":
      return scene.steps.length;
    case "bar_chart":
      return scene.bars.length;
    case "comparison":
      return 2 + scene.left.points.length + scene.right.points.length;
    case "code":
      return scene.code.split("\n").length;
    case "screen":
      return cuedElements(scene).length;
    case "diagram":
      return scene.rows.flat().length;
    case "outro":
      return 1;
    default:
      return 0;
  }
}

/** Indexes of the screen elements that get highlighted, in order; the scene's items are these highlights. */
export function cuedElements(scene: Extract<Scene, { type: "screen" }>): number[] {
  return scene.elements.flatMap((e, i) => (e.cue ? [i] : []));
}

/** Indexes of the two column titles inside a comparison's item order. */
export function comparisonTitleIndexes(scene: Extract<Scene, { type: "comparison" }>): [number, number] {
  return [0, 1 + scene.left.points.length];
}

/** The narration word(s) each item waits for, or null when the item has no cue. */
export function itemCues(scene: Scene): Array<string | null> {
  switch (scene.type) {
    case "bullets":
    case "icon_grid":
      return scene.items.map((i) => i.cue);
    case "steps":
      return scene.steps.map((s) => s.cue);
    case "bar_chart":
      return scene.bars.map((b) => b.cue);
    case "screen":
      return cuedElements(scene).map((i) => scene.elements[i]!.cue);
    case "diagram":
      return scene.rows.flat().map((b) => b.cue);
    case "comparison":
      return [scene.left.cue, ...scene.left.points.map(() => null), scene.right.cue, ...scene.right.points.map(() => null)];
    default:
      return new Array<null>(itemCount(scene)).fill(null);
  }
}

/** Frames between successive item reveals when nothing better is known, scaled to the scene length. */
export function staggerFrames(count: number, durationFrames: number): number {
  if (count <= 0) return 0;
  const budget = Math.max(0, durationFrames * 0.55 - ENTER_FRAMES);
  return Math.round(Math.min(18, Math.max(5, budget / count)));
}

/** Fallback reveal frame (relative to scene start) of item `index` of `count`. */
export function itemFrame(index: number, count: number, durationFrames: number): number {
  return ENTER_FRAMES + 6 + index * staggerFrames(count, durationFrames);
}

/**
 * Position of a cue (1-2 words) in the scene's spoken words, searching from `from`.
 * Matching ignores case and punctuation, like emphasis words.
 */
export function matchCue(cue: string, wordKeys: string[], from = 0): number {
  const want = cue.split(/\s+/).map(wordKey).filter(Boolean);
  if (want.length === 0) return -1;
  for (let i = Math.max(0, from); i + want.length <= wordKeys.length; i++) {
    if (want.every((w, j) => wordKeys[i + j] === w)) return i;
  }
  return -1;
}

/**
 * Plans one scene: items appear the moment the narrator names them (their cue word),
 * items without a matching cue are spread between their neighbours, and extra beats
 * are added wherever the screen would otherwise stay unchanged for too long.
 */
export function planScene(scene: Scene, sceneIndex: number, timeline: Timeline): ScenePlan {
  const { fps } = timeline;
  const timing = timeline.scenes[sceneIndex] ?? { startFrame: 0, durationFrames: 1 };
  const isLast = sceneIndex === timeline.scenes.length - 1;
  const visibleFrames = Math.max(1, timing.durationFrames - (isLast ? endSceneFrames(fps) : 0));
  const words = timeline.words.filter((w) => w.scene === sceneIndex);
  const rel = (seconds: number) => Math.round(seconds * fps) - timing.startFrame;

  const first = ENTER_FRAMES + 6;
  const last = Math.max(first, Math.min(Math.round(visibleFrames * 0.8), visibleFrames - 12));
  const n = itemCount(scene);

  let items: number[];
  if (scene.type === "outro") {
    // The call to action lands halfway through the outro.
    items = [Math.max(ENTER_FRAMES + 12, Math.round(visibleFrames * 0.5))];
  } else {
    const keys = words.map((w) => wordKey(w.text));
    const anchors: Array<number | null> = [];
    let from = 0;
    for (const cue of itemCues(scene)) {
      const at = cue ? matchCue(cue, keys, from) : -1;
      if (at < 0) {
        anchors.push(null);
        continue;
      }
      from = at + 1;
      // A named item appears when it is said, however late; only unnamed items are kept off the scene's tail.
      anchors.push(Math.min(visibleFrames - 8, Math.max(first, rel(words[at]!.start - 0.1))));
    }
    items = anchors.some((a) => a !== null) ? fillGaps(anchors, first, last) : Array.from({ length: n }, (_, i) => itemFrame(i, n, visibleFrames));
  }
  for (let i = 1; i < items.length; i++) items[i] = Math.max(items[i]!, items[i - 1]! + 4);
  items = items.map((f) => Math.min(f, visibleFrames - 1));

  const wordFrames = words.map((w) => rel(w.start));
  const callouts = planCallouts(scene, items, visibleFrames, wordFrames, fps);
  const beats = planBeats(scene, [...items, ...callouts], visibleFrames, wordFrames, fps);
  return { items, callouts, beats, visibleFrames };
}

/** Callouts are spread over the part of the scene after its own entrance animation. */
function planCallouts(scene: Scene, items: number[], visibleFrames: number, wordFrames: number[], fps: number): number[] {
  const n = hasCallouts(scene) ? scene.callouts.length : 0;
  if (n === 0) return [];
  const base = Math.max(...builtInEvents(scene, items)) + Math.round(fps * 0.6);
  const end = Math.round(visibleFrames * 0.85);
  if (end <= base) return Array.from({ length: n }, (_, k) => Math.min(visibleFrames - 1, base + k * 8));
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const ideal = base + ((end - base) * (k + 0.5)) / n;
    out.push(snap(ideal, wordFrames, Math.max(base, (out.at(-1) ?? -Infinity) + 8), end, fps));
  }
  return out;
}

/** Nearest spoken-word frame to `ideal` inside [lo, hi] and within 0.8 s, else `ideal`. */
function snap(ideal: number, wordFrames: number[], lo: number, hi: number, fps: number): number {
  const near = wordFrames.filter((f) => f >= lo && f <= hi && Math.abs(f - ideal) <= fps * 0.8).sort((x, y) => Math.abs(x - ideal) - Math.abs(y - ideal))[0];
  return Math.round(Math.max(lo, near ?? ideal));
}

/** Every frame at which something new appears in the scene, plus its end (for checking static stretches). */
export function changeFrames(scene: Scene, plan: ScenePlan): number[] {
  return [...builtInEvents(scene, plan.items), ...plan.callouts, ...plan.beats, plan.visibleFrames].sort((x, y) => x - y);
}

export function planScenes(scenes: Scene[], timeline: Timeline): ScenePlan[] {
  return scenes.map((s, i) => planScene(s, i, timeline));
}

/** Spreads unanchored items evenly between the anchored ones (or the scene edges). */
function fillGaps(anchors: Array<number | null>, first: number, last: number): number[] {
  const out = [...anchors] as number[];
  let i = 0;
  while (i < anchors.length) {
    if (anchors[i] !== null) {
      i++;
      continue;
    }
    let j = i;
    while (j < anchors.length && anchors[j] === null) j++;
    const k = j - i;
    const prev = i > 0 ? anchors[i - 1]! : null;
    const next = j < anchors.length ? anchors[j]! : null;
    for (let m = 0; m < k; m++) {
      if (prev !== null && next !== null) out[i + m] = Math.round(prev + ((next - prev) * (m + 1)) / (k + 1));
      else if (next !== null) out[i + m] = Math.round(first + ((next - first) * m) / k);
      else out[i + m] = Math.round(prev! + ((last - prev!) * (m + 1)) / k);
    }
    i = j;
  }
  return out;
}

/** Frames at which a scene's own animation shows something new (used to find static stretches). */
function builtInEvents(scene: Scene, items: number[]): number[] {
  const events = [0, ...items];
  if (scene.type === "stat") events.push(ENTER_FRAMES + COUNT_FRAMES);
  if (scene.type === "hook" && scene.subline) events.push(ENTER_FRAMES + 10);
  return events;
}

function planBeats(scene: Scene, items: number[], visibleFrames: number, wordFrames: number[], fps: number): number[] {
  const maxGap = Math.round(MAX_STATIC_SECONDS * fps);
  const events = [...builtInEvents(scene, items), visibleFrames].sort((a, b) => a - b);
  const beats: number[] = [];
  for (let e = 1; e < events.length; e++) {
    const a = events[e - 1]!;
    const b = events[e]!;
    if (b - a <= maxGap) continue;
    // Greedy: each beat snaps to a nearby spoken word (so it lands on the rhythm of the voice),
    // but only inside the window that still lets the remaining beats keep every gap <= maxGap.
    let cur = a;
    while (b - cur > maxGap) {
      const left = Math.ceil((b - cur) / maxGap) - 1;
      const ideal = cur + (b - cur) / (left + 1);
      const lo = Math.max(cur + Math.round(fps * 0.6), b - left * maxGap);
      const hi = Math.min(cur + maxGap, b - Math.round(fps * 0.6));
      const at = Math.min(hi, snap(ideal, wordFrames, lo, hi, fps));
      beats.push(at);
      cur = at;
    }
  }
  return beats.sort((x, y) => x - y);
}

/** Which item a spotlight beat highlights at `frame` (-1 = none yet), cycling through the items. */
export function spotlightIndex(frame: number, beats: number[], itemsCount: number): number {
  if (itemsCount <= 0) return -1;
  let k = -1;
  for (const b of beats) if (frame >= b) k++;
  return k < 0 ? -1 : k % itemsCount;
}

/** Sound cues for one scene, derived from the same plan the visuals use. */
export function sceneCues(scene: Scene, sceneIndex: number, plan: ScenePlan): Cue[] {
  const cues: Cue[] = [];
  if (sceneIndex > 0) cues.push({ frame: -6, kind: "whoosh", gain: 0.7 });
  switch (scene.type) {
    case "hook":
      cues.push({ frame: 0, kind: "impact", gain: 1 });
      cues.push({ frame: Math.max(ENTER_FRAMES, plan.visibleFrames - 28), kind: "riser", gain: 0.45 });
      break;
    case "stat":
      cues.push({ frame: ENTER_FRAMES + COUNT_FRAMES, kind: "impact", gain: 0.8 });
      break;
    case "bar_chart":
    case "bullets":
    case "icon_grid":
    case "steps":
    case "screen":
    case "diagram":
      for (const f of plan.items) cues.push({ frame: f, kind: "pop", gain: 0.55 });
      break;
    case "comparison": {
      const titles = comparisonTitleIndexes(scene);
      plan.items.forEach((f, i) => cues.push(titles.includes(i) ? { frame: f, kind: "impact", gain: 0.5 } : { frame: f, kind: "tick", gain: 0.5 }));
      break;
    }
    case "code":
      for (const f of plan.items) cues.push({ frame: f, kind: "type", gain: 0.35 });
      break;
    case "quote":
      cues.push({ frame: ENTER_FRAMES, kind: "tick", gain: 0.5 });
      break;
    case "outro":
      cues.push({ frame: plan.items[0] ?? ENTER_FRAMES, kind: "chime", gain: 0.7 });
      break;
  }
  for (const f of plan.callouts) cues.push({ frame: f, kind: "pop", gain: 0.4 });
  for (const b of plan.beats) cues.push({ frame: b, kind: "tick", gain: 0.3 });
  return cues.filter((c) => c.frame < plan.visibleFrames);
}

export function hasCallouts(scene: Scene): scene is Extract<Scene, { callouts: string[] }> {
  return "callouts" in scene && scene.callouts.length > 0;
}
