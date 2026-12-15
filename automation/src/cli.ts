#!/usr/bin/env tsx
/**
 * Martial Coding automation CLI.
 *
 *   run                  Poll sources, then render videos whose storyboards are ready (manual use).
 *   poll                 Collect approvals, queue approved posts, scan sources and ask about new posts.
 *   listen               Stay running and save Telegram Approve / Skip taps the moment they come in.
 *   render               Render videos whose storyboards are ready (MAX_VIDEOS_PER_RUN, one render at a time).
 *   render-start         Start `render` as a detached background process and return at once.
 *   produce <url|id>     Queue (if needed) and render one video now, once its storyboard exists.
 *   pending              Print how many videos are waiting (and set `pending` in $GITHUB_OUTPUT).
 *   init-sheet           Create the Seen tab, write headers, fill Resources with the default sources if empty.
 *   init-drive           Create (or find) the app's own Videos folder in Drive and print its link.
 *   article <video_id>   Print a queued post's article text for the Claude scheduled task.
 *   storyboard-schema    Write storyboard/storyboard.schema.json (the file format the Claude task follows).
 *   storyboard-check <video_id>  Check a storyboard written by the Claude scheduled task (exit 1 with problems).
 *   preview [seconds]    Render a silent sample video locally (no API calls) to out/preview.mp4.
 *   frames               Render a few sample frames as PNG to out/frames for visual checks.
 */
import "./util/env";
import { spawn } from "node:child_process";
import { openSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Capability, loadConfig } from "./config";
import { DEFAULT_RESOURCES } from "./google/sheet-schema";
import { createContext, type PipelineContext } from "./pipeline/context";
import { approveRow, recordAndQueueTaps } from "./pipeline/approve";
import { pollSources, queueVideo } from "./pipeline/poll";
import { abandonStuckJobs, manualRetryPatch, pendingRows, produceVideo } from "./pipeline/produce";
import { lockIsActive, processIsAlive, readLock, withRenderLock } from "./pipeline/render-lock";
import { localDate } from "./util/time";
import { articleAsText, fetchArticle } from "./article/extract";
import { savePictures } from "./article/pictures";
import { renderFrames, renderVideo } from "./render/render";
import { checkStoryboard } from "./storyboard/check";
import { StoryboardQueue } from "./storyboard/queue";
import { StoryboardWireSchema } from "./storyboard/schema";
import { z } from "zod";
import { normalizeUrl } from "./sources/url";
import { errorMessage, log } from "./util/log";

async function main(argv: string[]): Promise<number> {
  const [command = "run", ...args] = argv;
  switch (command) {
    case "run":
      return runAll(context(["google", "telegram"]));
    case "poll": {
      const outcomes = await pollSources(context(["google", "telegram"]));
      console.table(outcomes);
      return outcomes.some((o) => o.status === "error") ? 2 : 0;
    }
    case "listen":
      return listen(context(["google", "telegram"]));
    case "render":
      return renderPending(context(["google", "telegram"]));
    case "render-start":
      return renderStart();
    case "produce":
      return produceOne(context(["google", "telegram"]), args[0]);
    case "pending":
      return printPending(context(["google"], false));
    case "init-sheet":
      return initSheet(context(["google"], false));
    case "article":
      return printArticle(args[0]);
    case "storyboard-schema":
      return storyboardSchema();
    case "storyboard-check":
      return storyboardCheck(args[0]);
    case "init-drive":
      return initDrive(context(["google"], false));
    case "preview":
      return preview(Number(args[0] ?? "0"));
    case "frames":
      return frames();
    default:
      console.error(`Unknown command "${command}". Use: run | poll | listen | render | render-start | pending | produce <url|id> | init-sheet | init-drive | article <video_id> | storyboard-schema | storyboard-check <video_id> | preview | frames`);
      return 1;
  }
}

function context(caps: Capability[], telegram = true): PipelineContext {
  return createContext(loadConfig(process.env, caps), { telegram });
}

const LISTEN_LOCK = path.resolve("logs", "listen.lock");

