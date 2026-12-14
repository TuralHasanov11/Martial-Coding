import { describe, expect, it } from "vitest";
import { DEFAULT_MAX_VIDEO_SECONDS, loadConfig, SHORTS_MAX_SECONDS } from "../src/config";

describe("MAX_VIDEO_SECONDS", () => {
  it("defaults to the longest video YouTube still treats as a Short", () => {
    expect(DEFAULT_MAX_VIDEO_SECONDS).toBe(SHORTS_MAX_SECONDS);
    expect(loadConfig({}, []).MAX_VIDEO_SECONDS).toBe(180);
  });
  it("never goes over the 3-minute Shorts limit", () => {
    expect(SHORTS_MAX_SECONDS).toBe(180);
    expect(loadConfig({ MAX_VIDEO_SECONDS: "180" }, []).MAX_VIDEO_SECONDS).toBe(180);
    expect(() => loadConfig({ MAX_VIDEO_SECONDS: "181" }, [])).toThrow();
    expect(() => loadConfig({ MAX_VIDEO_SECONDS: "29" }, [])).toThrow();
  });
});

describe("Claude", () => {
  it("needs no Claude API key: storyboards come from the Claude desktop scheduled task", () => {
    const config = loadConfig(
      { GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b", GOOGLE_REFRESH_TOKEN: "c", SPREADSHEET_ID: "s", TELEGRAM_BOT_TOKEN: "d", TELEGRAM_CHAT_ID: "e" },
      ["google", "telegram"],
    );
    expect("ANTHROPIC_API_KEY" in config).toBe(false);
    expect("CLAUDE_MODEL" in config).toBe(false);
  });
});
