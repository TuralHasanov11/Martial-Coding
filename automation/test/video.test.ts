import { beforeAll, describe, expect, it, vi } from "vitest";
import { sampleStoryboard } from "../remotion/sample";
import { buildTimeline, srtTime, toCaptions, toSrt, wordKey } from "../src/captions/timeline";
import { formatAlert, type FormattedMessage, TelegramNotifier } from "../src/notify/telegram";
import { type Scene, StoryboardSchema, totalNarrationWords } from "../src/storyboard/schema";
import { pickReferences } from "../src/tts/narrator";

// Replace only the network client: the notifier's private formatting runs for real,
// and the tests read the message it would have sent.
const { sendMessage } = vi.hoisted(() => ({ sendMessage: vi.fn(async (_req: unknown) => ({})) }));
vi.mock("node-telegram-bot-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node-telegram-bot-api")>()),
  Api: class {
    sendMessage = sendMessage;
  },
}));

describe("buildTimeline", () => {
  const words = [
    { scene: 0, text: "Claude", start: 0, end: 0.4 },
    { scene: 0, text: "is", start: 0.45, end: 0.6 },
    { scene: 0, text: "fast.", start: 0.65, end: 1.0 },
    { scene: 1, text: "Seventy-five", start: 1.5, end: 2.1 },
    { scene: 1, text: "percent", start: 2.15, end: 2.6 },
    { scene: 1, text: "cheaper.", start: 2.65, end: 3.1 },
  ];
  const tl = buildTimeline({ sceneCount: 2, sceneEmphasis: [["fast"], ["Cheaper"]], words, audioDuration: 3.2, fps: 30 });

  it("starts each scene just before its first word and covers the whole video", () => {
    expect(tl.scenes[0]!.startFrame).toBe(0);
    expect(tl.scenes[1]!.startFrame).toBe(Math.round((1.5 + 0.35 - 0.15) * 30));
    const covered = tl.scenes.reduce((n, s) => n + s.durationFrames, 0);
    expect(covered).toBe(tl.totalFrames);
    expect(tl.totalFrames).toBe(Math.ceil((0.35 + 3.2 + 2.5) * 30));
  });

  it("marks emphasis words case- and punctuation-insensitively", () => {
    expect(tl.words.filter((w) => w.emphasis).map((w) => w.text)).toEqual(["fast.", "cheaper."]);
    expect(wordKey("Claude's,")).toBe("claudes");
  });

  it("produces Remotion captions with leading spaces", () => {
    const caps = toCaptions(tl.words);
    expect(caps[0]!.text).toBe("Claude");
    expect(caps[1]!.text).toBe(" is");
    expect(caps[0]!.startMs).toBe(350);
  });

  it("writes SRT cues that break on sentences and scenes", () => {
    const srt = toSrt(tl.words);
    const blocks = srt.trim().split("\n\n");
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toBe("1\n00:00:00,350 --> 00:00:01,350\nClaude is fast.");
    expect(blocks[1]).toContain("Seventy-five percent cheaper.");
    expect(srtTime(3723.4567)).toBe("01:02:03,457");
  });
});

describe("storyboard schema", () => {
  it("accepts the English sample storyboard", () => {
    expect(StoryboardSchema.safeParse(sampleStoryboard).success).toBe(true);
    expect(totalNarrationWords(sampleStoryboard)).toBeGreaterThan(20);
  });

  it("rejects a storyboard that does not start with a hook or end with an outro", () => {
    const bad = { ...sampleStoryboard, scenes: [...sampleStoryboard.scenes].reverse() };
    const result = StoryboardSchema.safeParse(bad);
    expect(result.success).toBe(false);
    const messages = result.error!.issues.map((i) => i.message);
    expect(messages).toContain("first scene must be 'hook'");
    expect(messages).toContain("last scene must be 'outro'");
  });

  it("rejects an empty localized title", () => {
    const bad = { ...sampleStoryboard, metadata: { ...sampleStoryboard.metadata, az: { title: " ", description: "x" } } };
    expect(StoryboardSchema.safeParse(bad).error!.issues.map((i) => i.message)).toContain("empty az title");
  });
});