/** Saves approval taps as they come, until Ctrl+C. Restarts itself after a lost connection. */
async function listen(ctx: PipelineContext): Promise<number> {
  const telegram = ctx.telegram!;
  // One listener per bot: a second one would keep cutting off the first one's long poll (409).
  const lock = await readLock(LISTEN_LOCK);
  if (lock?.pid && lock.pid !== process.pid && processIsAlive(lock.pid)) {
    log.info("Another Telegram listener is already running; this one exits", { pid: lock.pid });
    return 0;
  }
  await mkdir(path.dirname(LISTEN_LOCK), { recursive: true });
  await writeFile(LISTEN_LOCK, String(process.pid));
  const stop = new AbortController();
  for (const sig of ["SIGINT", "SIGTERM"] as const) process.once(sig, () => stop.abort());
  log.info("Listening for Telegram Approve / Skip taps (Ctrl+C to stop)");
  while (!stop.signal.aborted) {
    try {
      await telegram.listenTaps((taps) => recordAndQueueTaps(ctx, taps), stop.signal);
    } catch (err) {
      log.error("Telegram listener failed; restarting in 30 s", { error: errorMessage(err) });
      await delay(30_000, undefined, { signal: stop.signal }).catch(() => {});
    }
  }
  return 0;
}

async function runAll(ctx: PipelineContext): Promise<number> {
  let failures = 0;
  try {
    const outcomes = await pollSources(ctx);
    failures += outcomes.filter((o) => o.status === "error").length;
    log.info("Poll finished", { sources: outcomes.length, newPosts: outcomes.reduce((n, o) => n + o.newPosts, 0) });
  } catch (err) {
    failures++;
    log.error("Polling failed", { error: errorMessage(err) });
  }
  return Math.max(failures > 0 ? 2 : 0, await renderPending(ctx));
}

const RENDER_LOCK = path.resolve("logs", "render.lock");

/** Renders every video whose storyboard is ready; refuses while another render holds the lock. */
async function renderPending(ctx: PipelineContext): Promise<number> {
  const failures = await withRenderLock(RENDER_LOCK, ctx.now(), async () => {
    let failed = 0;
    await abandonStuckJobs(ctx);
    const pending = pendingRows(await ctx.videos.readAll(), ctx.config.MAX_ATTEMPTS, hasStoryboard(ctx)).slice(0, ctx.config.MAX_VIDEOS_PER_RUN);
    for (const row of pending) {
      try {
        await produceVideo(ctx, row);
      } catch {
        failed++; // already recorded in the Sheet (and alerted from the last attempt on)
      }
    }
    log.info("Render finished", { videos: pending.length, failures: failed });
    return failed;
  });
  if (failures === null) log.info("A render is already running; nothing started");
  return failures ? 2 : 0;
}

/**
 * Started by the Claude scheduled task: runs `render` in its own detached process, so the
 * task's command returns at once and its usage does not grow with render time.
 */
async function renderStart(): Promise<number> {
  if (lockIsActive(await readLock(RENDER_LOCK), new Date())) {
    console.log("A render is already running.");
    return 0;
  }
  const logFile = path.resolve("logs", `render-${localDate(new Date())}.log`);
  await mkdir(path.dirname(logFile), { recursive: true });
  const out = openSync(logFile, "a");
  const child = spawn(process.execPath, [...process.execArgv, process.argv[1]!, "render"], {
    cwd: process.cwd(),
    detached: true,
    stdio: ["ignore", out, out],
    windowsHide: true,
  });
  child.unref();
  console.log(`Render started (process ${child.pid}); log: ${logFile}`);
  // Failed renders keep their storyboard, so they are listed (and tried again) here too.
  const ready = await new StoryboardQueue(loadConfig(process.env, []).STORYBOARD_QUEUE_DIR).ready();
  console.log(ready.length > 0 ? `Videos to render, including earlier failures: ${ready.join(", ")}` : "No videos to render.");
  return 0;
}

const hasStoryboard = (ctx: PipelineContext) => (videoId: string) => ctx.queue.isReady(videoId);

