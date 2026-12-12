import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM entry point without type declarations
import { parseTaskArgs } from "../task.mjs";

describe("task.mjs: the only entry point the Claude scheduled task may run", () => {
  it("maps the four allowed commands", () => {
    expect(parseTaskArgs(["poll"])).toEqual(["poll"]);
    expect(parseTaskArgs(["article", "2026-12-11-x-ab12"])).toEqual(["article", "2026-12-11-x-ab12"]);
    expect(parseTaskArgs(["check", "2026-12-11-x-ab12"])).toEqual(["storyboard-check", "2026-12-11-x-ab12"]);
    expect(parseTaskArgs(["render-start"])).toEqual(["render-start"]);
  });

  it("rejects anything else: unknown commands, flags, missing, extra or unsafe ids", () => {
    for (const argv of [[], ["render"], ["produce", "x"], ["--script-shell=x"], ["poll", "x"], ["article"], ["article", "../x"], ["article", "--node-options=x"], ["check", "a", "b"]]) {
      expect(() => parseTaskArgs(argv), JSON.stringify(argv)).toThrow();
    }
  });
});
