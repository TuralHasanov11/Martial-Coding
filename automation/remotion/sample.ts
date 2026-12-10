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

const estimate = estimateWords(sampleStoryboard.scenes.map((s) => s.narration));

export const sampleProps: VideoProps = {
  storyboard: sampleStoryboard,
  timeline: buildTimeline({
    sceneCount: sampleStoryboard.scenes.length,
    sceneEmphasis: sampleStoryboard.scenes.map((s) => s.emphasis),
    words: estimate.words,
    audioDuration: estimate.duration,
    fps: 30,
  }),
  narrationFile: null,
  sfxFile: null,
  enable3d: true,
};
