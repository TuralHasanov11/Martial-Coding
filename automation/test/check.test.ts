import { describe, expect, it } from "vitest";
import { sampleStoryboard } from "../remotion/sample";
import { checkStoryboard } from "../src/storyboard/check";
import { totalNarrationWords } from "../src/storyboard/schema";

const url = "https://www.anthropic.com/claude-haiku-5-5";
const words = totalNarrationWords(sampleStoryboard);
const job = { post_url: url, max_words: words + 50 };
const raw = (patch: (sb: typeof sampleStoryboard) => void = () => {}) => {
  const sb = structuredClone(sampleStoryboard);
  patch(sb);
  return JSON.stringify(sb);
};

describe("checkStoryboard", () => {
  it("accepts a valid storyboard within the word budget", () => {
    const result = checkStoryboard(raw(), job);
    expect(result.ok).toBe(true);
  });

  it("reports a file that is not valid JSON (Claude stopped half-way)", () => {
    expect(checkStoryboard('{ "scenes": [', job)).toEqual({ ok: false, problems: [expect.stringMatching(/not valid JSON/)] });
  });

  it("reports schema problems with their path", () => {
    const result = checkStoryboard(raw((sb) => { sb.scenes[0] = { ...sb.scenes[1]! }; }), job);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems).toContainEqual(expect.stringMatching(/^- scenes\.0: .*first scene must be 'hook'/));
  });

  it("allows 10% over the word budget and no more", () => {
    expect(checkStoryboard(raw(), { post_url: url, max_words: Math.ceil(words / 1.1) }).ok).toBe(true);
    const limit = Math.floor(words / 1.1) - 1;
    expect(checkStoryboard(raw(), { post_url: url, max_words: limit })).toEqual({
      ok: false,
      problems: [`Total narration is ${words} words; the limit is ${limit}. Cut it down.`],
    });
  });

  it("names the descriptions that lack the source line", () => {
    const result = checkStoryboard(raw((sb) => { sb.metadata.de.description = "Ohne Quelle. #ki"; }), job);
    expect(result).toEqual({ ok: false, problems: [`These descriptions lack the source line with ${url}: de`] });
  });
});

describe("storyboard.schema.json", () => {
  it("matches the zod schema the pipeline validates against", async () => {
    const { readFile } = await import("node:fs/promises");
    const { z } = await import("zod");
    const { StoryboardWireSchema } = await import("../src/storyboard/schema");
    const committed = JSON.parse(await readFile(new URL("../storyboard/storyboard.schema.json", import.meta.url), "utf8"));
    expect(committed).toEqual(JSON.parse(JSON.stringify(z.toJSONSchema(StoryboardWireSchema))));
  });
});
