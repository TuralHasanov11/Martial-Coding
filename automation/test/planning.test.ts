import { describe, expect, it } from "vitest";
import { fitFontSize, fitMonoSize } from "../remotion/fit";
import { sampleProps, sampleStoryboard } from "../remotion/sample";
import {
  END_SCENE,
  changeFrames,
  endSceneCues,
  endSceneFrames,
  MAX_STATIC_SECONDS,
  matchCue,
  planScene,
  planScenes,
  sceneCues,
  spotlightIndex,
} from "../remotion/timing";
import { balanceSfxUnderVoice, decodeWavMono, SFX_HEADROOM_DB, windowLevels } from "../src/audio/loudness";
import { StereoBuffer } from "../src/audio/dsp";
import { encodeWav16 } from "../src/audio/wav";
import { buildTimeline, type RawWord, wordKey } from "../src/captions/timeline";
import { type Scene, StoryboardSchema } from "../src/storyboard/schema";
import { restoreWords, speakToken, toSpoken } from "../src/tts/lexicon";
import { restoreSceneWords } from "../src/tts/narrator";

const { timeline } = sampleProps;
const scenes = sampleStoryboard.scenes;
const fps = timeline.fps;

/** Frame, relative to its scene start, at which `text` is first spoken in scene `s`. */
function spokenAt(s: number, text: string): number {
  const w = timeline.words.find((x) => x.scene === s && wordKey(x.text) === wordKey(text))!;
  return Math.round((w.start - 0.1) * fps) - timeline.scenes[s]!.startFrame;
}

/** Longest stretches without anything new on screen. */
function staticGaps(scene: Scene, plan: ReturnType<typeof planScene>): number[] {
  const events = changeFrames(scene, plan);
  return events.slice(1).map((e, i) => e - events[i]!);
}

describe("item reveals follow the narration", () => {
  it("shows each bullet when the narrator says its cue word", () => {
    const plan = planScene(scenes[2]!, 2, timeline);
    expect(plan.items).toEqual([spokenAt(2, "summaries"), spokenAt(2, "database"), spokenAt(2, "browser")]);
  });

  it("places an item whose cue is never spoken between its neighbours", () => {
    const plan = planScene(scenes[3]!, 3, timeline); // bar chart; "GPT-6" is not in the narration
    const [haiku55, luna, haiku45] = plan.items;
    expect(haiku55).toBe(spokenAt(3, "Haiku"));
    expect(luna!).toBeGreaterThan(haiku55!);
    expect(luna!).toBeLessThan(haiku45!);
  });

  it("matches cues ignoring case and punctuation, searching forward", () => {
    const keys = ["on", "terminal-bench", "haiku", "five", "scores", "haiku", "four"].map(wordKey);
    expect(matchCue("Haiku five", keys)).toBe(2);
    expect(matchCue("Haiku four.", keys)).toBe(5);
    expect(matchCue("haiku", keys, 3)).toBe(5);
    expect(matchCue("GPT-6", keys)).toBe(-1);
  });

  it("falls back to an even stagger when no cue matches", () => {
    const bullets = scenes[2] as Extract<Scene, { type: "bullets" }>;
    const noCues = { ...bullets, items: bullets.items.map((i) => ({ ...i, cue: "nowhere" })) };
    const plan = planScene(noCues, 2, timeline);
    expect(plan.items[0]).toBeLessThan(plan.items[1]!);
    expect(plan.items[1]).toBeLessThan(plan.items[2]!);
  });
});

