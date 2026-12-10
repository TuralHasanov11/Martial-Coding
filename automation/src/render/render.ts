import { mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { type ChromiumOptions, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import type { VideoProps } from "../../remotion/props";
import { log } from "../util/log";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ENTRY = path.join(ROOT, "remotion", "index.ts");

/** Optional path to a Chrome/Chromium binary. Unset: Remotion downloads its own Chrome Headless Shell. */
const browserExecutable = process.env.BROWSER_EXECUTABLE || null;

export interface RenderOptions {
  /** Directory whose files are served as static assets (narration.wav, sfx.wav). */
  publicDir: string;
  outDir: string;
  gl: ChromiumOptions["gl"];
  concurrency?: number | null;
  /** Render only these frames (inclusive) — used by `preview`. */
  frameRange?: [number, number] | null;
}

export interface RenderOutput {
  videoPath: string;
  thumbnailPath: string;
  durationSeconds: number;
  renderSeconds: number;
}

export async function renderVideo(props: VideoProps, opts: RenderOptions): Promise<RenderOutput> {
  const started = Date.now();
  await mkdir(opts.outDir, { recursive: true });
  const serveUrl = await bundle({ entryPoint: ENTRY, publicDir: opts.publicDir, onProgress: () => undefined });
  const chromiumOptions: ChromiumOptions = { gl: opts.gl, ignoreCertificateErrors: false };
  const inputProps = props as unknown as Record<string, unknown>;

  const composition = await selectComposition({ serveUrl, id: "MartialShort", inputProps, chromiumOptions, browserExecutable });
  const videoPath = path.join(opts.outDir, "video.mp4");
  let lastLogged = -1;
  await renderMedia({
    serveUrl,
    composition,
    inputProps,
    codec: "h264",
    crf: 18,
    pixelFormat: "yuv420p",
    audioCodec: "aac",
    audioBitrate: "192k",
    imageFormat: "jpeg",
    jpegQuality: 92,
    outputLocation: videoPath,
    chromiumOptions,
    browserExecutable,
    // WebGL in software (swangle) is CPU-heavy: leave one core for the encoder.
    concurrency: opts.concurrency ?? Math.max(1, Math.min(8, os.cpus().length - 1)),
    frameRange: opts.frameRange ?? null,
    timeoutInMilliseconds: 120_000,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 10) * 10;
      if (pct !== lastLogged) {
        lastLogged = pct;
        log.info(`Rendering video ${pct}%`);
      }
    },
  });

  const thumbComposition = await selectComposition({ serveUrl, id: "Thumbnail", inputProps, chromiumOptions, browserExecutable });
  // JPEG keeps the thumbnail under YouTube's 2 MB limit (a PNG of this gradient is ~2.7 MB).
  const thumbnailPath = path.join(opts.outDir, "thumbnail.jpg");
  await renderStill({ serveUrl, composition: thumbComposition, inputProps, output: thumbnailPath, imageFormat: "jpeg", jpegQuality: 90, chromiumOptions, browserExecutable });

  return {
    videoPath,
    thumbnailPath,
    durationSeconds: composition.durationInFrames / composition.fps,
    renderSeconds: (Date.now() - started) / 1000,
  };
}

/** Renders individual frames as PNG (visual QA without a full render). */
export async function renderFrames(props: VideoProps, frames: number[], outDir: string, gl: ChromiumOptions["gl"], publicDir: string): Promise<string[]> {
  await mkdir(outDir, { recursive: true });
  const serveUrl = await bundle({ entryPoint: ENTRY, publicDir });
  const inputProps = props as unknown as Record<string, unknown>;
  const chromiumOptions: ChromiumOptions = { gl };
  const composition = await selectComposition({ serveUrl, id: "MartialShort", inputProps, chromiumOptions, browserExecutable });
  const out: string[] = [];
  for (const frame of frames) {
    const file = path.join(outDir, `frame-${String(frame).padStart(5, "0")}.png`);
    await renderStill({ serveUrl, composition, inputProps, frame, output: file, imageFormat: "png", chromiumOptions, browserExecutable });
    out.push(file);
  }
  return out;
}
