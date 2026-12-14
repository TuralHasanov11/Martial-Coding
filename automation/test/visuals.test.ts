import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sampleStoryboard, visualsStoryboard } from "../remotion/sample";
import { planScene, planScenes, sceneCues } from "../remotion/timing";
import { extractArticle } from "../src/article/extract";
import { imageInfo, isPublicHttps, savePictures } from "../src/article/pictures";
import { buildTimeline, estimateWords } from "../src/captions/timeline";
import { checkStoryboard, unknownScreenLabels } from "../src/storyboard/check";
import { StoryboardQueue } from "../src/storyboard/queue";
import { type Scene, StoryboardSchema } from "../src/storyboard/schema";

type ScreenScene = Extract<Scene, { type: "screen" }>;
type DiagramScene = Extract<Scene, { type: "diagram" }>;

const job = { post_url: "https://www.anthropic.com/claude-haiku-5-5", max_words: 400 };
const withScenes = (...scenes: Scene[]) => ({ ...sampleStoryboard, scenes: [sampleStoryboard.scenes[0]!, sampleStoryboard.scenes[1]!, ...scenes, sampleStoryboard.scenes.at(-1)!] });
const issues = (sb: unknown) => StoryboardSchema.safeParse(sb).error?.issues.map((i) => i.message) ?? [];
const code = (text: string): Scene => ({ type: "code", narration: "Here is the code.", emphasis: [], heading: "The code", language: "csharp", code: text });
const screen = (patch: Partial<ScreenScene> = {}): ScreenScene => ({
  type: "screen",
  narration: "Open the picker and choose Ask.",
  emphasis: [],
  heading: "Ask without edits",
  app: "VS Code",
  sidebar: null,
  elements: [{ type: "menu", text: "Agent", options: ["Agent", "Ask"], pick: "Ask", cue: "Ask" }],
  ...patch,
});
const diagram = (patch: Partial<DiagramScene> = {}): DiagramScene => ({
  type: "diagram",
  narration: "The app calls the server, and the server reads files.",
  emphasis: [],
  heading: "How it works",
  rows: [
    [{ label: "App", icon: "Laptop", cue: "app" }],
    [
      { label: "Server", icon: "Server", cue: "server" },
      { label: "Files", icon: "FileText", cue: "files" },
    ],
  ],
  arrows: [
    { from: "App", to: "Server" },
    { from: "Server", to: "Files" },
  ],
  ...patch,
});

describe("code scenes show the post's own code", () => {
  const source = 'Intro.\n\n```\nvar client = new ChatClient(model: "haiku");\nvar reply = await client.AskAsync("Hi");\nConsole.WriteLine(reply);\n```\n\nEnd.';
  const check = (sb: unknown, src: string | null = source) => checkStoryboard(JSON.stringify(sb), job, src);

  it("accepts lines that are wrapped, re-indented or left out", () => {
    expect(check(withScenes(code("var client = new ChatClient(\n  model: “haiku”);\n// ...\nConsole.WriteLine(reply);"))).ok).toBe(true);
  });
  it("rejects a line that is not in the post, and lines in the wrong order", () => {
    expect(check(withScenes(code("var client = new FakeClient();")))).toEqual({ ok: false, problems: [expect.stringContaining('"var client = new FakeClient();"')] });
    expect(check(withScenes(code("Console.WriteLine(reply);\nvar client = new ChatClient("))).ok).toBe(false);
  });
  it("asks for a code scene when the post has code, and only then", () => {
    expect(check(sampleStoryboard)).toEqual({ ok: false, problems: [expect.stringContaining("code scene")] });
    expect(check(sampleStoryboard, "Only prose here.").ok).toBe(true);
  });
  it("skips the comparison when the article text was never saved", () => {
    expect(check(withScenes(code("anything()")), null).ok).toBe(true);
  });
});

describe("screen scenes", () => {
  it("accepts the sample with every kind of element", () => {
    expect(issues(visualsStoryboard)).toEqual([]);
  });
  it("needs something to highlight, a real menu pick and room on the screen", () => {
    expect(issues(withScenes(screen({ elements: [{ type: "button", text: "Keep", cue: null }] })))).toContainEqual(expect.stringContaining("cue"));
    expect(issues(withScenes(screen({ elements: [{ type: "menu", text: "Agent", options: ["Agent", "Ask"], pick: "Plan", cue: "Ask" }] })))).toContainEqual(expect.stringContaining('"Plan"'));
    const tall = Array.from({ length: 9 }, (_, i) => ({ type: "row" as const, text: `Row ${i}`, detail: null, cue: i ? null : "Ask" }));
    expect(issues(withScenes(screen({ elements: tall })))).toContainEqual(expect.stringContaining("too tall"));
  });
  it("highlights an element when the narrator names it, with a sound", () => {
    const scene = screen();
    const { words, duration } = estimateWords([scene.narration]);
    const tl = buildTimeline({ sceneCount: 1, sceneEmphasis: [[]], words, audioDuration: duration, fps: 30 });
    const plan = planScene(scene, 0, tl);
    const spoken = tl.words.find((w) => w.text === "Ask.")!;
    expect(plan.items).toEqual([Math.round((spoken.start - 0.1) * 30)]);
    expect(sceneCues(scene, 0, plan)).toContainEqual(expect.objectContaining({ kind: "pop", frame: plan.items[0] }));
  });
  it("lists interface names the post never mentions, for a human to check", () => {
    const sb = withScenes(screen());
    expect(unknownScreenLabels(sb, "In VS Code, pick Ask in the agent picker.")).toEqual([]);
    expect(unknownScreenLabels(sb, "In VS Code, use the agent picker.")).toEqual(["Ask"]);
    expect(unknownScreenLabels(sb, null)).toEqual([]);
  });
});

