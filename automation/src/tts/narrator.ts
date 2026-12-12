import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Scene } from "../storyboard/schema";
import { log } from "../util/log";
import { restoreWords, toSpoken } from "./lexicon";

const VOICE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "voice");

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
  lowConfidenceSentences: number;
}

export interface NarratorOptions {
  python: string;
  /** Kokoro voice name, e.g. "af_heart". */
  voice: string;
  speed: number;
  whisperModel: string;
  workDir: string;
}

/** Spoken language of the video (narration and subtitles). Titles/descriptions are localized separately. */
export const NARRATION_LANGUAGE = "en";

export async function narrate(scenes: Scene[], opts: NarratorOptions): Promise<NarrationResult> {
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
        scenes: spoken.map((s) => ({ text: s.spoken })),
        sample_rate: 48000,
        voice: opts.voice,
        speed: opts.speed,
        whisper_model: opts.whisperModel,
      },
      null,
      1,
    ),
  );

  log.info("Generating narration (Kokoro)", { scenes: scenes.length, voice: opts.voice });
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
    // windowsHide: the background render has no console, so Windows would open a window for Python, and closing it kills the narration.
    const child = spawn(python, args, { windowsHide: true, stdio: ["ignore", "inherit", "pipe"], env: { ...process.env, PYTHONUTF8: "1" } });
    let tail = "";
    child.stderr.on("data", (d: Buffer) => {
      const text = d.toString();
      process.stderr.write(text);
      tail = (tail + text).slice(-2000);
    });
    child.on("error", (err) => reject(new Error(`Could not start "${python}": ${err.message}. Run "npm run voice:setup" (or set PYTHON_BIN).`)));
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`narrate.py exited with ${code}: ${tail.slice(-600)}`))));
  });
}
