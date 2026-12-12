import { createHash } from "node:crypto";
import { parseBool, type ResourceRow, type SeenRow, type VideoRow } from "../google/sheet-schema";
import { scanSource, sourceFromRow } from "../sources/scan";
import type { DiscoveredPost } from "../sources/types";
import { normalizeUrl, slugFromUrl } from "../sources/url";
import { errorMessage, log } from "../util/log";
import { formatLocalIso, localDate } from "../util/time";
import { PIPELINE_VERSION } from "../google/sheet-schema";
import { wordBudget } from "./produce";
import type { PipelineContext } from "./context";

export interface SourceOutcome {
  name: string;
  status: "seeded" | "ok" | "error" | "disabled";
  found: number;
  queued: number;
  skippedFlood: number;
  error?: string;
}

/** Decides what to do with the posts of one source. Pure, so it is unit-tested directly. */
export function planSource(
  posts: DiscoveredPost[],
  seen: ReadonlySet<string>,
  alreadySeeded: boolean,
  maxNew: number,
): { mode: "seed" | "incremental"; toQueue: DiscoveredPost[]; toMarkOnly: DiscoveredPost[] } {
  const fresh = posts.filter((p) => !seen.has(p.url));
  if (!alreadySeeded) return { mode: "seed", toQueue: [], toMarkOnly: fresh };
  // posts are newest-first; a page redesign can make *everything* look new, so cap it.
  return { mode: "incremental", toQueue: fresh.slice(0, maxNew), toMarkOnly: fresh.slice(maxNew) };
}

export function makeVideoId(postUrl: string, date: Date): string {
  const hash = createHash("sha256").update(postUrl).digest("hex").slice(0, 6);
  return `mc-${localDate(date).replace(/-/g, "")}-${slugFromUrl(postUrl).slice(0, 40)}-${hash}`;
}

/**
 * Hourly job, part 1: read the Resources tab, scan each enabled source and queue
 * videos for posts that were never seen. A source's first scan only marks its
 * current posts as seen (no videos), so adding a site never floods the channel.
 */
export async function pollSources(ctx: PipelineContext): Promise<SourceOutcome[]> {
  await Promise.all([ctx.resources.ensure(), ctx.seen.ensure(), ctx.videos.ensure()]);
  const [resources, seenRows, videoRows] = await Promise.all([ctx.resources.readAll(), ctx.seen.readAll(), ctx.videos.readAll()]);
  // A post counts as seen if it is in the Seen tab OR already has a Videos row.
  const seen = new Set(
    [...seenRows.map((r) => r.data.post_url), ...videoRows.map((r) => r.data.post_url)]
      .filter((u) => u.trim() !== "")
      .map((u) => normalizeUrl(u) ?? u),
  );
  const outcomes: SourceOutcome[] = [];

  for (const { rowNumber, data } of resources) {
    if (!data.url.trim()) continue;
    const name = data.name.trim() || data.url;
    if (!parseBool(data.enabled, true)) {
      outcomes.push({ name, status: "disabled", found: 0, queued: 0, skippedFlood: 0 });
      continue;
    }
    const checkedAt = formatLocalIso(ctx.now());
    try {
      const outcome = await pollOne(ctx, data, seen);
      outcomes.push(outcome);
      await ctx.resources.update(rowNumber, {
        last_checked_at: checkedAt,
        last_status:
          outcome.status === "seeded"
            ? `ok: first run, ${outcome.found} existing posts marked as seen`
            : `ok: ${outcome.found} posts on page, ${outcome.queued} new${outcome.skippedFlood ? `, ${outcome.skippedFlood} skipped (too many at once)` : ""}`,
        ...(outcome.status === "seeded" ? { seeded_at: checkedAt } : {}),
      });
    } catch (err) {
      const message = errorMessage(err);
      log.error("Source failed", { source: name, error: message });
      outcomes.push({ name, status: "error", found: 0, queued: 0, skippedFlood: 0, error: message });
      await ctx.resources.update(rowNumber, { last_checked_at: checkedAt, last_status: `error: ${message}`.slice(0, 500) });
    }
  }
  return outcomes;
}

