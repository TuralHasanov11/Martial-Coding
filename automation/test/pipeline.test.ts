import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { columnLetter, parseBool, VIDEO_COLUMNS, type VideoRow } from "../src/google/sheet-schema";
import type { StoredRow } from "../src/google/sheets";
import { makeVideoId, planSource } from "../src/pipeline/poll";
import { buildTimeline } from "../src/captions/timeline";
import { maxNarrationSeconds, pendingRows, WORDS_PER_SECOND, wordBudget } from "../src/pipeline/produce";
import { lockIsActive, withRenderLock } from "../src/pipeline/render-lock";
import type { DiscoveredPost } from "../src/sources/types";
import { formatLocalIso, localDate } from "../src/util/time";

const post = (n: number): DiscoveredPost => ({ url: `https://x.dev/p${n}`, title: `P${n}`, publishedAt: null });

describe("planSource", () => {
  const posts = [post(1), post(2), post(3), post(4), post(5)];

  it("first scan of a source only marks posts as seen", () => {
    const plan = planSource(posts, new Set(), false, 3);
    expect(plan.mode).toBe("seed");
    expect(plan.toQueue).toEqual([]);
    expect(plan.toMarkOnly).toHaveLength(5);
  });

  it("later scans queue only unseen posts", () => {
    const plan = planSource(posts, new Set(posts.slice(1).map((p) => p.url)), true, 3);
    expect(plan.toQueue).toEqual([post(1)]);
    expect(plan.toMarkOnly).toEqual([]);
  });

  it("caps a flood of new posts at the newest maxNew and marks the rest", () => {
    const plan = planSource(posts, new Set(), true, 2);
    expect(plan.toQueue).toEqual([post(1), post(2)]);
    expect(plan.toMarkOnly).toEqual([post(3), post(4), post(5)]);
  });
});

describe("makeVideoId", () => {
  it("is stable, dated in Berlin time and filesystem friendly", () => {
    const id = makeVideoId("https://www.anthropic.com/claude-haiku-5-5", new Date("2026-12-09T23:30:00Z"));
    expect(id).toMatch(/^mc-20261210-claude-haiku-5-5-[0-9a-f]{6}$/);
    expect(makeVideoId("https://www.anthropic.com/claude-haiku-5-5", new Date("2026-12-09T23:30:00Z"))).toBe(id);
    expect(makeVideoId("https://www.anthropic.com/other", new Date("2026-12-09T23:30:00Z"))).not.toBe(id);
  });
});

describe("pendingRows", () => {
  const row = (rowNumber: number, patch: Partial<VideoRow>): StoredRow<VideoRow> => ({
    rowNumber,
    data: { ...(Object.fromEntries(VIDEO_COLUMNS.map((c) => [c, ""])) as VideoRow), ...patch },
  });

  it("picks every unfinished video that has a storyboard, in sheet order", () => {
    const rows = [
      row(5, { video_id: "waiting", status: "awaiting_storyboard" }),
      row(8, { video_id: "no-storyboard", status: "awaiting_storyboard" }),
      row(9, { video_id: "rewritten", status: "needs_rewrite", attempts: "1" }),
      row(10, { video_id: "rewrite-pending", status: "needs_rewrite", attempts: "1" }),
      row(2, { video_id: "failed-retry", status: "failed", attempts: "1" }),
      row(4, { video_id: "ready", status: "ready" }),
    ];
    const has = (id: string) => !["no-storyboard", "rewrite-pending"].includes(id);
    expect(pendingRows(rows, 3, has).map((r) => r.data.video_id)).toEqual(["failed-retry", "waiting", "rewritten"]);
  });

  it("keeps retrying a video that used up its attempts, after all the others", () => {
    const rows = [row(2, { video_id: "failed-often", status: "failed", attempts: "3" }), row(3, { video_id: "new", status: "awaiting_storyboard" })];
    expect(pendingRows(rows, 3, () => true).map((r) => r.data.video_id)).toEqual(["new", "failed-often"]);
  });

  it("restarts a killed render at once instead of waiting hours", () => {
    const rows = [row(2, { video_id: "killed", status: "rendering", attempts: "1", updated_at: "2026-12-09T12:59:00+01:00" })];
    expect(pendingRows(rows, 3, () => true)).toHaveLength(1);
  });

  it("checks the status before the storyboard, so hand-edited rows with odd ids never break a run", () => {
    const rows = [row(2, { video_id: "", status: "" }), row(3, { video_id: "../x", status: "ready" })];
    const explode = () => {
      throw new Error("must not be called");
    };
    expect(pendingRows(rows, 3, explode)).toEqual([]);
  });

  it("never picks a failed row whose storyboard is gone", () => {
    const rows = [row(2, { video_id: "f", status: "failed", attempts: "1" })];
    expect(pendingRows(rows, 3, () => false)).toEqual([]);
  });
});

