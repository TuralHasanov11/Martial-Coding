import { copyFile, mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Article, fetchArticle } from "../article/extract";
import { writeSoundDesign } from "../audio/sound-design";
import { buildTimeline, type Timeline, toSrt } from "../captions/timeline";
import { assertVoiceSamples } from "../config";
import { folderUrl } from "../google/drive";
import { PIPELINE_VERSION, type VideoRow } from "../google/sheet-schema";
import type { StoredRow } from "../google/sheets";
import { renderVideo } from "../render/render";
import { StoryboardWriter } from "../storyboard/generate";
import type { Storyboard } from "../storyboard/schema";
import { narrate, type NarrationResult } from "../tts/narrator";
import { slugFromUrl } from "../sources/url";
import { errorMessage, log } from "../util/log";
import { formatLocalIso, localDate } from "../util/time";
import { type PipelineContext, sheetUrl } from "./context";

/** English speech rate (~150 words per minute) used to budget narration words against the max length. */
export const WORDS_PER_SECOND = 2.5;
/** Seconds reserved for lead-in, scene pauses and the outro tail. */
const OVERHEAD_SECONDS = 8;

export function wordBudget(maxSeconds: number): number {
  return Math.max(60, Math.floor((maxSeconds - OVERHEAD_SECONDS) * WORDS_PER_SECOND));
}

/** Rows that should be (re)tried now: queued, failed with attempts left, or stuck in rendering for > 6 h. */
export function pendingRows(rows: Array<StoredRow<VideoRow>>, maxAttempts: number, now: Date): Array<StoredRow<VideoRow>> {
  const attempts = (r: VideoRow) => Number.parseInt(r.attempts || "0", 10) || 0;
  return rows
    .filter(({ data }) => {
      if (data.status === "queued") return true;
      if (data.status === "failed") return attempts(data) < maxAttempts;
      if (data.status === "rendering") {
        const updated = Date.parse(data.updated_at);
        return Number.isFinite(updated) && now.getTime() - updated > 6 * 3600_000 && attempts(data) < maxAttempts;
      }
      return false;
    })
    .sort((a, b) => a.rowNumber - b.rowNumber);
}

/**
 * Produces one video end to end and records it. Every step's output lives in the
 * job's work folder, and Drive uploads are idempotent per video_id, so a crashed
 * run can simply be retried.
 */