async function pollOne(ctx: PipelineContext, row: ResourceRow, seen: Set<string>): Promise<SourceOutcome> {
  const source = sourceFromRow(row);
  const scan = await scanSource(source, ctx.config.HTTP_USER_AGENT);
  if (scan.posts.length === 0) throw new Error(`no posts found at ${scan.scannedUrl} (check url/type/link_pattern)`);

  const plan = planSource(scan.posts, seen, row.seeded_at.trim() !== "", ctx.config.MAX_NEW_POSTS_PER_SOURCE);
  const now = ctx.now();
  const stamp = formatLocalIso(now);
  const seenRows: Array<Partial<SeenRow>> = [];
  const videoRows: Array<Partial<VideoRow>> = [];

  for (const post of plan.toMarkOnly) {
    seenRows.push({ post_url: post.url, source_name: source.name, post_title: post.title, first_seen_at: stamp, seeded: plan.mode === "seed" ? "TRUE" : "FALSE" });
  }
  // Oldest first, so the queue (and the channel) follows publication order.
  for (const post of [...plan.toQueue].reverse()) {
    const videoId = makeVideoId(post.url, now);
    seenRows.push({ post_url: post.url, source_name: source.name, post_title: post.title, first_seen_at: stamp, seeded: "FALSE", video_id: videoId });
    videoRows.push({
      video_id: videoId,
      status: "awaiting_storyboard",
      source_name: source.name,
      source_url: source.url,
      post_url: post.url,
      post_title: post.title,
      post_published_at: post.publishedAt ? formatLocalIso(new Date(post.publishedAt)) : "",
      attempts: "0",
      detected_at: stamp,
      created_at: stamp,
      updated_at: stamp,
      pipeline_version: PIPELINE_VERSION,
    });
  }

  // Videos first: if the Seen write then fails, the next run still treats the post as
  // seen (pollSources also reads Videos), so nothing is lost and nothing is doubled.
  await ctx.videos.append(videoRows);
  for (const r of videoRows) await enqueueStoryboardJob(ctx, r.video_id!, r.post_url!, r.post_title ?? "", source.name, stamp);
  await ctx.seen.append(seenRows);
  for (const r of seenRows) seen.add(r.post_url!);

  if (plan.mode === "incremental" && plan.toMarkOnly.length > 0 && ctx.telegram) {
    await ctx.telegram.alert(
      `${source.name}: ${plan.toMarkOnly.length + plan.toQueue.length} new posts at once`,
      `Only the newest ${plan.toQueue.length} were queued; the rest were marked as seen. If the site changed its layout, check the Resources row.`,
    );
  }
  log.info("Source scanned", { source: source.name, kind: scan.kind, found: scan.posts.length, mode: plan.mode, queued: plan.toQueue.length });
  return {
    name: source.name,
    status: plan.mode === "seed" ? "seeded" : "ok",
    found: scan.posts.length,
    queued: plan.toQueue.length,
    skippedFlood: plan.mode === "incremental" ? plan.toMarkOnly.length : 0,
  };
}

/** Manual trigger (`produce <url>`): adds one post to the queue unless a row already exists. */
export async function queueVideo(ctx: PipelineContext, url: string, sourceName = "manual"): Promise<string> {
  const postUrl = normalizeUrl(url);
  if (!postUrl) throw new Error(`Not a valid URL: ${url}`);
  await Promise.all([ctx.seen.ensure(), ctx.videos.ensure()]);
  const existing = (await ctx.videos.readAll()).find((r) => normalizeUrl(r.data.post_url) === postUrl);
  if (existing) {
    // A row whose queue job went missing would wait forever; enqueue never overwrites a job.
    const d = existing.data;
    if (d.status !== "ready") await enqueueStoryboardJob(ctx, d.video_id, d.post_url, d.post_title, d.source_name, formatLocalIso(ctx.now()));
    return d.video_id;
  }
  const now = ctx.now();
  const stamp = formatLocalIso(now);
  const videoId = makeVideoId(postUrl, now);
  await ctx.videos.append([
    { video_id: videoId, status: "awaiting_storyboard", source_name: sourceName, source_url: "", post_url: postUrl, post_title: "", attempts: "0", detected_at: stamp, created_at: stamp, updated_at: stamp, pipeline_version: PIPELINE_VERSION },
  ]);
  await enqueueStoryboardJob(ctx, videoId, postUrl, "", sourceName, stamp);
  await ctx.seen.append([{ post_url: postUrl, source_name: sourceName, post_title: "", first_seen_at: stamp, seeded: "FALSE", video_id: videoId }]);
  return videoId;
}

/** Hands a new post to the daily Claude scheduled task (metadata only, never the article text). */
async function enqueueStoryboardJob(ctx: PipelineContext, videoId: string, postUrl: string, title: string, sourceName: string, stamp: string): Promise<void> {
  await ctx.queue.enqueue({
    video_id: videoId,
    post_url: postUrl,
    post_title: title,
    source_name: sourceName,
    max_words: wordBudget(ctx.config.MAX_VIDEO_SECONDS),
    queued_at: stamp,
  });
}