async function produceOne(ctx: PipelineContext, target: string | undefined): Promise<number> {
  if (!target) throw new Error("Usage: produce <post-url | video_id>");
  const videoId = normalizeUrl(target) ? await queueVideo(ctx, target) : target;
  const row = (await ctx.videos.readAll()).find((r) => r.data.video_id === videoId);
  if (!row) throw new Error(`No Videos row with video_id ${videoId}`);
  if (row.data.status === "ready") {
    log.info("Already produced", { videoId });
    return 0;
  }
  // Asking for a video by hand is the approval.
  await approveRow(ctx, row);
  const retry = manualRetryPatch(row.data);
  if (retry) {
    await ctx.videos.update(row.rowNumber, retry);
    Object.assign(row.data, retry);
    log.info("Failed video reset for a fresh start", { videoId });
  }
  if (!hasStoryboard(ctx)(videoId)) {
    console.log("Queued; waiting for the daily Claude task to write its storyboard.");
    return 0;
  }
  const done = await withRenderLock(RENDER_LOCK, ctx.now(), async () => {
    await produceVideo(ctx, row);
    return true;
  });
  if (!done) console.log("Another render is running; this video is rendered on the next run.");
  return 0;
}

async function printPending(ctx: PipelineContext): Promise<number> {
  await ctx.videos.ensure();
  const count = pendingRows(await ctx.videos.readAll(), ctx.config.MAX_ATTEMPTS, hasStoryboard(ctx)).length;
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

/**
 * Prints the article of a queued job, read by the Claude scheduled task instead of fetching the page itself.
 * Also saves its text (for the checks) and its pictures (for Claude to look at) in the queue folder.
 */
async function printArticle(videoId: string | undefined): Promise<number> {
  if (!videoId) throw new Error("Usage: article -- <video_id>");
  const config = loadConfig(process.env, []);
  const queue = new StoryboardQueue(config.STORYBOARD_QUEUE_DIR);
  const job = await queue.job(videoId);
  if (!job) {
    console.log(`No queue job for ${videoId}.`);
    return 1;
  }
  const article = await fetchArticle(job.post_url, config.HTTP_USER_AGENT);
  await queue.saveSource(videoId, article.text);
  const pictures = await savePictures(article.pictures, queue.imagesDir(videoId), config.HTTP_USER_AGENT);
  console.log(articleAsText(article));
  console.log(pictures.length > 0 ? `\nPictures to look at: ${pictures.map((f) => `images/${videoId}/${f}`).join(", ")}` : "\nNo pictures.");
  return 0;
}

/** Regenerates the JSON schema the Claude task writes against; a test fails when it is out of date. */
async function storyboardSchema(): Promise<number> {
  const file = path.resolve("storyboard", "storyboard.schema.json");
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(z.toJSONSchema(StoryboardWireSchema), null, 2)}\n`, "utf8");
  log.info("Storyboard schema written", { file });
  return 0;
}

/** Run by the Claude scheduled task after writing a storyboard; it repairs the file until this prints OK. */
async function storyboardCheck(videoId: string | undefined): Promise<number> {
  if (!videoId) throw new Error("Usage: storyboard:check -- <video_id>");
  const queue = new StoryboardQueue(loadConfig(process.env, []).STORYBOARD_QUEUE_DIR);
  const job = await queue.job(videoId);
  if (!job) {
    console.log(`No queue job for ${videoId}.`);
    return 1;
  }
  const raw = await queue.storyboardRaw(videoId);
  if (raw === null) {
    console.log(`No storyboard yet at ${queue.storyboardPath(videoId)}.`);
    return 1;
  }
  const result = checkStoryboard(raw, job, await queue.source(videoId));
  if (result.ok) {
    await queue.checkPassed(videoId);
    console.log("OK");
    return 0;
  }
  console.log(result.problems.join("\n"));
  if (await queue.checkFailed(videoId, result.problems)) {
    console.log("\nGave up on this storyboard for today; the problems are saved for the next run. Move on to the next job.");
  }
  return 1;
}

async function initDrive(ctx: PipelineContext): Promise<number> {
  const folder = await ctx.drive.ensureAppFolder("videos");
  console.log(folder.created ? "\nCreated the Videos folder at the top of My Drive:" : "\nThe Videos folder already exists:");
  console.log(`  ${folder.url}\n`);
  console.log('You can move it into "Martial Coding"; the pipeline finds it wherever it is, even renamed. A copy is a different folder the pipeline cannot see.');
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
  picks.push(sampleProps.timeline.totalFrames - 1); // the subscribe scene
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
