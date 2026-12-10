#!/usr/bin/env tsx
/**
 * Martial Coding automation CLI.
 *
 *   run                  Hourly job: poll sources, then produce queued videos (MAX_VIDEOS_PER_RUN).
 *   poll                 Only scan sources and queue new posts.
 *   produce <url|id>     Queue (if needed) and produce one video right now.
 *   pending              Print how many videos are waiting (and set `pending` in $GITHUB_OUTPUT).
 *   init-sheet           Create the Seen tab, write headers, fill Resources with the default sources if empty.
 *   preview [seconds]    Render a silent sample video locally (no API calls) to out/preview.mp4.
 *   frames               Render a few sample frames as PNG to out/frames for visual checks.
 */
import "./util/env";
import { appendFile } from "node:fs/promises";
import path from "node:path";
import { type Capability, loadConfig } from "./config";
import { DEFAULT_RESOURCES } from "./google/sheet-schema";
import { createContext, type PipelineContext } from "./pipeline/context";
import { pollSources, queueVideo } from "./pipeline/poll";
import { pendingRows, produceVideo } from "./pipeline/produce";
import { renderFrames, renderVideo } from "./render/render";
import { normalizeUrl } from "./sources/url";
import { errorMessage, log } from "./util/log";

async function main(argv: string[]): Promise<number> {
  const [command = "run", ...args] = argv;
  switch (command) {
    case "run":
      return runAll(context(["google", "claude", "telegram"]));
    case "poll": {
      const outcomes = await pollSources(context(["google", "telegram"]));
      console.table(outcomes);
      return outcomes.some((o) => o.status === "error") ? 2 : 0;
    }
    case "produce":
      return produceOne(context(["google", "claude", "telegram"]), args[0]);
    case "pending":
      return printPending(context(["google"], false));
    case "init-sheet":
      return initSheet(context(["google"], false));
    case "preview":
      return preview(Number(args[0] ?? "0"));
    case "frames":
      return frames();
    default:
      console.error(`Unknown command "${command}". Use: run | poll | pending | produce <url|id> | init-sheet | preview | frames`);
      return 1;
  }
}

function context(caps: Capability[], telegram = true): PipelineContext {
  return createContext(loadConfig(process.env, caps), { telegram });
}

async function runAll(ctx: PipelineContext): Promise<number> {
  let failures = 0;
  try {
    const outcomes = await pollSources(ctx);
    failures += outcomes.filter((o) => o.status === "error").length;
    log.info("Poll finished", { sources: outcomes.length, queued: outcomes.reduce((n, o) => n + o.queued, 0) });
  } catch (err) {
    failures++;
    log.error("Polling failed", { error: errorMessage(err) });
  }

  const pending = pendingRows(await ctx.videos.readAll(), ctx.config.MAX_ATTEMPTS, ctx.now()).slice(0, ctx.config.MAX_VIDEOS_PER_RUN);
  for (const row of pending) {
    try {
      await produceVideo(ctx, row);
    } catch {
      failures++; // already recorded in the Sheet (and alerted on the final attempt)
    }
  }
  log.info("Run finished", { produced: pending.length, failures });
  return failures > 0 ? 2 : 0;
}

async function produceOne(ctx: PipelineContext, target: string | undefined): Promise<number> {
  if (!target) throw new Error("Usage: produce <post-url | video_id>");
  const videoId = normalizeUrl(target) ? await queueVideo(ctx, target) : target;
  const row = (await ctx.videos.readAll()).find((r) => r.data.video_id === videoId);
  if (!row) throw new Error(`No Videos row with video_id ${videoId}`);
  if (row.data.status === "ready") {
    log.info("Already produced", { videoId });
    return 0;
  }
  await produceVideo(ctx, row);
  return 0;
}

async function printPending(ctx: PipelineContext): Promise<number> {
  await ctx.videos.ensure();
  const count = pendingRows(await ctx.videos.readAll(), ctx.config.MAX_ATTEMPTS, ctx.now()).length;
  console.log(`pending=${count}`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `pending=${count}\n`);
  return 0;
}

async function initSheet(ctx: PipelineContext): Promise<number> {
  await Promise.all([ctx.resources.ensure(), ctx.seen.ensure(), ctx.videos.ensure()]);
  const existing = await ctx.resources.readAll();
  if (existing.length === 0) {
    await ctx.resources.append(DEFAULT_RESOURCES);
    log.info("Resources tab filled with the default sources", { count: DEFAULT_RESOURCES.length });
  } else {
    log.info("Resources tab already has rows; left unchanged", { count: existing.length });
  }
  return 0;
}

/** Silent local render of the sample storyboard: checks Chrome, fonts, WebGL and encoding. */
async function preview(seconds: number): Promise<number> {
  const { sampleProps } = await import("../remotion/sample");
  const out = path.resolve("out");
  const fps = sampleProps.timeline.fps;
  const lastFrame = seconds > 0 ? Math.min(sampleProps.timeline.totalFrames - 1, Math.round(seconds * fps) - 1) : null;
  const result = await renderVideo(sampleProps, {
    publicDir: path.resolve("remotion", "public-empty"),
    outDir: out,
    gl: (process.env.RENDER_GL as "swangle" | undefined) ?? "swangle",
    concurrency: process.env.RENDER_CONCURRENCY ? Number(process.env.RENDER_CONCURRENCY) : null,
    frameRange: lastFrame !== null ? [0, lastFrame] : null,
  });
  log.info("Preview rendered", { video: result.videoPath, thumbnail: result.thumbnailPath, renderSeconds: result.renderSeconds.toFixed(0) });
  return 0;
}

async function frames(): Promise<number> {
  const { sampleProps } = await import("../remotion/sample");
  const picks = sampleProps.timeline.scenes.map((s) => s.startFrame + Math.min(s.durationFrames - 1, 75));
  const files = await renderFrames(sampleProps, picks, path.resolve("out", "frames"), (process.env.RENDER_GL as "swangle" | undefined) ?? "swangle", path.resolve("remotion", "public-empty"));
  log.info("Frames rendered", { files });
  return 0;
}

main(process.argv.slice(2))
  .then((code) => process.exit(code))
  .catch((err) => {
    log.error(errorMessage(err));
    process.exit(1);
  });