describe("diagram scenes", () => {
  it("accepts arrows between neighbours and rejects the rest", () => {
    expect(issues(withScenes(diagram()))).toEqual([]);
    expect(issues(withScenes(diagram({ arrows: [{ from: "App", to: "Cache" }] })))).toContainEqual(expect.stringContaining('"Cache"'));
    const rows = ["A", "B", "C"].map((label) => [{ label, icon: "Bot" as const, cue: "app" }]);
    expect(issues(withScenes(diagram({ rows, arrows: [{ from: "A", to: "C" }] })))).toContainEqual(expect.stringContaining("neighbours"));
  });
  it("reveals the boxes in reading order", () => {
    const scenes = visualsStoryboard.scenes;
    const { words, duration } = estimateWords(scenes.map((s) => s.narration));
    const tl = buildTimeline({ sceneCount: scenes.length, sceneEmphasis: scenes.map(() => []), words, audioDuration: duration, fps: 30 });
    const i = scenes.findIndex((s) => s.type === "diagram");
    const items = planScenes(scenes, tl)[i]!.items;
    expect(items).toEqual([...items].sort((a, b) => a - b));
    expect(items).toHaveLength((scenes[i] as DiagramScene).rows.flat().length);
  });
});

describe("pictures in the article", () => {
  const prose = "<p>This is a long enough paragraph about the new agent picker in the editor, what it does and why it matters to you.</p>".repeat(6);
  const article = (html: string) => extractArticle(`<html><head><title>T</title></head><body><article><h1>T</h1>${prose}${html}${prose}</article></body></html>`, "https://blog.dev/p");

  it("numbers useful pictures in the text and skips portraits, emojis, banners and inline data", () => {
    const a = article(
      [
        '<img src="/a/ask.png" alt="Ask in the picker">',
        '<img src="/jane-96x96.jpg" alt="Jane">',
        '<img src="/emojis/like.svg" alt="like">',
        '<img src="/Blog_X-banner.png" alt="X banner image">',
        '<img src="data:image/png;base64,AA" alt="lazy">',
        '<img src="/b.webp">',
      ]
        .map((img) => `<p>${img}</p>`)
        .join(""),
    );
    expect(a.pictures).toEqual([
      { n: 1, url: "https://blog.dev/a/ask.png" },
      { n: 2, url: "https://blog.dev/b.webp" },
    ]);
    expect(a.text).toContain("[picture 1: Ask in the picker]");
    expect(a.text).toContain("[picture 2]");
  });
  it("only downloads https pictures from public host names", () => {
    for (const bad of ["http://blog.dev/a.png", "https://localhost/a.png", "https://127.0.0.1/a.png", "https://[::1]/a.png", "https://printer/a.png", "https://nas.local/a.png", "https://blog.dev:8443/a.png", "file:///c:/a.png"]) {
      expect(isPublicHttps(bad), bad).toBe(false);
    }
    expect(isPublicHttps("https://assets.claude.com/a.png")).toBe(true);
  });

  const png = (w: number, h: number) => {
    const b = Buffer.alloc(64);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b);
    b.writeUInt32BE(w, 16);
    b.writeUInt32BE(h, 20);
    return b;
  };
  it("recognises a picture by its content, not by its name", () => {
    expect(imageInfo(png(800, 400))).toEqual({ ext: "png", width: 800, height: 400 });
    expect(imageInfo(Buffer.from("<html>this is not a picture at all</html>"))).toBeNull();
  });

  describe("saving", () => {
    let root: string;
    beforeEach(async () => {
      root = await mkdtemp(path.join(tmpdir(), "pics-"));
    });
    afterEach(async () => {
      vi.unstubAllGlobals();
      await rm(root, { recursive: true, force: true });
    });

    it("keeps only real, large enough pictures, survives failures and does not follow redirects to local hosts", async () => {
      const files: Record<string, () => Response> = {
        "https://b.dev/1.png": () => new Response(new Uint8Array(png(800, 400))),
        "https://b.dev/2.png": () => new Response(new Uint8Array(png(64, 64))),
        "https://b.dev/3.png": () => new Response("<html>"),
        "https://b.dev/5.png": () => new Response(null, { status: 302, headers: { location: "https://localhost/secret.png" } }),
      };
      const fetched = vi.fn(async (url: string) => {
        if (!files[url]) throw new Error("offline");
        return files[url]();
      });
      vi.stubGlobal("fetch", fetched);
      const pictures = [1, 2, 3, 4, 5].map((n) => ({ n, url: `https://b.dev/${n}.png` }));
      expect(await savePictures(pictures, root, "ua")).toEqual(["1.png"]);
      expect(await readdir(root)).toEqual(["1.png"]);
      expect(fetched.mock.calls.some(([url]) => url.includes("localhost"))).toBe(false);
    });

    it("deletes the post's text and pictures once the video is done", async () => {
      const queue = new StoryboardQueue(root);
      await queue.enqueue({ video_id: "a", post_url: "https://x.dev/a", post_title: "", source_name: "", max_words: 100, queued_at: "2026-12-14" });
      await queue.saveSource("a", "text");
      expect(await queue.source("a")).toBe("text");
      await queue.complete("a");
      expect(await queue.source("a")).toBeNull();
    });
  });
});
