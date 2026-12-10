import { spawn } from "node:child_process";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Scene, SceneType } from "../storyboard/schema";
import { log } from "../util/log";
import { restoreWords, toSpoken } from "./lexicon";

const VOICE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "voice");
const AUDIO = /\.(mp3|wav|m4a|flac|ogg)$/i;

/** Word with absolute timing in the narration, tagged with its scene. */
export interface SpokenWord {
  scene: number;
  text: string;
  start: number;
  end: number;
}

export interface NarrationResult {
  wavPath: string;
  durationSeconds: number;
  words: SpokenWord[];
  engine: string;
  /** Which sample file voiced each scene. */
  references: string[];
  lowConfidenceSentences: number;
}

export interface NarratorOptions {
  python: string;
  samplesDir: string;
  /** "auto" = pick a mode per scene type; otherwise a sample file name (or part of one) used for every scene. */
  style: string;
  device: string;
  whisperModel: string;
  workDir: string;
  seed: number;
}

/**
 * Tural recorded four delivery modes (docs/my-voices/voice-<mode>.mp3). In "auto"
 * style each scene borrows the mode that fits it: hooks and calls to action sound
 * persuasive, numbers and comparisons informational, explanations conversational.
 */
/** Spoken language of the video (narration and subtitles). Titles/descriptions are localized separately. */
export const NARRATION_LANGUAGE = "en";

export const STYLE_BY_SCENE: Record<SceneType, string> = {
  hook: "persuasive",
  outro: "persuasive",
  stat: "informational",
  bar_chart: "informational",
  comparison: "informational",
  code: "informational",
  steps: "narration",
  quote: "narration",
  bullets: "conversational",
  icon_grid: "conversational",
};

export async function listSamples(dir: string): Promise<string[]> {
  const files = (await readdir(dir)).filter((f) => AUDIO.test(f)).sort();
  if (files.length === 0) throw new Error(`No voice samples (mp3/wav) found in ${dir}`);
  return files.map((f) => path.join(dir, f));
}

/** Chooses the reference clip for each scene. Falls back to "narration", then to the first sample. */
export function pickReferences(scenes: Scene[], samples: string[], style: string): string[] {
  const find = (key: string) => samples.find((s) => path.basename(s).toLowerCase().includes(key.toLowerCase()));
  const fallback = find("narration") ?? samples[0]!;
  if (style !== "auto") {
    const fixed = find(style);
    if (!fixed) throw new Error(`VOICE_STYLE "${style}" matches none of: ${samples.map((s) => path.basename(s)).join(", ")}`);
    return scenes.map(() => fixed);
  }
  return scenes.map((s) => find(STYLE_BY_SCENE[s.type]) ?? fallback);
}

export async function narrate(scenes: Scene[], opts: NarratorOptions): Promise<NarrationResult> {
  const samples = await listSamples(opts.samplesDir);
  const references = pickReferences(scenes, samples, opts.style);
  const jobPath = path.join(opts.workDir, "narration-job.json");
  const wavPath = path.join(opts.workDir, "narration.wav");
  const timingsPath = path.join(opts.workDir, "narration-timings.json");
  // The voice reads pronunciation-fixed text; subtitles get the original spelling back below.
  const spoken = scenes.map((s) => toSpoken(s.narration));

  await writeFile(
    jobPath,
    JSON.stringify(
      {
        language: NARRATION_LANGUAGE,
        scenes: scenes.map((_, i) => ({ text: spoken[i]!.spoken, reference: path.resolve(references[i]!) })),
        sample_rate: 48000,
        seed: opts.seed,
        device: opts.device,
        whisper_model: opts.whisperModel,
      },
      null,
      1,
    ),
  );

  log.info("Generating narration in Tural's voice (Chatterbox)", { scenes: scenes.length });
  await runPython(opts.python, [path.join(VOICE_DIR, "narrate.py"), "--job", jobPath, "--out", wavPath, "--timings", timingsPath]);

  const timings = JSON.parse(await readFile(timingsPath, "utf8")) as {
    duration: number;
    engine: string;
    words: SpokenWord[];
    sentences: Array<{ similarity: number }>;
  };
  if (!timings.words.length) throw new Error("Narrator produced no words");
  return {
    wavPath,
    durationSeconds: timings.duration,
    words: restoreSceneWords(scenes, spoken, timings.words),
    engine: timings.engine,
    references: references.map((r) => path.basename(r)),
    lowConfidenceSentences: timings.sentences.filter((s) => s.similarity < 0.72).length,
  };
}

/** Puts the original spelling back on the timed words, scene by scene. */
export function restoreSceneWords(scenes: Scene[], spoken: Array<{ spans: number[] }>, words: SpokenWord[]): SpokenWord[] {
  return scenes.flatMap((scene, i) => {
    const sceneWords = words.filter((w) => w.scene === i);
    const restored = restoreWords(scene.narration, spoken[i]!.spans, sceneWords);
    if (!restored) log.warn("Could not map spoken words back to the script; subtitles use the spoken form", { scene: i });
    return restored ?? sceneWords;
  });
}

function runPython(python: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(python, args, { stdio: ["ignore", "inherit", "pipe"], env: { ...process.env, PYTHONUTF8: "1" } });
    let tail = "";
    child.stderr.on("data", (d: Buffer) => {
      const text = d.toString();
      process.stderr.write(text);
      tail = (tail + text).slice(-2000);
    });
    child.on("error", (err) => reject(new Error(`Could not start "${python}": ${err.message}. Set PYTHON_BIN.`)));
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`narrate.py exited with ${code}: ${tail.slice(-600)}`))));
  });
}
