import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config";
import { VIDEO_COLUMNS, type VideoRow } from "../src/google/sheet-schema";
import type { PipelineContext } from "../src/pipeline/context";
import { queueVideo } from "../src/pipeline/poll";
import { abandonStuckJobs, manualRetryPatch, produceVideo } from "../src/pipeline/produce";
import { StoryboardQueue } from "../src/storyboard/queue";

const blankRow = (patch: Partial<VideoRow>): VideoRow => ({ ...(Object.fromEntries(VIDEO_COLUMNS.map((c) => [c, ""])) as VideoRow), ...patch });

describe("produceVideo with the storyboard queue", () => {
  let root: string;
  let queue: StoryboardQueue;
  let ctx: PipelineContext;
  let update: ReturnType<typeof vi.fn>;
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "produce-"));
    queue = new StoryboardQueue(path.join(root, "q"));
    update = vi.fn(async () => {});
    ctx = {
      config: loadConfig({ VOICE_SAMPLES_DIR: root, WORK_DIR: path.join(root, "work"), MAX_ATTEMPTS: "3" }, []),
      videos: { update, readAll: async () => [] },
      queue,
      telegram: null,
      now: () => new Date("2026-12-11T12:00:00Z"),
    } as unknown as PipelineContext;
    await queue.enqueue({ video_id: "v", post_url: "https://x.dev/p", post_title: "", source_name: "s", max_words: 130, queued_at: "2026-12-11" });
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("sends a half-written storyboard back for a rewrite instead of failing the run", async () => {
    await writeFile(queue.storyboardPath("v"), '{ "scenes": [');
    await produceVideo(ctx, { rowNumber: 2, data: blankRow({ video_id: "v", status: "awaiting_storyboard", attempts: "0" }) });
    expect(update).toHaveBeenLastCalledWith(2, expect.objectContaining({ status: "needs_rewrite" }));
    expect((await queue.job("v"))?.feedback).toMatch(/not valid JSON/);
    expect(await queue.storyboardRaw("v")).toBeNull();
  });

  it("on the last attempt fails the row but still hands the feedback to Claude, so a manual retry can recover", async () => {
    await writeFile(queue.storyboardPath("v"), '{ "scenes": [');
    await expect(produceVideo(ctx, { rowNumber: 2, data: blankRow({ video_id: "v", status: "needs_rewrite", attempts: "2" }) })).rejects.toThrow(/not valid JSON/);
    expect(update).toHaveBeenLastCalledWith(2, expect.objectContaining({ status: "failed" }));
    expect((await queue.job("v"))?.feedback).toMatch(/not valid JSON/);
    expect(await queue.storyboardRaw("v")).toBeNull();
  });

  it("skips a storyboard whose queue job was deleted, without touching the row", async () => {
    await writeFile(queue.storyboardPath("v"), "{}");
    await queue.complete("v");
    await writeFile(queue.storyboardPath("v"), "{}");
    await produceVideo(ctx, { rowNumber: 2, data: blankRow({ video_id: "v", status: "awaiting_storyboard" }) });
    expect(update).not.toHaveBeenCalled();
  });

  it("fails rows whose storyboards Claude gave up on 3 days running, and clears them from the queue", async () => {
    await queue.enqueue({ video_id: "stuck", post_url: "https://x.dev/s", post_title: "", source_name: "s", max_words: 130, queued_at: "2026-12-01", failed_runs: 3, feedback: "bad" });
    (ctx.videos as unknown as { readAll: () => Promise<unknown> }).readAll = async () => [{ rowNumber: 7, data: blankRow({ video_id: "stuck", status: "awaiting_storyboard" }) }];
    await abandonStuckJobs(ctx);
    expect(update).toHaveBeenCalledWith(7, expect.objectContaining({ status: "failed", error: expect.stringContaining("bad") }));
    expect(await queue.job("stuck")).toBeNull();
    expect(await readdir(queue.doneDir)).toContain("stuck.job.json");
  });
});

describe("manualRetryPatch", () => {
  it("gives a finally failed video a fresh start", () => {
    expect(manualRetryPatch(blankRow({ status: "failed", attempts: "3", error: "x" }))).toEqual({ status: "awaiting_storyboard", attempts: "0", error: "" });
  });
  it("leaves other rows alone", () => {
    expect(manualRetryPatch(blankRow({ status: "ready" }))).toBeNull();
    expect(manualRetryPatch(blankRow({ status: "awaiting_storyboard" }))).toBeNull();
  });
});

describe("queueVideo for a post that already has a row", () => {
  it("recreates a missing queue job so the post is not stuck", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "requeue-"));
    const queue = new StoryboardQueue(root);
    const ctx = {
      config: loadConfig({}, []),
      seen: { ensure: async () => {} },
      videos: { ensure: async () => {}, readAll: async () => [{ rowNumber: 2, data: blankRow({ video_id: "old", post_url: "https://x.dev/p", post_title: "T", source_name: "S", status: "awaiting_storyboard" }) }] },
      queue,
      now: () => new Date("2026-12-11T12:00:00Z"),
    } as unknown as PipelineContext;
    expect(await queueVideo(ctx, "https://x.dev/p")).toBe("old");
    expect(await queue.job("old")).toMatchObject({ post_url: "https://x.dev/p", post_title: "T", source_name: "S" });
    await rm(root, { recursive: true, force: true });
  });
});
