import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config";
import { VIDEO_COLUMNS, type VideoRow } from "../src/google/sheet-schema";
import { type ApprovalTap, approvalKeyboard, parseTaps } from "../src/notify/telegram";
import { approveRow, collectApprovals, requestApprovals } from "../src/pipeline/approve";
import type { PipelineContext } from "../src/pipeline/context";
import { makeVideoId, pollSources } from "../src/pipeline/poll";
import { StoryboardQueue } from "../src/storyboard/queue";

const NOW = new Date("2026-12-12T17:00:00Z");
const blank = (patch: Partial<VideoRow>): VideoRow => ({ ...(Object.fromEntries(VIDEO_COLUMNS.map((c) => [c, ""])) as VideoRow), ...patch });

/** In-memory stand-in for a Sheet tab. */
function table<T extends object>(rows: T[]) {
  return {
    rows,
    ensure: async () => {},
    readAll: async () => rows.map((data, i) => ({ rowNumber: i + 2, data: { ...data } })),
    append: async (added: T[]) => void rows.push(...added),
    update: async (rowNumber: number, patch: Partial<T>) => void Object.assign(rows[rowNumber - 2]!, patch),
  };
}

describe("article approval", () => {
  let root: string;
  let queue: StoryboardQueue;
  let videos: ReturnType<typeof table<VideoRow>>;
  let taps: ApprovalTap[];
  let telegram: { drainTaps: ReturnType<typeof vi.fn>; askApproval: ReturnType<typeof vi.fn>; markAnswered: ReturnType<typeof vi.fn>; alert: ReturnType<typeof vi.fn> };
  let ctx: PipelineContext;

  const setup = (...rows: Array<Partial<VideoRow>>) => videos.rows.push(...rows.map(blank));
  const tap = (videoId: string, approved: boolean): ApprovalTap => ({ videoId, approved, messageId: 5 });

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "approve-"));
    queue = new StoryboardQueue(root);
    videos = table<VideoRow>([]);
    // Like the real Sheet, columns that were not given read back as "".
    videos.append = async (added) => {
      setup(...added);
    };
    taps = [];
    telegram = {
      drainTaps: vi.fn(async (handle: (t: ApprovalTap[]) => Promise<void>) => handle(taps)),
      askApproval: vi.fn(async () => {}),
      markAnswered: vi.fn(async () => {}),
      alert: vi.fn(async () => {}),
    };
    ctx = { config: loadConfig({}, []), videos, queue, telegram, now: () => NOW } as unknown as PipelineContext;
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(root, { recursive: true, force: true });
  });

  it("queues approved posts only; skipped and unanswered ones get no job", async () => {
    setup(...["yes", "no", "silent"].map((id) => ({ video_id: id, status: "awaiting_approval", post_url: `https://x.dev/${id}` })));
    taps = [tap("yes", true), tap("no", false), tap("unknown", true)];
    await collectApprovals(ctx);
    expect(videos.rows.map((r) => r.status)).toEqual(["awaiting_storyboard", "skipped", "awaiting_approval"]);
    expect(await queue.waiting()).toEqual(["yes"]);
  });

  it("lets the last tap win and never reopens an answered post", async () => {
    setup({ video_id: "a", status: "awaiting_approval" }, { video_id: "done", status: "ready" }, { video_id: "old", status: "skipped" });
    taps = [tap("a", true), tap("a", false), tap("done", false), tap("old", true)];
    await collectApprovals(ctx);
    expect(videos.rows.map((r) => r.status)).toEqual(["skipped", "ready", "skipped"]);
    expect(await queue.waiting()).toEqual([]);
  });

  it("accepts 'approved' typed in the Sheet, also while Telegram is down", async () => {
    setup({ video_id: "a", status: " Approved " });
    telegram.drainTaps.mockRejectedValue(new Error("409 Conflict"));
    await collectApprovals(ctx);
    expect(videos.rows[0]!.status).toBe("awaiting_storyboard");
    expect(await queue.waiting()).toEqual(["a"]);
  });

  it("keeps the answer when the message cannot be updated", async () => {
    setup({ video_id: "a", status: "awaiting_approval" });
    taps = [tap("a", true)];
    telegram.markAnswered.mockRejectedValue(new Error("message not found"));
    await collectApprovals(ctx);
    expect(videos.rows[0]!.status).toBe("awaiting_storyboard");
  });

  it("asks once, reminds once after 2 days, then stays quiet", async () => {
    setup(
      { video_id: "new", status: "awaiting_approval" },
      { video_id: "recent", status: "awaiting_approval", approval_asked_at: "2026-12-10T19:00:00+01:00" },
      { video_id: "due", status: "awaiting_approval", approval_asked_at: "2026-12-10T18:00:00+01:00" },
      { video_id: "reminded", status: "awaiting_approval", approval_asked_at: "2026-12-01T06:00:00+01:00", approval_reminded_at: "2026-12-03T06:00:00+01:00" },
      { video_id: "queued", status: "awaiting_storyboard" },
    );
    await requestApprovals(ctx);
    expect(telegram.askApproval.mock.calls.map(([m]) => [m.videoId, m.reminder])).toEqual([["new", false], ["due", true]]);
    await requestApprovals(ctx);
    expect(telegram.askApproval).toHaveBeenCalledTimes(2);
  });

  it("asks again on the next run when a message could not be sent", async () => {
    setup({ video_id: "a", status: "awaiting_approval" }, { video_id: "b", status: "awaiting_approval" });
    telegram.askApproval.mockRejectedValueOnce(new Error("network"));
    await requestApprovals(ctx);
    expect(videos.rows.map((r) => r.approval_asked_at !== "")).toEqual([false, true]);
  });

  it("approveRow (manual produce) queues a skipped post and leaves other rows alone", async () => {
    setup({ video_id: "a", status: "skipped" }, { video_id: "b", status: "failed" });
    for (const row of await videos.readAll()) await approveRow(ctx, row);
    expect(videos.rows.map((r) => r.status)).toEqual(["awaiting_storyboard", "failed"]);
    expect(await queue.waiting()).toEqual(["a"]);
  });

  it("poll asks about a new post instead of queueing it, and queues it on the run after the tap", async () => {
    const feed = `<?xml version="1.0"?><rss version="2.0"><channel><item><title>New</title><link>https://x.dev/new</link></item></channel></rss>`;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(feed, { headers: { "content-type": "application/rss+xml" } })));
    const resource = { enabled: "TRUE", name: "X", url: "https://x.dev/feed", type: "rss", feed_url: "", link_pattern: "", notes: "", last_checked_at: "", last_status: "", seeded_at: "2026-12-01" };
    Object.assign(ctx, { resources: table([resource]), seen: table([]) });

    expect((await pollSources(ctx))[0]).toMatchObject({ status: "ok", newPosts: 1 });
    expect(videos.rows[0]!.status).toBe("awaiting_approval");
    expect(await queue.waiting()).toEqual([]);
    expect(telegram.askApproval).toHaveBeenCalledWith(expect.objectContaining({ title: "New", sourceName: "X", postUrl: "https://x.dev/new" }));

    taps = [tap(videos.rows[0]!.video_id, true)];
    await pollSources(ctx);
    expect(videos.rows).toHaveLength(1);
    expect(await queue.waiting()).toEqual([videos.rows[0]!.video_id]);
    expect(telegram.askApproval).toHaveBeenCalledTimes(1);
  });
});

describe("approval buttons", () => {
  const press = (data: string, chat = 42, from = 42) => ({
    update_id: 1,
    callback_query: { id: "1", from: { id: from }, data, message: { message_id: 9, chat: { id: chat, type: "private" } } },
  });

  it("round-trips the longest video id within Telegram's 64-byte limit", () => {
    const id = makeVideoId(`https://x.dev/${"long-title-".repeat(10)}`, NOW);
    const buttons = approvalKeyboard(id).inline_keyboard.flat().map((b) => (b as { callback_data: string }).callback_data);
    for (const data of buttons) expect(Buffer.byteLength(data)).toBeLessThanOrEqual(64);
    expect(parseTaps(buttons.map((d) => press(d)) as never, "42")).toEqual([
      { videoId: id, approved: true, messageId: 9 },
      { videoId: id, approved: false, messageId: 9 },
    ]);
  });

  it("ignores other chats, unknown data and ordinary messages", () => {
    expect(parseTaps([press("a:x", 7), press("z:x"), press("a:"), { update_id: 2, message: {} }] as never, "42")).toEqual([]);
  });
});