export async function produceVideo(ctx: PipelineContext, row: StoredRow<VideoRow>): Promise<void> {
  const { config } = ctx;
  const v = row.data;
  const attempts = (Number.parseInt(v.attempts || "0", 10) || 0) + 1;
  const started = Date.now();
  const update = (patch: Partial<VideoRow>) => ctx.videos.update(row.rowNumber, { ...patch, updated_at: formatLocalIso(ctx.now()) });

  await update({ status: "rendering", attempts: String(attempts), error: "" });
  const workDir = path.resolve(config.WORK_DIR, v.video_id);
  const publicDir = path.join(workDir, "public");
  const outDir = path.join(workDir, "out");
  await mkdir(publicDir, { recursive: true });

  try {
    assertVoiceSamples(config);
    log.info("Producing video", { videoId: v.video_id, attempt: attempts });

    const article = await fetchArticle(v.post_url, config.HTTP_USER_AGENT);
    const writer = new StoryboardWriter(config);
    const samplesDir = await resolveSamples(ctx, workDir);

    let maxWords = wordBudget(config.MAX_VIDEO_SECONDS);
    let feedback: string | undefined;
    let storyboard: Storyboard | null = null;
    let narration: NarrationResult | null = null;
    let model = "";
    // Up to two passes: if the spoken narration overshoots the limit, rewrite shorter.
    for (let pass = 1; pass <= 2; pass++) {
      const result = await writer.write({ article, maxWords, feedback });
      storyboard = result.storyboard;
      model = result.model;
      await writeFile(path.join(workDir, "storyboard.json"), JSON.stringify(storyboard, null, 2));
      narration = await narrate(storyboard.scenes, {
        python: config.PYTHON_BIN,
        samplesDir,
        style: config.VOICE_STYLE,
        device: config.TTS_DEVICE,
        whisperModel: config.WHISPER_MODEL,
        workDir,
        seed: hashToSeed(v.video_id),
      });
      if (narration.durationSeconds + OVERHEAD_SECONDS / 2 <= config.MAX_VIDEO_SECONDS) break;
      const ratio = (config.MAX_VIDEO_SECONDS - OVERHEAD_SECONDS) / narration.durationSeconds;
      maxWords = Math.floor(maxWords * ratio * 0.95);
      feedback = `The narration ran ${narration.durationSeconds.toFixed(0)} s; it must fit in ${config.MAX_VIDEO_SECONDS - OVERHEAD_SECONDS} s. Keep the total under ${maxWords} words.`;
      if (pass === 2) throw new Error(`Narration is ${narration.durationSeconds.toFixed(0)} s, over the ${config.MAX_VIDEO_SECONDS} s limit, even after a shorter rewrite`);
      log.warn("Narration too long, rewriting shorter", { seconds: narration.durationSeconds, maxWords });
    }
    if (!storyboard || !narration) throw new Error("No storyboard or narration produced");

    const timeline: Timeline = buildTimeline({
      sceneCount: storyboard.scenes.length,
      sceneEmphasis: storyboard.scenes.map((s) => s.emphasis),
      words: narration.words,
      audioDuration: narration.durationSeconds,
      fps: 30,
    });
    // Final guard: a video over the Shorts limit would be published as a long-form video.
    const totalSeconds = timeline.totalFrames / timeline.fps;
    if (totalSeconds > config.MAX_VIDEO_SECONDS) {
      throw new Error(`Video would be ${totalSeconds.toFixed(1)} s, over the ${config.MAX_VIDEO_SECONDS} s Shorts limit`);
    }

    await copyFile(narration.wavPath, path.join(publicDir, "narration.wav"));
    await writeSoundDesign(path.join(publicDir, "sfx.wav"), storyboard.scenes, timeline, { seed: v.video_id, narrationPath: narration.wavPath });
    const srtPath = path.join(outDir, "subtitles.srt");
    await mkdir(outDir, { recursive: true });
    await writeFile(srtPath, toSrt(timeline.words), "utf8");
    await writeFile(path.join(outDir, "storyboard.json"), JSON.stringify({ article: summarize(article), storyboard, timeline }, null, 2));

    const render = await renderVideo(
      { storyboard, timeline, narrationFile: "narration.wav", sfxFile: "sfx.wav", enable3d: true },
      { publicDir, outDir, gl: config.RENDER_GL, concurrency: config.RENDER_CONCURRENCY },
    );

    // Publish to Drive: one folder per video inside "Martial Coding/Videos".
    const folderName = `${localDate(ctx.now())} ${slugFromUrl(v.post_url)}`;
    const folder = await ctx.drive.ensureVideoFolder(config.DRIVE_FOLDER_ID, folderName, v.video_id);
    const video = await ctx.drive.upload(folder.id, render.videoPath, "video.mp4", "video/mp4", v.video_id);
    const subs = await ctx.drive.upload(folder.id, srtPath, "subtitles.srt", "application/x-subrip", v.video_id);
    const thumb = await ctx.drive.upload(folder.id, render.thumbnailPath, "thumbnail.jpg", "image/jpeg", v.video_id);
    await ctx.drive.upload(folder.id, path.join(outDir, "storyboard.json"), "storyboard.json", "application/json", v.video_id);
    if (config.DRIVE_SHARE_PUBLIC_LINK) {
      for (const id of [video.id, subs.id, thumb.id]) await ctx.drive.shareWithLink(id);
    }

    const m = storyboard.metadata;
    await update({
      status: "ready",
      post_title: v.post_title || article.title,
      post_published_at: v.post_published_at || (article.publishedAt ? formatLocalIso(new Date(article.publishedAt)) : ""),
      title_en: m.en.title,
      title_de: m.de.title,
      title_ru: m.ru.title,
      title_tr: m.tr.title,
      title_az: m.az.title,
      description_en: m.en.description,
      description_de: m.de.description,
      description_ru: m.ru.description,
      description_tr: m.tr.description,
      description_az: m.az.description,
      tags: storyboard.tags.join(", "),
      duration_sec: render.durationSeconds.toFixed(1),
      resolution: "1080x1920",
      fps: "30",
      voice_id: `my-voices: ${[...new Set(narration.references)].join(", ")}`,
      tts_model: narration.engine,
      llm_model: model,
      drive_folder_url: folder.url,
      video_view_url: video.viewUrl,
      video_download_url: video.downloadUrl,
      subtitles_url: subs.viewUrl,
      thumbnail_url: thumb.viewUrl,
      file_size_mb: ((await stat(render.videoPath)).size / 1_048_576).toFixed(1),
      render_seconds: ((Date.now() - started) / 1000).toFixed(0),
      error: narration.lowConfidenceSentences > 0 ? `note: ${narration.lowConfidenceSentences} sentence(s) had low speech-check confidence` : "",
      pipeline_version: PIPELINE_VERSION,
    });

    await ctx.telegram?.videoReady({
      title: m.tr.title,
      sourceName: v.source_name,
      postUrl: v.post_url,
      durationSec: render.durationSeconds,
      viewUrl: video.viewUrl,
      downloadUrl: video.downloadUrl,
      folderUrl: folder.url,
      panelUrl: folderUrl(config.DRIVE_FOLDER_ID),
      sheetUrl: sheetUrl(config.SPREADSHEET_ID),
    });
    log.info("Video ready", { videoId: v.video_id, seconds: render.durationSeconds.toFixed(1) });
    await rm(workDir, { recursive: true, force: true });
  } catch (err) {
    const message = errorMessage(err).slice(0, 1000);
    const final = attempts >= config.MAX_ATTEMPTS;
    await update({ status: "failed", error: message, render_seconds: ((Date.now() - started) / 1000).toFixed(0) });
    log.error("Video failed", { videoId: v.video_id, attempt: attempts, final, error: message });
    if (final) {
      await ctx.telegram?.alert(`Video failed after ${attempts} attempts`, `${v.post_title || v.post_url}\n${v.post_url}\n\n${message}`);
    }
    throw err;
  }
}

async function resolveSamples(ctx: PipelineContext, workDir: string): Promise<string> {
  if (ctx.config.VOICE_SAMPLES_DIR) return path.resolve(ctx.config.VOICE_SAMPLES_DIR);
  const dir = path.join(workDir, "voice-samples");
  await ctx.drive.downloadAudioFolder(ctx.config.VOICE_SAMPLES_DRIVE_FOLDER_ID!, dir);
  return dir;
}

function summarize(a: Article) {
  return { url: a.url, title: a.title, siteName: a.siteName, publishedAt: a.publishedAt, chars: a.text.length };
}

function hashToSeed(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) >>> 0;
  return h % 2_000_000_000;
}
