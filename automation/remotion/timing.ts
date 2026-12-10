/**
 * Single source of truth for *when* things happen inside a scene.
 * Pure functions with no Remotion imports, so both the React scene components
 * (visuals) and src/audio/sound-design.ts (synthesized SFX) use the same numbers
 * and every sound lands exactly on its animation.
 */
import type { Scene } from "../src/storyboard/schema";

/** Frames for a scene's heading/title to animate in. */
export const ENTER_FRAMES = 12;
/** Frames used by scene-to-scene transitions (overlap at the start of a scene). */
export const TRANSITION_FRAMES = 10;
/** Frames the stat counter takes to count up. */
export const COUNT_FRAMES = 40;

export type CueKind = "whoosh" | "pop" | "tick" | "impact" | "riser" | "chime" | "type";

export interface Cue {
  /** Frame relative to the start of the scene (may be negative for pre-roll sounds). */
  frame: number;
  kind: CueKind;
  /** 0..1 relative loudness. */
  gain: number;
}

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
    default:
      return 0;
  }
}

/** Frames between successive item reveals, scaled to the scene length. */
export function staggerFrames(count: number, durationFrames: number): number {
  if (count <= 0) return 0;
  const budget = Math.max(0, durationFrames * 0.55 - ENTER_FRAMES);
  return Math.round(Math.min(18, Math.max(5, budget / count)));
}

/** Frame (relative to scene start) at which item `index` of `count` appears. */
export function itemFrame(index: number, count: number, durationFrames: number): number {
  return ENTER_FRAMES + 6 + index * staggerFrames(count, durationFrames);
}

/** Sound cues for one scene, derived from the same timing the visuals use. */
export function sceneCues(scene: Scene, sceneIndex: number, durationFrames: number): Cue[] {
  const cues: Cue[] = [];
  if (sceneIndex > 0) cues.push({ frame: -6, kind: "whoosh", gain: 0.7 });
  const n = itemCount(scene);
  switch (scene.type) {
    case "hook":
      cues.push({ frame: 0, kind: "impact", gain: 1 });
      cues.push({ frame: Math.max(ENTER_FRAMES, durationFrames - 28), kind: "riser", gain: 0.45 });
      break;
    case "stat":
      cues.push({ frame: ENTER_FRAMES + COUNT_FRAMES, kind: "impact", gain: 0.8 });
      break;
    case "bar_chart":
    case "bullets":
    case "icon_grid":
    case "steps":
      for (let i = 0; i < n; i++) cues.push({ frame: itemFrame(i, n, durationFrames), kind: "pop", gain: 0.55 });
      break;
    case "comparison":
      cues.push({ frame: itemFrame(0, n, durationFrames), kind: "impact", gain: 0.5 });
      for (let i = 2; i < n; i++) cues.push({ frame: itemFrame(i, n, durationFrames), kind: "tick", gain: 0.5 });
      break;
    case "code":
      for (let i = 0; i < n; i++) cues.push({ frame: itemFrame(i, n, durationFrames), kind: "type", gain: 0.35 });
      break;
    case "quote":
      cues.push({ frame: ENTER_FRAMES, kind: "tick", gain: 0.5 });
      break;
    case "outro":
      cues.push({ frame: ENTER_FRAMES, kind: "chime", gain: 0.7 });
      break;
  }
  return cues.filter((c) => c.frame < durationFrames);
}
