import type { VideoRow } from "../google/sheet-schema";
import type { StoredRow } from "../google/sheets";
import type { ApprovalTap } from "../notify/telegram";
import { errorMessage, log } from "../util/log";
import { formatLocalIso } from "../util/time";
import type { PipelineContext } from "./context";
import { wordBudget } from "./produce";

/**
 * New posts wait in the Videos tab as "awaiting_approval" until Tural answers in Telegram
 * (or types "approved" / "skipped" in the Sheet). Nothing listens between runs, so each
 * poll first collects the answers and then asks about posts that have no answer yet.
 */
const REMIND_AFTER_MS = 2 * 24 * 3600_000;

/** Statuses may be typed by hand in the Sheet. */
const statusOf = (row: StoredRow<VideoRow>) => row.data.status.trim().toLowerCase();

/** Records the button taps, then queues every approved post. */
export async function collectApprovals(ctx: PipelineContext): Promise<void> {
  try {
    await ctx.telegram?.drainTaps((taps) => recordTaps(ctx, taps));
  } catch (err) {
    // Taps that were not recorded stay with Telegram (for 24 hours) and are read on the next run.
    log.error("Could not collect all approvals from Telegram", { error: errorMessage(err) });
  }
  for (const row of await ctx.videos.readAll()) {
    if (statusOf(row) === "approved") await approveRow(ctx, row);
  }
}

async function recordTaps(ctx: PipelineContext, taps: ApprovalTap[]): Promise<void> {
  if (taps.length === 0) return;
  const rows = await ctx.videos.readAll();
  // Later taps replace earlier ones, so a changed mind counts.
  for (const tap of new Map(taps.map((t) => [t.videoId, t])).values()) {
    const row = rows.find((r) => r.data.video_id === tap.videoId);
    if (!row) continue;
    const open = statusOf(row) === "awaiting_approval";
    if (open) {
      await ctx.videos.update(row.rowNumber, { status: tap.approved ? "approved" : "skipped", updated_at: formatLocalIso(ctx.now()) });
      log.info(tap.approved ? "Post approved" : "Post skipped", { videoId: tap.videoId });
    }
    const approved = open ? tap.approved : statusOf(row) !== "skipped";
    await ctx.telegram?.markAnswered(tap.messageId, approved, row.data.post_url).catch((err: unknown) => {
      log.warn("Could not update the approval message", { videoId: tap.videoId, error: errorMessage(err) });
    });
  }
}

/** Queues a post that was still waiting for approval (or skipped); any other row is left alone. */
export async function approveRow(ctx: PipelineContext, row: StoredRow<VideoRow>): Promise<void> {
  if (!["awaiting_approval", "approved", "skipped"].includes(statusOf(row))) return;
  const v = row.data;
  const stamp = formatLocalIso(ctx.now());
  // The job first: if the Sheet update fails, the next run repeats both, and enqueue never overwrites.
  await enqueueStoryboardJob(ctx, v.video_id, v.post_url, v.post_title, v.source_name, stamp);
  const patch = { status: "awaiting_storyboard", updated_at: stamp };
  await ctx.videos.update(row.rowNumber, patch);
  Object.assign(v, patch);
}

/** Asks about posts not asked about yet, and reminds once about those unanswered for 2 days. */
export async function requestApprovals(ctx: PipelineContext): Promise<void> {
  if (!ctx.telegram) return;
  const now = ctx.now();
  for (const row of await ctx.videos.readAll()) {
    if (statusOf(row) !== "awaiting_approval") continue;
    const v = row.data;
    const reminder = v.approval_asked_at !== "";
    if (reminder && (v.approval_reminded_at !== "" || !(now.getTime() - Date.parse(v.approval_asked_at) >= REMIND_AFTER_MS))) continue;
    try {
      await ctx.telegram.askApproval({ videoId: v.video_id, title: v.post_title || v.post_url, sourceName: v.source_name, postUrl: v.post_url, reminder });
    } catch (err) {
      log.error("Could not ask for approval; the next run tries again", { videoId: v.video_id, error: errorMessage(err) });
      continue;
    }
    await ctx.videos.update(row.rowNumber, { [reminder ? "approval_reminded_at" : "approval_asked_at"]: formatLocalIso(now) });
  }
}

/** Hands an approved post to the Claude scheduled task (metadata only, never the article text). */
export async function enqueueStoryboardJob(ctx: PipelineContext, videoId: string, postUrl: string, title: string, sourceName: string, stamp: string): Promise<void> {
  await ctx.queue.enqueue({
    video_id: videoId,
    post_url: postUrl,
    post_title: title,
    source_name: sourceName,
    max_words: wordBudget(ctx.config.MAX_VIDEO_SECONDS),
    queued_at: stamp,
  });
}
