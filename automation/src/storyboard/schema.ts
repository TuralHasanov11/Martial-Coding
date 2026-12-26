import { z } from "zod";

/**
 * The storyboard is the contract between Claude (author) and Remotion (renderer).
 * Claude never writes rendering code: it picks from a fixed vocabulary of scene
 * templates and fills in typed slots. That keeps every unattended render
 * deterministic, on-brand and impossible to break with malformed output.
 *
 * Structured outputs do not support min/max constraints on the wire; the SDK strips
 * them and we re-validate with `StoryboardSchema` after parsing.
 */

/** Curated lucide-react icons (PascalCase export names). Checked against the package in tests. */
export const ICONS = [
  "Bot", "Brain", "Sparkles", "Zap", "Rocket", "Gauge", "Timer", "Clock",
  "Code", "Terminal", "Braces", "GitBranch", "GitPullRequest", "Bug", "Wrench", "Settings",
  "Cpu", "Server", "Database", "Cloud", "Layers", "Boxes", "Package", "Puzzle",
  "Shield", "ShieldCheck", "Lock", "KeyRound", "Eye", "Search", "Globe", "Network",
  "MessageSquare", "FileText", "BookOpen", "GraduationCap", "Lightbulb", "Target", "TrendingUp", "TrendingDown",
  "BarChart3", "PieChart", "DollarSign", "Coins", "Percent", "Scale", "Users", "Building2",
  "Workflow", "Bolt", "CheckCircle2", "XCircle", "AlertTriangle", "Star", "Trophy", "Flame",
  "Download", "Upload", "Link", "Smartphone", "Monitor", "Laptop", "Image", "Mic",
] as const;
export const IconSchema = z.enum(ICONS);
export type IconName = z.infer<typeof IconSchema>;

export const ACCENTS = ["violet", "cyan", "orange", "green", "pink", "blue"] as const;

const narration = z
  .string()
  .describe(
    "English voice-over for this scene, spoken by the narrator. Natural, casual, explanatory. Write numbers, units and symbols as spoken English words (e.g. 'seventy-five percent'), keep product names exactly as in the article.",
  );

const emphasis = z
  .array(z.string())
  .describe("1-3 exact words copied from this scene's narration that get stressed: highlighted in subtitles and hit by a sound accent.");

const base = { narration, emphasis };

const cue = z
  .string()
  .describe(
    "1-2 words copied exactly from this scene's narration, at the moment the narrator starts talking about this item. The item appears on screen when that word is spoken. Items are named in order.",
  );

const callouts = z
  .array(z.string())
  .describe(
    "0-3 short on-screen callouts (max 4 words each, English) that add context to the main visual, e.g. 'vs Haiku 4.5', 'on average'. They pop in one by one while the narrator speaks, so the screen never sits still. Facts from the article only.",
  );

const HookScene = z.object({
  type: z.literal("hook"),
  ...base,
  headline: z.string().describe("Huge on-screen hook text, max 6 words, English"),
  subline: z.string().nullable().describe("Optional small line under the headline"),
  icon: IconSchema,
  callouts,
});

const BulletsScene = z.object({
  type: z.literal("bullets"),
  ...base,
  heading: z.string(),
  items: z.array(z.object({ icon: IconSchema, text: z.string().describe("max 7 words"), cue })).describe("2-4 items"),
});

const StatScene = z.object({
  type: z.literal("stat"),
  ...base,
  value: z.number().describe("The number exactly as stated in the article"),
  decimals: z.number().int().describe("Digits after the decimal point to display (0-2)"),
  prefix: z.string().nullable().describe("e.g. '$' or '~'"),
  suffix: z.string().nullable().describe("e.g. '%', 'x', 'ms'"),
  label: z.string().describe("What the number means, max 8 words"),
  icon: IconSchema,
  callouts,
});

const BarChartScene = z.object({
  type: z.literal("bar_chart"),
  ...base,
  heading: z.string(),
  unit: z.string().nullable().describe("Shown after values, e.g. '%'"),
  bars: z
    .array(z.object({ label: z.string(), value: z.number(), highlight: z.boolean(), cue }))
    .describe("2-6 bars, values copied exactly from the article; highlight the subject of the video"),
  note: z.string().nullable().describe("Small footnote such as the benchmark name"),
});

