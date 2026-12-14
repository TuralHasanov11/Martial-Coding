/**
 * Sample props for Remotion Studio and the `preview` command (silent, no API calls).
 * Content uses only facts stated in https://www.anthropic.com/claude-haiku-5-5.
 * Timings are estimated from text length, so subtitles are approximate.
 */
import { buildTimeline, estimateWords } from "../src/captions/timeline";
import type { Storyboard } from "../src/storyboard/schema";
import type { VideoProps } from "./props";

const url = "https://www.anthropic.com/claude-haiku-5-5";

export const sampleStoryboard: Storyboard = {
  metadata: {
    en: { title: "Claude Haiku 5.5: fastest small model yet", description: `Sample.\nSource: ${url}\n#claude #ai` },
    de: { title: "Claude Haiku 5.5: das schnellste kleine Modell", description: `Beispiel.\nQuelle: ${url}\n#claude #ki` },
    ru: { title: "Claude Haiku 5.5: самая быстрая малая модель", description: `Пример.\nИсточник: ${url}\n#claude #ии` },
    tr: { title: "Claude Haiku 5.5: en hızlı küçük model", description: `Örnek.\nKaynak: ${url}\n#claude #yapayzeka` },
    az: { title: "Claude Haiku 5.5: ən sürətli kiçik model", description: `Nümunə.\nMənbə: ${url}\n#claude #ai` },
  },
  tags: ["claude", "anthropic", "haiku 5.5", "ai"],
  thumbnail_text: "Haiku 5.5 is here",
  accent: "violet",
  scenes: [
    {
      type: "hook",
      narration: "Anthropic just shipped its cheapest, fastest and most capable small model yet: Claude Haiku five point five.",
      emphasis: ["fastest"],
      headline: "Claude Haiku 5.5 is here",
      subline: "The fastest small model",
      icon: "Zap",
      callouts: [],
    },
    {
      type: "stat",
      narration: "Compared to Haiku four point five, it costs about seventy-five percent less to run on average.",
      emphasis: ["less"],
      value: 75,
      decimals: 0,
      prefix: "~",
      suffix: "%",
      label: "Cheaper than Haiku 4.5",
      icon: "Coins",
      callouts: ["Per token", "Same speed tier"],
    },
    {
      type: "bullets",
      narration: "It is built for high-volume work: summaries, classification, database queries and browser use.",
      emphasis: ["high-volume"],
      heading: "What is it good at?",
      items: [
        { icon: "FileText", text: "Summaries and compression", cue: "summaries" },
        { icon: "Database", text: "Database queries", cue: "database" },
        { icon: "Globe", text: "Browser use", cue: "browser" },
      ],
    },
    {
      type: "bar_chart",
      narration: "On Terminal-Bench four point oh, Haiku five point five scores thirty-nine point two percent, while Haiku four point five stays at zero.",
      emphasis: ["Terminal-Bench"],
      heading: "Terminal-Bench 4.0",
      unit: "%",
      bars: [
        { label: "Haiku 5.5", value: 39.2, highlight: true, cue: "Haiku five" },
        { label: "GPT-6 Luna", value: 16.4, highlight: false, cue: "GPT-6" },
        { label: "Haiku 4.5", value: 0, highlight: false, cue: "Haiku four" },
      ],
      note: "Agentic coding",
    },
    {
      type: "outro",
      narration: "Small, fast and cheap. Subscribe to Martial Coding, and tell me: would you move your agents to Haiku?",
      emphasis: ["Subscribe"],
      headline: "The new default small model",
      cta: "Follow for more",
    },
  ],
};

/**
 * A second sample, for the scenes redrawn from a post's screenshots and diagrams.
 * The first screen follows https://code.visualstudio.com/blogs/2026/11/18/copilot-harness; the rest only shows every part.
 */
export const visualsStoryboard: Storyboard = {
  ...sampleStoryboard,
  thumbnail_text: "New agent picker",
  accent: "blue",
  scenes: [
    sampleStoryboard.scenes[0]!,
    {
      type: "screen",
      narration: "In the chat box, open the agent picker and choose Ask. Now it answers your questions without editing files.",
      emphasis: ["Ask"],
      heading: "Ask without edits",
      app: "VS Code",
      sidebar: null,
      elements: [
        { type: "input", text: "Ask about your code", cue: null },
        { type: "menu", text: "Agent", options: ["Agent", "Ask", "Data"], pick: "Ask", cue: "Ask" },
      ],
    },
    {
      type: "screen",
      narration: "Type your question, and the answer appears right there. Then press Keep to accept the edits, or switch on auto approve.",
      emphasis: ["Keep"],
      heading: "Review in the chat",
      app: "VS Code",
      sidebar: { items: ["Chat", "Files", "Search"], active: "Chat" },
      elements: [
        { type: "tabs", items: ["Chat", "Changes"], active: "Chat", cue: null },
        { type: "message", from: "user", text: "Why does this test fail?", cue: null },
        { type: "message", from: "ai", text: "The mock returns null. I fixed two files.", cue: "answer" },
        { type: "row", text: "cart.test.ts", detail: "+4 -1", cue: null },
        { type: "button", text: "Keep", cue: "Keep" },
        { type: "toggle", text: "Auto approve", on: true, cue: "auto approve" },
      ],
    },
    {
      type: "diagram",
      narration: "The chat app calls the model server for answers, and a second server for embeddings, which live in a database.",
      emphasis: ["embeddings"],
      heading: "How it fits together",
      rows: [
        [{ label: "Chat app", icon: "MessageSquare", cue: "chat app" }],
        [
          { label: "Model server", icon: "Server", cue: "model server" },
          { label: "Embeddings", icon: "Layers", cue: "embeddings" },
        ],
        [{ label: "Database", icon: "Database", cue: "database" }],
      ],
      arrows: [
        { from: "Chat app", to: "Model server" },
        { from: "Chat app", to: "Embeddings" },
        { from: "Embeddings", to: "Database" },
      ],
    },
    {
      type: "screen",
      narration: "Or stay in the terminal and run the same thing with one command.",
      emphasis: ["terminal"],
      heading: "One command",
      app: "Terminal",
      sidebar: null,
      elements: [
        { type: "label", text: "Project folder", cue: null },
        { type: "terminal", lines: ["$ dotnet new console -n Demo", "The template was created."], cue: "command" },
      ],
    },
    sampleStoryboard.scenes.at(-1)!,
  ],
};

/** Silent props with timings estimated from the text. */
export function silentProps(storyboard: Storyboard): VideoProps {
  const estimate = estimateWords(storyboard.scenes.map((s) => s.narration));
  return {
    storyboard,
    timeline: buildTimeline({
      sceneCount: storyboard.scenes.length,
      sceneEmphasis: storyboard.scenes.map((s) => s.emphasis),
      words: estimate.words,
      audioDuration: estimate.duration,
      fps: 30,
    }),
    narrationFile: null,
    sfxFile: null,
    enable3d: true,
  };
}

export const sampleProps: VideoProps = silentProps(sampleStoryboard);
