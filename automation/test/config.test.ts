import { describe, expect, it } from "vitest";
import { DEFAULT_MAX_VIDEO_SECONDS, loadConfig, SHORTS_MAX_SECONDS } from "../src/config";

describe("MAX_VIDEO_SECONDS", () => {
  it("defaults to a one-minute Short", () => {
    expect(DEFAULT_MAX_VIDEO_SECONDS).toBe(60);
    expect(loadConfig({}, []).MAX_VIDEO_SECONDS).toBe(60);
  });
  it("can be raised up to the 3-minute Shorts limit and no further", () => {
    expect(SHORTS_MAX_SECONDS).toBe(180);
    expect(loadConfig({ MAX_VIDEO_SECONDS: "180" }, []).MAX_VIDEO_SECONDS).toBe(180);
    expect(() => loadConfig({ MAX_VIDEO_SECONDS: "181" }, [])).toThrow();
    expect(() => loadConfig({ MAX_VIDEO_SECONDS: "29" }, [])).toThrow();
  });
});