const ComparisonScene = z.object({
  type: z.literal("comparison"),
  ...base,
  heading: z.string(),
  left: z.object({ title: z.string(), cue, points: z.array(z.string()).describe("1-3 short points") }),
  right: z.object({ title: z.string(), cue, points: z.array(z.string()).describe("1-3 short points") }),
});

const QuoteScene = z.object({
  type: z.literal("quote"),
  ...base,
  text: z.string().describe("A short quote that appears verbatim in the article, max 25 words, in the article's own English wording"),
  attribution: z.string(),
  callouts,
});

const CodeScene = z.object({
  type: z.literal("code"),
  ...base,
  heading: z.string(),
  language: z.string().describe("Lower-case language id, e.g. csharp, typescript, python, bash, powershell, json, yaml; \"text\" for prompts and plain output"),
  code: z
    .string()
    .describe(
      "The article's own code, at most 10 short lines, max 40 characters per line. Copy it exactly and in order: you may leave lines out, change indentation and break a long line in two, nothing else. Indent with spaces the way an editor formats it: 4 per level for C#, Java, Python and PowerShell, 2 for JavaScript, TypeScript, JSON and YAML. Break a long line only where an editor would wrap it (after `=`, before `.Method(`, after `,`), and indent the continuation one level deeper than the line it continues. Prefer leaving a line out over breaking it more than once",
    ),
});

const StepsScene = z.object({
  type: z.literal("steps"),
  ...base,
  heading: z.string(),
  steps: z.array(z.object({ icon: IconSchema, title: z.string().describe("max 5 words"), cue })).describe("2-5 steps in order"),
});

const IconGridScene = z.object({
  type: z.literal("icon_grid"),
  ...base,
  heading: z.string(),
  items: z.array(z.object({ icon: IconSchema, label: z.string().describe("max 3 words"), cue })).describe("3-6 items"),
});

const elementCue = z
  .string()
  .nullable()
  .describe(
    "1-2 words copied exactly from this scene's narration, at the moment the narrator names this part: it is then highlighted (clicked, opened, switched or typed). null for parts that are only there for context.",
  );

const ScreenElementSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("label"), text: z.string().describe("Plain text or a section title, max 8 words"), cue: elementCue }),
  z.object({ type: z.literal("input"), text: z.string().describe("Text in the box, max 8 words"), cue: elementCue }),
  z.object({ type: z.literal("button"), text: z.string().describe("max 4 words"), cue: elementCue }),
  z.object({
    type: z.literal("menu"),
    text: z.string().describe("What the closed menu shows, max 4 words"),
    options: z.array(z.string()).describe("2-5 options, max 4 words each"),
    pick: z.string().describe("The option that gets highlighted; exactly one of `options`"),
    cue: elementCue,
  }),
  z.object({ type: z.literal("toggle"), text: z.string().describe("Setting name, max 6 words"), on: z.boolean().describe("State after the cue"), cue: elementCue }),
  z.object({
    type: z.literal("tabs"),
    items: z.array(z.string()).describe("2-4 tab names, max 2 words each"),
    active: z.string().describe("The open tab; exactly one of `items`"),
    cue: elementCue,
  }),
  z.object({
    type: z.literal("row"),
    text: z.string().describe("List or table row, max 5 words"),
    detail: z.string().nullable().describe("Small text on the right, max 3 words"),
    cue: elementCue,
  }),
  z.object({ type: z.literal("message"), from: z.enum(["user", "ai"]), text: z.string().describe("Chat message, max 14 words"), cue: elementCue }),
  z.object({ type: z.literal("terminal"), lines: z.array(z.string()).describe("1-4 lines, max 34 characters each"), cue: elementCue }),
]);
export type ScreenElement = z.infer<typeof ScreenElementSchema>;

const ScreenScene = z.object({
  type: z.literal("screen"),
  ...base,
  heading: z.string(),
  app: z.string().describe("Product name in the window's title bar, e.g. 'VS Code'"),
  sidebar: z
    .object({ items: z.array(z.string()).describe("2-5 entries, max 2 words each"), active: z.string().describe("The open entry; exactly one of `items`") })
    .nullable()
    .describe("Navigation on the left, only when it helps to find the feature"),
  elements: z
    .array(ScreenElementSchema)
    .describe("1-6 parts of the product's screen, top to bottom: only what the viewer needs to find and understand the feature. 1-3 of them have a cue."),
});

