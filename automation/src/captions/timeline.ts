export interface TimedWord {
  text: string;
  start: number;
  end: number;
  /** Index of the scene this word belongs to. */
  scene: number;
  /** True when the word matches one of the scene's emphasis words. */
  emphasis: boolean;
}

export interface SceneTiming {
  startFrame: number;
  durationFrames: number;
}

export interface Timeline {
  fps: number;
  totalFrames: number;
  /** Seconds of silence before narration starts (hook visuals get a beat to land). */
  leadIn: number;
  scenes: SceneTiming[];
  words: TimedWord[];
}

/** A spoken word as produced by the narrator (times relative to the narration audio). */
export interface RawWord {
  scene: number;
  text: string;
  start: number;
  end: number;
}

/** Silence before the narration starts. */
export const LEAD_IN_SECONDS = 0.35;
/** Silence after the narration: a short breath, then the subscribe scene (END_SCENE_SECONDS in remotion/timing.ts). */
export const TAIL_SECONDS = 3.9;

export interface TimelineInput {
  sceneCount: number;
  sceneEmphasis: string[][];
  words: RawWord[];
  audioDuration: number;
  fps: number;
  leadIn?: number;
  tail?: number;
}

/** Lower-cases and strips punctuation for emphasis matching. */
export function wordKey(word: string): string {
  return word
    .toLocaleLowerCase("en-US")
    .replace(/[^\p{L}\p{N}.%]+/gu, "")
    .replace(/\.$/, "");
}

/**
 * Turns word timings into per-scene frame ranges.
 * Scene i starts just before its first word (scene 0 at frame 0); each scene runs
 * until the next one begins and the last one also covers the subscribe scene.
 */
export function buildTimeline(input: TimelineInput): Timeline {
  const { sceneCount, sceneEmphasis, audioDuration, fps } = input;
  const leadIn = input.leadIn ?? LEAD_IN_SECONDS;
  const tail = input.tail ?? TAIL_SECONDS;

  const words: TimedWord[] = input.words.map((w) => {
    const emphasis = new Set((sceneEmphasis[w.scene] ?? []).map(wordKey).filter(Boolean));
    const start = w.start + leadIn;
    return { text: w.text, scene: w.scene, start, end: Math.max(w.end + leadIn, start + 0.05), emphasis: emphasis.has(wordKey(w.text)) };
  });

  const totalFrames = Math.ceil((leadIn + audioDuration + tail) * fps);
  const starts: number[] = [];
  for (let s = 0; s < sceneCount; s++) {
    if (s === 0) {
      starts.push(0);
      continue;
    }
    const first = words.find((w) => w.scene === s);
    // Start the visual a few frames before the voice so the transition lands on the word.
    const candidate = first ? Math.max(0, Math.round((first.start - 0.15) * fps)) : (starts[s - 1] ?? 0) + 1;
    starts.push(Math.max(candidate, (starts[s - 1] ?? 0) + 1));
  }

  const scenes = starts.map((startFrame, s) => {
    const next = starts[s + 1] ?? totalFrames;
    return { startFrame, durationFrames: Math.max(1, next - startFrame) };
  });

  return { fps, totalFrames: Math.max(totalFrames, (starts.at(-1) ?? 0) + 1), leadIn, scenes, words };
}

/** Rough narration estimate (used for silent previews): ~14.5 characters per second of English speech. */
export function estimateWords(sceneTexts: string[], charsPerSecond = 14.5, scenePause = 0.42): { words: RawWord[]; duration: number } {
  const words: RawWord[] = [];
  let t = 0;
  sceneTexts.forEach((text, scene) => {
    for (const token of text.split(/\s+/).filter(Boolean)) {
      const d = (token.length + 1) / charsPerSecond;
      words.push({ scene, text: token, start: t, end: t + d * 0.92 });
      t += d;
    }
    if (scene < sceneTexts.length - 1) t += scenePause;
  });
  return { words, duration: t };
}

export interface CaptionToken {
  text: string;
  startMs: number;
  endMs: number;
  timestampMs: number;
  confidence: number | null;
}

/** Remotion `Caption` objects; each word carries a leading space as @remotion/captions requires. */
export function toCaptions(words: TimedWord[]): CaptionToken[] {
  return words.map((w, i) => ({
    text: `${i === 0 ? "" : " "}${w.text}`,
    startMs: Math.round(w.start * 1000),
    endMs: Math.round(w.end * 1000),
    timestampMs: Math.round(((w.start + w.end) / 2) * 1000),
    confidence: null,
  }));
}

/** SRT for YouTube: lines of up to ~32 characters / 2.8 s, never crossing scene boundaries. */
export function toSrt(words: TimedWord[], maxChars = 32, maxSeconds = 2.8): string {
  const cues: Array<{ start: number; end: number; text: string }> = [];
  let current: TimedWord[] = [];
  const flush = () => {
    if (!current.length) return;
    cues.push({ start: current[0]!.start, end: current.at(-1)!.end, text: current.map((w) => w.text).join(" ") });
    current = [];
  };
  for (const w of words) {
    const text = [...current, w].map((x) => x.text).join(" ");
    const tooLong = current.length > 0 && (text.length > maxChars || w.end - current[0]!.start > maxSeconds);
    const newScene = current.length > 0 && current[0]!.scene !== w.scene;
    if (tooLong || newScene) flush();
    current.push(w);
    if (/[.!?…]$/.test(w.text)) flush();
  }
  flush();
  return cues
    .map((c, i) => {
      const end = Math.max(c.end, c.start + 0.3);
      const nextStart = cues[i + 1]?.start;
      return `${i + 1}\n${srtTime(c.start)} --> ${srtTime(nextStart !== undefined ? Math.min(end, nextStart) : end)}\n${c.text}\n`;
    })
    .join("\n");
}

export function srtTime(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const r = ms % 1000;
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(r, 3)}`;
}