describe("pickReferences", () => {
  const samples = ["/v/voice-conversational.mp3", "/v/voice-informational.mp3", "/v/voice-narration.mp3", "/v/voice-persuasive.mp3"];
  const scenes = sampleStoryboard.scenes as Scene[];

  it("matches the delivery style to the scene type", () => {
    expect(pickReferences(scenes, samples, "auto").map((p) => p.split("/").pop())).toEqual([
      "voice-persuasive.mp3",
      "voice-informational.mp3",
      "voice-conversational.mp3",
      "voice-informational.mp3",
      "voice-persuasive.mp3",
    ]);
  });

  it("falls back to the narration sample and supports a fixed style", () => {
    expect(new Set(pickReferences(scenes, ["/v/voice-narration.mp3", "/v/other.mp3"], "auto"))).toEqual(new Set(["/v/voice-narration.mp3"]));
    expect(new Set(pickReferences(scenes, samples, "narration"))).toEqual(new Set(["/v/voice-narration.mp3"]));
    expect(() => pickReferences(scenes, samples, "whisper")).toThrow(/matches none/);
  });
});

describe("telegram", () => {
  let request: FormattedMessage & { chat_id: string; link_preview_options: { is_disabled: boolean } };
  let msg: FormattedMessage;
  let sends = 0;
  beforeAll(async () => {
    sendMessage.mockClear();
    await new TelegramNotifier({ token: "token", chatId: "42" }).videoReceived({
      title: "Haiku <5.5>",
      sourceName: "Claude Resources",
      postUrl: "https://x.dev/p?a=1&b=2",
      durationSec: 95.4,
      viewUrl: "https://drive.google.com/file/d/ID/view",
      downloadUrl: "https://drive.google.com/uc?export=download&id=ID",
      folderUrl: "https://drive.google.com/drive/folders/F",
      panelUrl: "https://drive.google.com/drive/folders/P",
      sheetUrl: "https://docs.google.com/spreadsheets/d/S",
    });
    sends = sendMessage.mock.calls.length;
    request = sendMessage.mock.calls[0]![0] as typeof request;
    msg = request;
  });
  const span = (e: { offset: number; length: number }) => msg.text.slice(e.offset, e.offset + e.length);

  it("sends one message to the configured chat without link previews", () => {
    expect(sends).toBe(1);
    expect(request.chat_id).toBe("42");
    expect(request.link_preview_options).toEqual({ is_disabled: true });
  });

  it("keeps titles verbatim and formats them with entities instead of HTML", () => {
    expect(msg.text).toContain("New video ready!");
    expect(msg.text).toContain("Haiku <5.5>");
    expect(msg.text).toContain("1:35");
    expect(msg.entities.filter((e) => e.type === "bold").map(span)).toEqual(["New video ready!", "Haiku <5.5>"]);
  });

  it("links the post and Drive pages with unescaped URLs", () => {
    const links = Object.fromEntries(msg.entities.filter((e) => e.type === "text_link").map((e) => [span(e), e.url]));
    expect(links).toMatchObject({ post: "https://x.dev/p?a=1&b=2", Download: "https://drive.google.com/uc?export=download&id=ID", Sheet: "https://docs.google.com/spreadsheets/d/S" });
  });

  it("builds the direct and panel buttons", () => {
    const buttons = msg.reply_markup!.inline_keyboard.flat();
    expect(buttons.map((b) => b.text)).toEqual(["▶️ Watch", "⬇️ Download", "📁 Folder", "🗂 Panel"]);
    expect(buttons.map((b) => "url" in b && b.url)).toContain("https://drive.google.com/uc?export=download&id=ID");
  });

  it("bolds the alert title and caps long details", () => {
    const alert = formatAlert("Video <failed>", "x".repeat(5000));
    expect(alert.text.startsWith("⚠️ Video <failed>\n\n")).toBe(true);
    expect(alert.text.length).toBeLessThan(3600);
    expect(alert.entities).toEqual([expect.objectContaining({ type: "bold", length: "Video <failed>".length })]);
  });
});