const DiagramScene = z.object({
  type: z.literal("diagram"),
  ...base,
  heading: z.string(),
  rows: z
    .array(z.array(z.object({ label: z.string().describe("max 3 words, unique in the diagram"), icon: IconSchema, cue })))
    .describe("1-4 rows of 1-3 boxes (2 to 7 boxes in all), top to bottom. With 4 rows, at most 2 boxes per row."),
  arrows: z
    .array(z.object({ from: z.string(), to: z.string() }))
    .describe("Box labels. Arrows only join boxes next to each other in a row, or in two rows that follow each other."),
});

const OutroScene = z.object({
  type: z.literal("outro"),
  ...base,
  headline: z.string().describe("One-line takeaway: what the viewer learned, max 7 words. Also shown on the thumbnail."),
  cta: z.string().describe("Short call to action, max 4 words, e.g. 'Follow for more'"),
});

export const SceneSchema = z.discriminatedUnion("type", [
  HookScene,
  BulletsScene,
  StatScene,
  BarChartScene,
  ComparisonScene,
  QuoteScene,
  CodeScene,
  StepsScene,
  IconGridScene,
  ScreenScene,
  DiagramScene,
  OutroScene,
]);
export type Scene = z.infer<typeof SceneSchema>;
export type SceneType = Scene["type"];

/** Wire schema sent to Claude (structured outputs). */
const LocalizedMetadata = z.object({
  title: z
    .string()
    .describe("YouTube Shorts title in this language, max 90 characters: starts with the product or topic name people search for, catchy but truthful"),
  description: z
    .string()
    .describe(
      "YouTube description in this language: 2-3 sentences whose first sentence names the product/topic and 2-3 search keywords, then the source line, then the outro's debate question, then 4-8 hashtags. No arrows.",
    ),
});

export const StoryboardWireSchema = z.object({
  metadata: z
    .object({ en: LocalizedMetadata, de: LocalizedMetadata, ru: LocalizedMetadata, tr: LocalizedMetadata, az: LocalizedMetadata })
    .describe("Title and description in English, German, Russian, Turkish and Azerbaijani (Latin script)"),
  tags: z.array(z.string()).describe("5-12 YouTube tags, lowercase"),
  thumbnail_text: z
    .string()
    .describe("2-4 word English punchline that names the topic, e.g. 'Haiku 5.5 is here'. Dominant text of the thumbnail."),
  accent: z.enum(ACCENTS).describe("Accent color family that fits the topic"),
  scenes: z.array(SceneSchema).describe("Ordered scenes. First must be 'hook', last must be 'outro'. 5-12 scenes."),
});
export type StoryboardWire = z.infer<typeof StoryboardWireSchema>;

