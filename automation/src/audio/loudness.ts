/**
 * Keeps sound effects clearly under the voice. Levels are short-term RMS over
 * 400 ms windows (the same window as LUFS "momentary" loudness, without the
 * K-weighting, which is close enough for comparing two stems of the same mix).
 */

/** The loudest effect moment stays at least this far below typical speech. */
export const SFX_HEADROOM_DB = 12;
/** Windows quieter than this count as silence, not speech. */
const SPEECH_FLOOR_DB = -45;

export interface DecodedWav {
  samples: Float32Array;
  sampleRate: number;
}

/** Decodes a PCM16 or float32 WAV file to mono. */
export function decodeWavMono(buf: Buffer): DecodedWav {
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") throw new Error("Not a WAV file");
  let offset = 12;
  let format = 0;
  let channels = 1;
  let sampleRate = 0;
  let bits = 0;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt ") {
      format = buf.readUInt16LE(body);
      channels = buf.readUInt16LE(body + 2);
      sampleRate = buf.readUInt32LE(body + 4);
      bits = buf.readUInt16LE(body + 14);
      if (format === 0xfffe) format = buf.readUInt16LE(body + 24); // WAVE_FORMAT_EXTENSIBLE sub-format
    } else if (id === "data") {
      const bytes = bits / 8;
      const end = Math.min(buf.length, body + size);
      const frames = Math.floor((end - body) / (bytes * channels));
      const samples = new Float32Array(frames);
      for (let f = 0; f < frames; f++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) {
          const at = body + (f * channels + c) * bytes;
          if (format === 1 && bits === 16) sum += buf.readInt16LE(at) / 32768;
          else if (format === 3 && bits === 32) sum += buf.readFloatLE(at);
          else throw new Error(`Unsupported WAV format ${format}/${bits}-bit`);
        }
        samples[f] = sum / channels;
      }
      return { samples, sampleRate };
    }
    offset = body + size + (size % 2);
  }
  throw new Error("WAV file has no data chunk");
}

/** dBFS level of each 400 ms window, every 100 ms. */
export function windowLevels(samples: Float32Array, sampleRate: number, windowSec = 0.4, hopSec = 0.1): number[] {
  const win = Math.max(1, Math.round(windowSec * sampleRate));
  const hop = Math.max(1, Math.round(hopSec * sampleRate));
  const out: number[] = [];
  for (let start = 0; start + win <= samples.length; start += hop) {
    let sum = 0;
    for (let i = start; i < start + win; i++) sum += samples[i]! * samples[i]!;
    out.push(10 * Math.log10(sum / win + 1e-12));
  }
  return out;
}

export interface SfxBalance {
  /** Linear gain to apply to the effects stem (1 = unchanged). */
  gain: number;
  /** Median level of speech windows, dBFS. */
  voiceDb: number;
  /** Loudest effects window as played in the video (after its playback volume), dBFS. */
  sfxDb: number;
}

/**
 * Gain that puts the loudest effects window SFX_HEADROOM_DB under the median speech
 * window. Only ever turns the effects down.
 */
export function balanceSfxUnderVoice(voiceLevels: number[], sfxLevels: number[], sfxVolume: number, headroomDb = SFX_HEADROOM_DB): SfxBalance {
  const speech = voiceLevels.filter((l) => l > SPEECH_FLOOR_DB).sort((a, b) => a - b);
  const sfxDb = Math.max(-120, ...sfxLevels) + 20 * Math.log10(sfxVolume);
  if (speech.length === 0) return { gain: 1, voiceDb: -120, sfxDb };
  const voiceDb = speech[Math.floor(speech.length / 2)]!;
  const target = voiceDb - headroomDb;
  return { gain: sfxDb > target ? 10 ** ((target - sfxDb) / 20) : 1, voiceDb, sfxDb };
}
