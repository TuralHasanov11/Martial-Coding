import type { QueueJob } from "./queue";
import { type ScreenElement, type Storyboard, StoryboardSchema, totalNarrationWords } from "./schema";

export type CheckResult = { ok: true; storyboard: Storyboard } | { ok: false; problems: string[] };

/** Narration may run this much over the word budget; the spoken-length check catches the rest. */
const WORD_TOLERANCE = 1.1;

/**
 * Validates a storyboard file written by the Claude scheduled task. The problems are
 * phrased as instructions, because they go back to Claude as feedback. `source` is the article
 * text the storyboard was written from; without it the code is not compared.
 */
export function checkStoryboard(raw: string, job: Pick<QueueJob, "post_url" | "max_words">, source: string | null = null): CheckResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return { ok: false, problems: [`The storyboard file is not valid JSON (${(err as Error).message}). Write the whole file again.`] };
  }
  const checked = StoryboardSchema.safeParse(parsed);
  if (!checked.success) {
    return { ok: false, problems: checked.error.issues.map((i) => `- ${i.path.join(".")}: ${i.message}`) };
  }
  const problems: string[] = [];
  const words = totalNarrationWords(checked.data);
  if (words > job.max_words * WORD_TOLERANCE) problems.push(`Total narration is ${words} words; the limit is ${job.max_words}. Cut it down.`);
  const missingSource = Object.entries(checked.data.metadata)
    .filter(([, m]) => !m.description.includes(job.post_url))
    .map(([lang]) => lang);
  if (missingSource.length) problems.push(`These descriptions lack the source line with ${job.post_url}: ${missingSource.join(", ")}`);
  if (source !== null) problems.push(...codeProblems(checked.data, source));
  return problems.length ? { ok: false, problems } : { ok: true, storyboard: checked.data };
}

/** Code without spacing, Markdown backticks and typographic quotes, so only real differences remain. */
const bareCode = (s: string) => s.replace(/[\s`]+/g, "").replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'");
/** "...", "// ..." or "# ...": marks lines that were left out. */
const isOmission = (line: string) => /^(?:\/\/|#|--|\/\*)?\s*(?:\.{3}|\u2026)\s*(?:\*\/)?$/.test(line.trim());

/** Code must be the article's own, in the article's order; a post with code must show some of it. */
function codeProblems(sb: Storyboard, source: string): string[] {
  const scenes = sb.scenes.filter((s) => s.type === "code");
  if (scenes.length === 0) {
    return /^```/m.test(source) ? ["The article contains code, but the storyboard has no code scene. Add one with the snippet that shows best what is new."] : [];
  }
  const article = bareCode(source);
  const problems: string[] = [];
  for (const scene of scenes) {
    let from = 0;
    for (const line of scene.code.split("\n")) {
      const want = bareCode(line);
      if (!want || isOmission(line)) continue;
      const at = article.indexOf(want, from);
      if (at < 0) {
        problems.push(`This code line is not in the article, or not in this order: "${line.trim()}". Copy code exactly; you may only leave lines out, re-indent, or break a long line in two.`);
        break;
      }
      from = at + want.length;
    }
  }
  return problems;
}

const plain = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** Names on redrawn product screens that the article text does not contain: Claude may have misread a picture. */
export function unknownScreenLabels(sb: Storyboard, source: string | null): string[] {
  if (source === null) return [];
  const article = plain(source);
  const names = sb.scenes.flatMap((s) => (s.type === "screen" ? [s.app, ...(s.sidebar?.items ?? []), ...s.elements.flatMap(interfaceNames)] : []));
  return [...new Set(names)].filter((n) => !article.includes(plain(n)));
}

function interfaceNames(e: ScreenElement): string[] {
  switch (e.type) {
    case "button":
    case "toggle":
    case "row":
      return [e.text];
    case "menu":
      return [e.text, ...e.options];
    case "tabs":
      return e.items;
    default:
      return [];
  }
}
