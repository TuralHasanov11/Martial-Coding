import { readFile, writeFile } from "node:fs/promises";
import { holdFrames, planScenes, SFX_VOLUME, sceneCues } from "../../remotion/timing";
import type { Timeline } from "../captions/timeline";
import type { Scene } from "../storyboard/schema";
import { log } from "../util/log";
import { addReverb, hashSeed, master, prng, SAMPLE_RATE, StereoBuffer, seconds } from "./dsp";
import { ambience, impact, preRollSeconds, renderCue } from "./effects";
import { balanceSfxUnderVoice, type DecodedWav, decodeWavMono, type SfxBalance, windowLevels } from "./loudness";
import { encodeWav16 } from "./wav";

export interface SoundDesignOptions {
  seed: string;
  /** Ambience level under narration (linear). */
  ambienceGain?: number;
  /** How much the ambience ducks while the narrator talks (0..1). */
  duck?: number;
  /** The narration; when given, the whole stem is turned down if it gets too close to the voice. */
  voice?: DecodedWav;
}

export interface SoundDesign {
  wav: Buffer;
  /** Set when the stem was balanced against the voice. */
  balance: SfxBalance | null;
}

/**
 * Builds the complete sound-design stem (everything except the voice):
 * ambience bed ducked under speech, scene transitions, reveal pops/ticks,
 * impacts, risers and an outro chime, plus subtle hits on emphasis words.
 * Returns the WAV bytes (48 kHz stereo 16-bit).
 */
export function designSound(scenes: Scene[], timeline: Timeline, opts: SoundDesignOptions): SoundDesign {
  const totalSeconds = timeline.totalFrames / timeline.fps;
  const buf = new StereoBuffer(seconds(totalSeconds));
  const rand = prng(hashSeed(opts.seed));

  // 1) Ambience with sidechain-style ducking driven by the word timings.
  const amb = ambience(rand, totalSeconds);
  const duckCurve = speechEnvelope(timeline, buf.length, opts.duck ?? 0.55);
  const ambGain = opts.ambienceGain ?? 0.55;
  for (let i = 0; i < buf.length; i++) {
    const g = ambGain * duckCurve[i]!;
    buf.left[i]! += amb.left[i]! * g;
    buf.right[i]! += amb.right[i]! * g;
  }

  // 2) Cues shared with the visuals (remotion/timing.ts).
  let variant = 0;
  const plans = planScenes(scenes, timeline);
  scenes.forEach((scene, s) => {
    const timing = timeline.scenes[s];
    const plan = plans[s];
    if (!timing || !plan) return;
    for (const cue of sceneCues(scene, s, plan)) {
      const at = (timing.startFrame + cue.frame) / timeline.fps - preRollSeconds[cue.kind];
      const pan = cue.kind === "pop" || cue.kind === "tick" ? ((variant % 3) - 1) * 0.35 : 0;
      buf.mix(renderCue(cue.kind, rand, variant++), seconds(at), cue.gain * 0.5, pan);
    }
  });

  // 3) Emphasis: a soft low hit on stressed words, at most one every 2.5 s.
  let lastHit = -Infinity;
  for (const w of timeline.words) {
    if (!w.emphasis || w.start - lastHit < 2.5) continue;
    lastHit = w.start;
    buf.mix(impact(rand, 0.6), seconds(w.start), 0.16);
  }

  // 4) The final still frame lands with a whoosh and a soft low hit.
  const holdAt = (timeline.totalFrames - holdFrames(timeline.fps)) / timeline.fps;
  buf.mix(renderCue("whoosh", rand, variant++), seconds(holdAt - 6 / timeline.fps - preRollSeconds.whoosh), 0.3);
  buf.mix(impact(rand, 0.5), seconds(holdAt), 0.25);

  addReverb(buf, 0.16);
  master(buf, -3);

  // 5) Never let the effects compete with the voice.
  let balance: SfxBalance | null = null;
  if (opts.voice) {
    const mono = new Float32Array(buf.length);
    for (let i = 0; i < buf.length; i++) mono[i] = (buf.left[i]! + buf.right[i]!) / 2;
    balance = balanceSfxUnderVoice(windowLevels(opts.voice.samples, opts.voice.sampleRate), windowLevels(mono, SAMPLE_RATE), SFX_VOLUME);
    if (balance.gain < 1) {
      for (const ch of [buf.left, buf.right]) for (let i = 0; i < ch.length; i++) ch[i] = ch[i]! * balance.gain;
    }
  }
  return { wav: encodeWav16(buf, SAMPLE_RATE), balance };
}

/** 1 = no speech, (1 - duck) = speaking; smoothed with 80 ms attack / 350 ms release. */
export function speechEnvelope(timeline: Timeline, length: number, duck: number): Float32Array {
  const target = new Float32Array(length).fill(1);
  for (const w of timeline.words) {
    const from = Math.max(0, seconds(w.start - 0.05));
    const to = Math.min(length, seconds(w.end + 0.15));
    for (let i = from; i < to; i++) target[i] = 1 - duck;
  }
  const out = new Float32Array(length);
  const att = 1 - Math.exp(-1 / (0.08 * SAMPLE_RATE));
  const rel = 1 - Math.exp(-1 / (0.35 * SAMPLE_RATE));
  let v = 1;
  for (let i = 0; i < length; i++) {
    const t = target[i]!;
    v += (t - v) * (t < v ? att : rel);
    out[i] = v;
  }
  return out;
}

export async function writeSoundDesign(path: string, scenes: Scene[], timeline: Timeline, opts: SoundDesignOptions & { narrationPath?: string }): Promise<SfxBalance | null> {
  const voice = opts.narrationPath ? decodeWavMono(await readFile(opts.narrationPath)) : undefined;
  const { wav, balance } = designSound(scenes, timeline, { ...opts, voice });
  if (balance) {
    log.info("Sound design balanced under the voice", {
      voiceDb: balance.voiceDb.toFixed(1),
      sfxDb: balance.sfxDb.toFixed(1),
      gainDb: (20 * Math.log10(balance.gain)).toFixed(1),
    });
  }
  await writeFile(path, wav);
  return balance;
}