describe("the screen never sits still too long", () => {
  // One 14-second stat scene followed by a short outro.
  const words: RawWord[] = [];
  for (let i = 0; i < 35; i++) words.push({ scene: 0, text: `w${i}`, start: i * 0.4, end: i * 0.4 + 0.3 });
  words.push({ scene: 1, text: "Bye.", start: 14.5, end: 15 });
  const tl = buildTimeline({ sceneCount: 2, sceneEmphasis: [[], []], words, audioDuration: 15, fps: 30 });
  const stat = scenes[1] as Extract<Scene, { type: "stat" }>;

  it("adds beats to a long stat scene without callouts", () => {
    const scene = { ...stat, callouts: [] };
    const plan = planScene(scene, 0, tl);
    expect(plan.beats.length).toBeGreaterThan(0);
    expect(Math.max(...staticGaps(scene, plan))).toBeLessThanOrEqual(MAX_STATIC_SECONDS * 30);
  });

  it("spreads callouts over the scene and still keeps every gap short", () => {
    const scene = { ...stat, callouts: ["vs Haiku 4.5", "on average"] };
    const plan = planScene(scene, 0, tl);
    expect(plan.callouts).toHaveLength(2);
    expect(plan.callouts[0]).toBeLessThan(plan.callouts[1]!);
    expect(Math.max(...staticGaps(scene, plan))).toBeLessThanOrEqual(MAX_STATIC_SECONDS * 30);
  });

  it("keeps every sample scene within the static limit", () => {
    planScenes(scenes, timeline).forEach((plan, i) => expect(Math.max(...staticGaps(scenes[i]!, plan))).toBeLessThanOrEqual(MAX_STATIC_SECONDS * fps));
  });

  it("cycles the spotlight through the items at each beat", () => {
    expect(spotlightIndex(5, [10, 20, 30], 2)).toBe(-1);
    expect([10, 25, 30].map((f) => spotlightIndex(f, [10, 20, 30], 2))).toEqual([0, 1, 0]);
  });
});

describe("subscribe scene", () => {
  it("starts after the last word, once the outro has left the screen", () => {
    const plans = planScenes(scenes, timeline);
    const last = timeline.scenes.at(-1)!;
    expect(plans.at(-1)!.visibleFrames).toBe(last.durationFrames - endSceneFrames(fps));
    const endStart = timeline.totalFrames - endSceneFrames(fps);
    const lastWordEnd = Math.max(...timeline.words.map((w) => w.end)) * fps;
    expect(endStart).toBeGreaterThanOrEqual(lastWordEnd);
  });

  it("ties the belt, then presses Like, then Subscribe, and holds still for the last second", () => {
    const { belt, knot, like, subscribe, settled } = END_SCENE;
    expect([belt, knot, like, subscribe, settled]).toEqual([...[belt, knot, like, subscribe, settled]].sort((a, b) => a - b));
    expect(endSceneFrames(fps) - settled).toBeGreaterThanOrEqual(fps);
  });

  it("plays a sound on the knot and on each button press", () => {
    const at = (kind: string) => endSceneCues().filter((c) => c.kind === kind).map((c) => c.frame);
    expect(at("impact")).toEqual([END_SCENE.knot]);
    expect(at("pop")).toEqual([END_SCENE.like]);
    expect(at("chime")).toEqual([END_SCENE.subscribe]);
  });
});

describe("sound cues follow the same plan", () => {
  it("pops each bullet at its reveal and never plays past the visible part", () => {
    const plans = planScenes(scenes, timeline);
    const cues = sceneCues(scenes[2]!, 2, plans[2]!);
    expect(cues[0]).toMatchObject({ kind: "whoosh", frame: -6 });
    expect(cues.filter((c) => c.kind === "pop").map((c) => c.frame)).toEqual(plans[2]!.items);
    scenes.forEach((s, i) => {
      for (const c of sceneCues(s, i, plans[i]!)) expect(c.frame).toBeLessThan(plans[i]!.visibleFrames);
    });
    expect(sceneCues(scenes[0]!, 0, plans[0]!).some((c) => c.kind === "whoosh")).toBe(false);
  });
});

describe("text fitting", () => {
  it("keeps short text at the maximum size", () => {
    expect(fitFontSize("Haiku 5.5", { max: 120, min: 80, width: 860, maxLines: 2 })).toBe(120);
  });
  it("shrinks long text but never below the minimum", () => {
    const long = "This heading is much longer than anything that fits on two lines at the biggest size";
    const size = fitFontSize(long, { max: 76, min: 52, width: 860, maxLines: 2 });
    expect(size).toBeLessThan(76);
    expect(size).toBeGreaterThanOrEqual(52);
    expect(fitFontSize("x ".repeat(200), { max: 76, min: 52, width: 860, maxLines: 2 })).toBe(52);
  });
  it("sizes code by its longest line", () => {
    expect(fitMonoSize(["short"], { max: 40, min: 26, width: 800 })).toBe(40);
    expect(fitMonoSize(["x".repeat(45)], { max: 40, min: 26, width: 800 })).toBe(29);
  });
});

