import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";

const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH || "ffprobe";

export function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve(out) : reject(new Error(`${path.basename(cmd)} exited with ${code}: ${err.slice(-800)}`)),
    );
  });
}

export async function probeDurationSeconds(file: string): Promise<number> {
  const out = await run(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file]);
  const d = Number.parseFloat(out.trim());
  if (!Number.isFinite(d)) throw new Error(`Could not read duration of ${file}`);
  return d;
}

/** Decodes and concatenates audio files into one 48 kHz mono 16-bit WAV. */
export async function concatToWav(inputs: string[], output: string): Promise<void> {
  if (inputs.length === 0) throw new Error("concatToWav needs at least one input");
  const listFile = `${output}.txt`;
  await writeFile(listFile, inputs.map((f) => `file '${path.resolve(f).replace(/'/g, "'\\''")}'`).join("\n"));
  await run(FFMPEG, ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", listFile, "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", output]);
}
