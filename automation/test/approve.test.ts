import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config";
import { VIDEO_COLUMNS, type VideoRow } from "../src/google/sheet-schema";
import { type ApprovalTap, approvalKeyboard, parseTaps, TelegramNotifier } from "../src/notify/telegram";
import { approveRow, collectApprovals, recordAndQueueTaps, recordTaps, requestApprovals } from "../src/pipeline/approve";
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
  const tap = (videoId: string, approved: boolean): ApprovalTap => ({ videoId, approved, messageId: 5, queryId: `q-${videoId}-${approved}` });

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

  it("recordTaps tells each tapper what happened, without queueing yet", async () => {
    setup({ video_id: "a", status: "awaiting_approval" }, { video_id: "b", status: "awaiting_approval" }, { video_id: "done", status: "ready" });
    const answers = await recordTaps(ctx, [tap("a", true), tap("b", false), tap("done", true), tap("gone", true)]);
    expect(Object.fromEntries(answers)).toEqual({
      "q-a-true": "✅ Approved and queued. The video is made at the next run.",
      "q-b-false": "❌ Skipped. No video for this post.",
      "q-done-true": "Already answered (ready).",
      "q-gone-true": "This post is no longer in the Sheet.",
    });
    expect(videos.rows.map((r) => r.status)).toEqual(["approved", "skipped", "ready"]);
    expect(await queue.waiting()).toEqual([]);
  });

  it("the listener queues an approved post at once", async () => {
    setup({ video_id: "a", status: "awaiting_approval" }, { video_id: "b", status: "awaiting_approval" });
    await recordAndQueueTaps(ctx, [tap("a", true), tap("b", false)]);
    expect(videos.rows.map((r) => r.status)).toEqual(["awaiting_storyboard", "skipped"]);
    expect(await queue.waiting()).toEqual(["a"]);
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
      { videoId: id, approved: true, messageId: 9, queryId: "1" },
      { videoId: id, approved: false, messageId: 9, queryId: "1" },
    ]);
  });

  it("ignores other chats, unknown data and ordinary messages", () => {
    expect(parseTaps([press("a:x", 7), press("z:x"), press("a:"), { update_id: 2, message: {} }] as never, "42")).toEqual([]);
  });
});

describe("tap listener", () => {
  const update = (update_id: number, data: string) => ({
    update_id,
    callback_query: { id: `q${update_id}`, from: { id: 42 }, data, message: { message_id: 9, chat: { id: 42, type: "private" } } },
  });
  const ok = (result: unknown) => new Response(JSON.stringify({ ok: true, result }), { headers: { "content-type": "application/json" } });
  const conflict = () => new Response(JSON.stringify({ ok: false, error_code: 409, description: "Conflict: terminated by other getUpdates request" }), { status: 409 });

  /** A fake Telegram: getUpdates answers come from `script`; the listener stops when it runs out. */
  function fakeTelegram(script: Array<() => Response>, stop: AbortController) {
    const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
    const fetch = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const method = String(url).split("/").at(-1)!;
      const body: Record<string, unknown> = Object.fromEntries(new URLSearchParams(String(init?.body ?? "")));
      calls.push({ method, body });
      if (method !== "getUpdates") return ok(true);
      const next = script.shift();
      if (!next) {
        stop.abort();
        return ok([]);
      }
      return next();
    });
    return { calls, notifier: new TelegramNotifier({ token: "1:x", chatId: "42", fetch: fetch as typeof globalThis.fetch }) };
  }

  it("answers each tap with the saved outcome and moves past it; waits out a 409 from poll", async () => {
    const stop = new AbortController();
    const { calls, notifier } = fakeTelegram([conflict, () => ok([update(7, "a:vid")])], stop);
    const handle = vi.fn(async (taps: ApprovalTap[]) => new Map(taps.map((t) => [t.queryId, "saved"])));
    await notifier.listenTaps(handle, stop.signal, 1);

    expect(handle).toHaveBeenCalledTimes(1);
    expect(handle.mock.calls[0]![0]).toEqual([{ videoId: "vid", approved: true, messageId: 9, queryId: "q7" }]);
    expect(calls.filter((c) => c.method === "answerCallbackQuery").map((c) => c.body)).toEqual([{ callback_query_id: "q7", text: "saved" }]);
    expect(calls.filter((c) => c.method === "getUpdates").at(-1)!.body.offset).toBe("8");
  });

  it("keeps a batch it could not save, warns the tapper once and tries again", async () => {
    const stop = new AbortController();
    const batch = () => ok([update(3, "s:vid")]);
    const { calls, notifier } = fakeTelegram([batch, batch, batch], stop);
    const handle = vi.fn()
      .mockRejectedValueOnce(new Error("Sheets down"))
      .mockRejectedValueOnce(new Error("Sheets down"))
      .mockResolvedValueOnce(new Map([["q3", "saved"]]));
    await notifier.listenTaps(handle, stop.signal, 1);

    expect(handle).toHaveBeenCalledTimes(3);
    const offsets = calls.filter((c) => c.method === "getUpdates").map((c) => c.body.offset);
    expect(offsets).toEqual([undefined, undefined, undefined, "4"]);
    expect(calls.filter((c) => c.method === "answerCallbackQuery").map((c) => c.body.text)).toEqual(["⚠️ Could not save your answer yet. Retrying…", "saved"]);
  });
});
