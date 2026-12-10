import { describe, expect, it } from "vitest";
import { columnLetter, parseBool, VIDEO_COLUMNS, type VideoRow } from "../src/google/sheet-schema";
import type { StoredRow } from "../src/google/sheets";
import { makeVideoId, planSource } from "../src/pipeline/poll";
import { pendingRows, WORDS_PER_SECOND, wordBudget } from "../src/pipeline/produce";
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
  const now = new Date("2026-12-09T12:00:00Z");
  const row = (rowNumber: number, patch: Partial<VideoRow>): StoredRow<VideoRow> => ({
    rowNumber,
    data: { ...(Object.fromEntries(VIDEO_COLUMNS.map((c) => [c, ""])) as VideoRow), ...patch },
  });

  it("picks queued rows, retryable failures and stuck renders, in sheet order", () => {
    const rows = [
      row(5, { video_id: "queued", status: "queued" }),
      row(2, { video_id: "failed-retry", status: "failed", attempts: "1" }),
      row(3, { video_id: "failed-final", status: "failed", attempts: "3" }),
      row(4, { video_id: "ready", status: "ready" }),
      row(6, { video_id: "stuck", status: "rendering", attempts: "1", updated_at: "2026-12-09T04:00:00+01:00" }),
      row(7, { video_id: "busy", status: "rendering", attempts: "1", updated_at: "2026-12-09T12:30:00+01:00" }),
    ];
    expect(pendingRows(rows, 3, now).map((r) => r.data.video_id)).toEqual(["failed-retry", "queued", "stuck"]);
  });
});

describe("wordBudget", () => {
  it("fits English narration in the time limit with a floor", () => {
    expect(WORDS_PER_SECOND).toBe(2.5);
    expect(wordBudget(180)).toBe(430);
    expect(wordBudget(10)).toBe(60);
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
