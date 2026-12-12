import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assertVideoId, type QueueJob, StoryboardQueue } from "../src/storyboard/queue";

const job = (id: string, queuedAt: string, patch: Partial<QueueJob> = {}): QueueJob => ({
  video_id: id,
  post_url: `https://example.dev/${id}`,
  post_title: id,
  source_name: "Test",
  max_words: 130,
  queued_at: queuedAt,
  ...patch,
});

describe("StoryboardQueue", () => {
  let root: string;
  let queue: StoryboardQueue;
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "sbq-"));
    queue = new StoryboardQueue(root);
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("enqueues a job once and never overwrites an existing job", async () => {
    expect(await queue.enqueue(job("a", "2026-12-11T06:00:00Z", { feedback: "keep me" }))).toBe(true);
    expect(await queue.enqueue(job("a", "2026-12-12T06:00:00Z"))).toBe(false);
    expect(await queue.job("a")).toMatchObject({ feedback: "keep me", queued_at: "2026-12-11T06:00:00Z" });
    expect(JSON.parse(await readFile(path.join(root, "queue", "a.json"), "utf8")).video_id).toBe("a");
  });

  it("lists jobs without a storyboard, oldest first", async () => {
    await queue.enqueue(job("new", "2026-12-11T09:00:00Z"));
    await queue.enqueue(job("old", "2026-12-10T09:00:00Z"));
    await queue.enqueue(job("done", "2026-12-09T09:00:00Z"));
    await writeFile(path.join(root, "storyboards", "done.json"), "{}");
    expect(await queue.waiting()).toEqual(["old", "new"]);
  });

  it("rejects a storyboard: keeps it in done/, stores the feedback and queues the job again", async () => {
    await queue.enqueue(job("a", "2026-12-11T06:00:00Z"));
    await writeFile(path.join(root, "storyboards", "a.json"), '{"v":1}');
    await queue.reject("a", "too long", 120);
    await writeFile(path.join(root, "storyboards", "a.json"), '{"v":2}');
    await queue.reject("a", "still too long", 100);
    expect(await queue.job("a")).toMatchObject({ feedback: "still too long", max_words: 100 });
    expect(await queue.storyboardRaw("a")).toBeNull();
    expect(await queue.waiting()).toEqual(["a"]);
    expect((await readdir(path.join(root, "done"))).sort()).toEqual(["a.rejected-1.json", "a.rejected-2.json"]);
  });

  it("completes a job by moving the job and its storyboard to done/", async () => {
    await queue.enqueue(job("a", "2026-12-11T06:00:00Z"));
    await writeFile(path.join(root, "storyboards", "a.json"), "{}");
    expect(await queue.storyboardRaw("a")).toBe("{}");
    await queue.complete("a");
    expect(await queue.job("a")).toBeNull();
    expect(await queue.storyboardRaw("a")).toBeNull();
    expect((await readdir(path.join(root, "done"))).sort()).toEqual(["a.job.json", "a.storyboard.json"]);
  });
});

describe("assertVideoId", () => {
  it("rejects ids that could leave the queue folder", () => {
    expect(() => assertVideoId("../x")).toThrow();
    expect(() => assertVideoId("a/b")).toThrow();
    expect(() => assertVideoId("a\\b")).toThrow();
    expect(() => assertVideoId("")).toThrow();
    expect(() => assertVideoId("2026-12-11-claude-haiku-ab12")).not.toThrow();
  });
});

describe("StoryboardQueue readiness and give-up", () => {
  let root: string;
  let queue: StoryboardQueue;
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "sbq-"));
    queue = new StoryboardQueue(root);
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("is ready only with both a job and a storyboard, and never throws on a bad id", async () => {
    expect(queue.isReady("")).toBe(false);
    expect(queue.isReady("../x")).toBe(false);
    await queue.enqueue(job("a", "2026-12-11T06:00:00Z"));
    expect(queue.isReady("a")).toBe(false);
    await writeFile(path.join(root, "storyboards", "a.json"), "{}");
    await writeFile(path.join(root, "storyboards", "orphan.json"), "{}");
    expect(queue.isReady("a")).toBe(true);
    expect(queue.isReady("orphan")).toBe(false);
  });

  it("gives up for the day after 3 failed checks, without a delete command from Claude", async () => {
    await queue.enqueue(job("a", "2026-12-11T06:00:00Z"));
    await writeFile(path.join(root, "storyboards", "a.json"), "{}");
    expect(await queue.checkFailed("a", ["p1"])).toBe(false);
    expect(await queue.checkFailed("a", ["p2"])).toBe(false);
    expect(await queue.checkFailed("a", ["p3"])).toBe(true);
    expect(await queue.storyboardRaw("a")).toBeNull();
    expect(await queue.job("a")).toMatchObject({ feedback: "p3", failed_runs: 1, check_failures: 0 });
    expect(await queue.waiting()).toEqual(["a"]);
  });

  it("lists written but unfinished storyboards as ready to render, also after a failed render", async () => {
    await queue.enqueue(job("later", "2026-12-12T06:00:00Z"));
    await queue.enqueue(job("failed-render", "2026-12-11T06:00:00Z"));
    await queue.enqueue(job("unwritten", "2026-12-10T06:00:00Z"));
    for (const id of ["later", "failed-render"]) await writeFile(queue.storyboardPath(id), "{}");
    expect(await queue.ready()).toEqual(["failed-render", "later"]);
    await queue.complete("failed-render");
    expect(await queue.ready()).toEqual(["later"]);
  });

  it("resets the failure count when a check passes", async () => {
    await queue.enqueue(job("a", "2026-12-11T06:00:00Z"));
    await writeFile(path.join(root, "storyboards", "a.json"), "{}");
    await queue.checkFailed("a", ["p1"]);
    await queue.checkPassed("a");
    expect((await queue.job("a"))?.check_failures).toBe(0);
  });

  it("stops offering a job after 3 days of failed storyboards and lists it as abandoned", async () => {
    await queue.enqueue(job("stuck", "2026-12-01T06:00:00Z", { failed_runs: 3 }));
    await queue.enqueue(job("fresh", "2026-12-11T06:00:00Z"));
    expect(await queue.waiting()).toEqual(["fresh"]);
    expect(await queue.abandoned()).toEqual(["stuck"]);
  });
});