describe("pronunciation list", () => {
  it("rewrites only the spoken text and keeps punctuation", () => {
    expect(toSpoken("Built with C# and .NET.").spoken).toBe("Built with C sharp and dot net.");
    expect(speakToken("(MCP),")).toBe("(M C P),");
    expect(speakToken("vs")).toBe("vs");
    expect(speakToken("Claude")).toBe("Claude");
  });

  it("maps timed spoken words back to the original spelling", () => {
    const original = "Use C# today.";
    const { spans } = toSpoken(original);
    const spokenWords = ["Use", "C", "sharp", "today."].map((text, i) => ({ text, start: i, end: i + 0.5, scene: 0 }));
    expect(restoreWords(original, spans, spokenWords)).toEqual([
      { text: "Use", start: 0, end: 0.5, scene: 0 },
      { text: "C#", start: 1, end: 2.5, scene: 0 },
      { text: "today.", start: 3, end: 3.5, scene: 0 },
    ]);
    expect(restoreWords(original, spans, spokenWords.slice(1))).toBeNull();
  });

  it("restores scene by scene and keeps the spoken words when counts disagree", () => {
    const scs = [{ narration: "Hi MCP." }, { narration: "Bye." }] as Scene[];
    const spoken = scs.map((s) => toSpoken(s.narration));
    const words = [
      { scene: 0, text: "Hi", start: 0, end: 0.2 },
      { scene: 0, text: "M", start: 0.3, end: 0.4 },
      { scene: 0, text: "C", start: 0.4, end: 0.5 },
      { scene: 0, text: "P.", start: 0.5, end: 0.6 },
      { scene: 1, text: "Bye.", start: 1, end: 1.2 },
    ];
    expect(restoreSceneWords(scs, spoken, words).map((w) => w.text)).toEqual(["Hi", "MCP.", "Bye."]);
  });
});

describe("sound effects stay under the voice", () => {
  const sine = (seconds: number, amp: number) => {
    const b = new StereoBuffer(48000 * seconds);
    for (let i = 0; i < b.length; i++) b.left[i] = b.right[i] = amp * Math.sin((2 * Math.PI * 220 * i) / 48000);
    return b;
  };

  it("decodes the WAV files the pipeline writes", () => {
    const decoded = decodeWavMono(encodeWav16(sine(1, 0.5), 48000));
    expect(decoded.sampleRate).toBe(48000);
    expect(decoded.samples.length).toBe(48000);
    expect(Math.max(...decoded.samples)).toBeCloseTo(0.5, 2);
  });

  it("turns loud effects down to the headroom and leaves quiet ones alone", () => {
    const voice = windowLevels(sine(2, 0.3).left, 48000);
    const loud = balanceSfxUnderVoice(voice, windowLevels(sine(2, 0.3).left, 48000), 0.9);
    expect(loud.gain).toBeLessThan(1);
    expect(loud.sfxDb + 20 * Math.log10(loud.gain)).toBeCloseTo(loud.voiceDb - SFX_HEADROOM_DB, 1);
    const quiet = balanceSfxUnderVoice(voice, windowLevels(sine(2, 0.01).left, 48000), 0.9);
    expect(quiet.gain).toBe(1);
  });
});

describe("on-screen text limits", () => {
  const withScene = (i: number, patch: Partial<Scene>) => ({
    ...sampleStoryboard,
    scenes: sampleStoryboard.scenes.map((s, j) => (j === i ? ({ ...s, ...patch } as Scene) : s)),
  });

  it("rejects text that cannot fit even when shrunk", () => {
    const bad = withScene(0, { headline: "one two three four five six seven eight nine ten" } as Partial<Scene>);
    expect(StoryboardSchema.safeParse(bad).error!.issues.some((i) => i.message.includes("headline"))).toBe(true);
  });

  it("rejects over-long code lines and too many callouts", () => {
    const code: Scene = { type: "code", narration: "Look at this.", emphasis: [], heading: "Code", language: "ts", code: "x".repeat(43) };
    const bad = { ...sampleStoryboard, scenes: [sampleStoryboard.scenes[0]!, code, sampleStoryboard.scenes.at(-1)!, sampleStoryboard.scenes.at(-1)!] };
    expect(StoryboardSchema.safeParse(bad).error!.issues.some((i) => i.message.includes("code line"))).toBe(true);
    const many = withScene(1, { callouts: ["a", "b", "c", "d"] } as Partial<Scene>);
    expect(StoryboardSchema.safeParse(many).error!.issues.map((i) => i.message)).toContain("at most 3 callouts");
  });
});