/** Strict local validation applied after Claude answers. */
export const StoryboardSchema = StoryboardWireSchema.superRefine((sb, ctx) => {
  const issue = (message: string, path: (string | number)[] = []) => ctx.addIssue({ code: "custom", message, path });
  if (sb.scenes.length < 4 || sb.scenes.length > 14) issue(`expected 4-14 scenes, got ${sb.scenes.length}`, ["scenes"]);
  if (sb.scenes[0]?.type !== "hook") issue("first scene must be 'hook'", ["scenes", 0]);
  if (sb.scenes.at(-1)?.type !== "outro") issue("last scene must be 'outro'", ["scenes", sb.scenes.length - 1]);
  for (const [lang, m] of Object.entries(sb.metadata)) {
    if (m.title.trim() === "") issue(`empty ${lang} title`, ["metadata", lang, "title"]);
    if (m.title.length > 100) issue(`${lang} title longer than 100 characters`, ["metadata", lang, "title"]);
    if (m.description.trim() === "") issue(`empty ${lang} description`, ["metadata", lang, "description"]);
    if (m.description.length > 4800) issue(`${lang} description longer than 4800 characters`, ["metadata", lang, "description"]);
  }
  sb.scenes.forEach((s, i) => {
    const p = ["scenes", i];
    if (s.narration.trim().length < 3) issue("empty narration", p);
    if (s.type === "bullets" && (s.items.length < 2 || s.items.length > 4)) issue("bullets needs 2-4 items", p);
    if (s.type === "bar_chart" && (s.bars.length < 2 || s.bars.length > 6)) issue("bar_chart needs 2-6 bars", p);
    if (s.type === "bar_chart" && s.bars.some((b) => !Number.isFinite(b.value) || b.value < 0)) issue("bar values must be >= 0", p);
    if (s.type === "steps" && (s.steps.length < 2 || s.steps.length > 5)) issue("steps needs 2-5 steps", p);
    if (s.type === "icon_grid" && (s.items.length < 3 || s.items.length > 6)) issue("icon_grid needs 3-6 items", p);
    if (s.type === "code" && s.code.split("\n").length > 12) issue("code longer than 12 lines", p);
    if (s.type === "stat" && (s.decimals < 0 || s.decimals > 2)) issue("decimals must be 0-2", p);
    for (const [text, limit, field] of textLimits(s)) {
      if (countWords(text) > limit) issue(`${field} "${text}" has ${countWords(text)} words; keep it to ${limit} or fewer so it fits on screen`, p);
    }
    if (s.type === "code") {
      const long = s.code.split("\n").find((l) => l.length > MAX_CODE_LINE_CHARS);
      if (long) issue(`code line longer than ${MAX_CODE_LINE_CHARS} characters: "${long}"`, p);
    }
    if ("callouts" in s && s.callouts.length > 3) issue("at most 3 callouts", p);
    if (s.type === "screen") for (const problem of screenProblems(s)) issue(problem, p);
    if (s.type === "diagram") for (const problem of diagramProblems(s)) issue(problem, p);
  });
  if (countWords(sb.thumbnail_text) > 6) issue("thumbnail_text must be 2-4 words", ["thumbnail_text"]);
});

/** Tallest screen that still fits above the subtitles at a readable size, in rows. */
const MAX_SCREEN_ROWS = 8;

/** Height of one screen element in rows, with menus counted open. */
export function elementRows(e: ScreenElement): number {
  switch (e.type) {
    case "menu":
      return e.cue ? 1.3 + 0.75 * e.options.length : 1;
    case "message":
      return 0.6 + 0.5 * Math.ceil(e.text.length / 30);
    case "terminal":
      return 0.5 + 0.6 * e.lines.length;
    case "label":
      return 0.7;
    default:
      return 1;
  }
}

function screenProblems(s: Extract<Scene, { type: "screen" }>): string[] {
  const out: string[] = [];
  const oneOf = (value: string, list: string[], what: string) => {
    if (!list.includes(value)) out.push(`${what} "${value}" must be exactly one of: ${list.join(", ")}`);
  };
  const size = (n: number, min: number, max: number, what: string) => {
    if (n < min || n > max) out.push(`${what}: expected ${min}-${max}, got ${n}`);
  };
  size(s.elements.length, 1, 9, "screen elements");
  size(s.elements.filter((e) => e.cue).length, 1, 4, "screen elements with a cue");
  if (s.sidebar) {
    size(s.sidebar.items.length, 2, 5, "sidebar items");
    oneOf(s.sidebar.active, s.sidebar.items, "sidebar active");
  }
  for (const e of s.elements) {
    if (e.type === "menu") {
      size(e.options.length, 2, 5, "menu options");
      oneOf(e.pick, e.options, "menu pick");
    }
    if (e.type === "tabs") {
      size(e.items.length, 2, 4, "tabs");
      oneOf(e.active, e.items, "active tab");
    }
    if (e.type === "terminal") {
      size(e.lines.length, 1, 4, "terminal lines");
      const limit = s.sidebar ? 30 : MAX_CODE_LINE_CHARS;
      const long = e.lines.find((l) => l.length > limit);
      if (long) out.push(`terminal line longer than ${limit} characters: "${long}"`);
    }
  }
  const rows = s.elements.reduce((n, e) => n + elementRows(e), 0);
  if (rows > MAX_SCREEN_ROWS) out.push("the screen is too tall for the video: remove elements, menu options or text that the viewer does not need");
  return out;
}

