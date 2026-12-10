import { describe, expect, it } from "vitest";
import { loadConfig, SHORTS_MAX_SECONDS } from "../src/config";

describe("MAX_VIDEO_SECONDS", () => {
  it("defaults to the 3-minute YouTube Shorts limit", () => {
    expect(SHORTS_MAX_SECONDS).toBe(180);
    expect(loadConfig({}, []).MAX_VIDEO_SECONDS).toBe(180);
  });
  it("accepts a shorter limit and refuses anything above the Shorts limit", () => {
    expect(loadConfig({ MAX_VIDEO_SECONDS: "60" }, []).MAX_VIDEO_SECONDS).toBe(60);
    expect(() => loadConfig({ MAX_VIDEO_SECONDS: "181" }, [])).toThrow();
  });
});