describe("wordBudget", () => {
  it("fits English narration in the time limit with a floor", () => {
    expect(WORDS_PER_SECOND).toBe(2.5);
    expect(wordBudget(180)).toBe(425);
    expect(wordBudget(10)).toBe(60);
  });

  it("accepts only narration that still fits with the subscribe scene", () => {
    const longest = maxNarrationSeconds(180);
    const tl = buildTimeline({ sceneCount: 1, sceneEmphasis: [[]], words: [], audioDuration: longest, fps: 30 });
    expect(tl.totalFrames / 30).toBeLessThanOrEqual(180);
    expect(tl.totalFrames / 30).toBeGreaterThan(179.8);
  });
});

describe("sheet helpers", () => {
  it("converts column indexes to A1 letters", () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(columnLetter)).toEqual(["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"]);
    expect(() => columnLetter(-1)).toThrow(RangeError);
  });
  it("parses checkbox-like booleans", () => {
    expect(parseBool("TRUE", false)).toBe(true);
    expect(parseBool(" yes ", false)).toBe(true);
    expect(parseBool("FALSE", true)).toBe(false);
    expect(parseBool("", true)).toBe(true);
    expect(parseBool(undefined, false)).toBe(false);
  });
  it("writes Berlin local time with its offset (summer and winter)", () => {
    expect(formatLocalIso(new Date("2026-12-09T21:43:15Z"), "Europe/Berlin")).toBe("2026-12-09T22:43:15+01:00");
    expect(formatLocalIso(new Date("2026-07-01T10:00:00Z"), "Europe/Berlin")).toBe("2026-07-01T12:00:00+02:00");
    expect(localDate(new Date("2026-12-31T23:30:00Z"), "Europe/Berlin")).toBe("2027-01-01");
  });
});

describe("render lock", () => {
  const now = new Date("2026-12-11T12:00:00Z");
  const lock = (hoursAgo: number, pid: number | null = 42) => ({ mtimeMs: now.getTime() - hoursAgo * 3600_000, pid });
  const alive = () => true;
  const dead = () => false;

  it("is held only while its process runs", () => {
    expect(lockIsActive(null, now, alive)).toBe(false);
    expect(lockIsActive(lock(5), now, alive)).toBe(true);
    expect(lockIsActive(lock(0.1), now, dead)).toBe(false);
  });
  it("expires after 6 hours even if the process id is in use again, and is respected when unreadable", () => {
    expect(lockIsActive(lock(6), now, alive)).toBe(false);
    expect(lockIsActive(lock(1, null), now, dead)).toBe(true);
  });
  it("lets one render in at a time and is released after a crash", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "lock-"));
    const file = path.join(dir, "logs", "render.lock");
    const inner = vi.fn(async () => 1);
    expect(await withRenderLock(file, new Date(), async () => [await withRenderLock(file, new Date(), inner)])).toEqual([null]);
    expect(inner).not.toHaveBeenCalled();
    await expect(withRenderLock(file, new Date(), async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(await withRenderLock(file, new Date(), inner)).toBe(1);
    await rm(dir, { recursive: true, force: true });
  });
});