function diagramProblems(s: Extract<Scene, { type: "diagram" }>): string[] {
  const out: string[] = [];
  const at = new Map<string, [row: number, col: number]>();
  s.rows.forEach((r, i) => r.forEach((b, j) => at.set(b.label, [i, j])));
  const boxes = s.rows.flat().length;
  const perRow = s.rows.length === 4 ? 2 : 3;
  if (boxes < 2 || boxes > 7) out.push(`diagram needs 2-7 boxes, got ${boxes}`);
  if (s.rows.length > 4 || s.rows.some((r) => r.length < 1 || r.length > perRow)) out.push("diagram needs 1-4 rows of 1-3 boxes (at most 2 per row when there are 4 rows)");
  if (at.size !== boxes) out.push("diagram box labels must be unique");
  if (s.arrows.length === 0) out.push("diagram needs at least one arrow");
  for (const { from, to } of s.arrows) {
    const a = at.get(from);
    const b = at.get(to);
    if (!a || !b) {
      out.push(`arrow "${from}" -> "${to}": no box is labelled "${a ? to : from}"`);
      continue;
    }
    const rows = Math.abs(a[0] - b[0]);
    const neighbours = rows === 1 || (rows === 0 && Math.abs(a[1] - b[1]) === 1);
    if (!neighbours) out.push(`arrow "${from}" -> "${to}" must join neighbours: boxes side by side, or in rows that follow each other`);
  }
  return out;
}

/** Hard ceiling on code line length; the renderer shrinks the font for anything up to this. */
export const MAX_CODE_LINE_CHARS = 42;

/**
 * Word limits that would break the layout if exceeded. They are deliberately looser
 * than the limits asked for in the field descriptions: the renderer shrinks text that
 * is a little long, and only text that cannot fit at all costs a repair round-trip.
 */
export function textLimits(s: Scene): Array<[text: string, limit: number, field: string]> {
  const out: Array<[string, number, string]> = [];
  if ("heading" in s) out.push([s.heading, 12, "heading"]);
  if ("callouts" in s) for (const c of s.callouts) out.push([c, 6, "callout"]);
  switch (s.type) {
    case "hook":
      out.push([s.headline, 9, "headline"]);
      if (s.subline) out.push([s.subline, 12, "subline"]);
      break;
    case "bullets":
      for (const it of s.items) out.push([it.text, 11, "bullet"]);
      break;
    case "stat":
      out.push([s.label, 12, "label"]);
      break;
    case "steps":
      for (const st of s.steps) out.push([st.title, 8, "step title"]);
      break;
    case "icon_grid":
      for (const it of s.items) out.push([it.label, 5, "grid label"]);
      break;
    case "comparison":
      for (const side of [s.left, s.right]) {
        out.push([side.title, 5, "comparison title"]);
        for (const pt of side.points) out.push([pt, 10, "comparison point"]);
      }
      break;
    case "quote":
      out.push([s.text, 35, "quote"]);
      break;
    case "screen":
      out.push([s.app, 5, "app"]);
      for (const it of s.sidebar?.items ?? []) out.push([it, 3, "sidebar item"]);
      for (const e of s.elements) {
        if ("text" in e) out.push([e.text, e.type === "message" ? 20 : e.type === "button" || e.type === "menu" ? 5 : 9, e.type]);
        if (e.type === "menu") for (const o of e.options) out.push([o, 5, "menu option"]);
        if (e.type === "tabs") for (const t of e.items) out.push([t, 3, "tab"]);
        if (e.type === "row" && e.detail) out.push([e.detail, 4, "row detail"]);
      }
      break;
    case "diagram":
      for (const b of s.rows.flat()) out.push([b.label, 4, "diagram box"]);
      break;
    case "outro":
      out.push([s.headline, 10, "headline"]);
      out.push([s.cta, 6, "cta"]);
      break;
    default:
      break;
  }
  return out;
}
export type Storyboard = z.infer<typeof StoryboardSchema>;

export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export function totalNarrationWords(sb: Pick<Storyboard, "scenes">): number {
  return sb.scenes.reduce((n, s) => n + countWords(s.narration), 0);
}
