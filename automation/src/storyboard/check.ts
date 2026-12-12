import type { QueueJob } from "./queue";
import { type Storyboard, StoryboardSchema, totalNarrationWords } from "./schema";

export type CheckResult = { ok: true; storyboard: Storyboard } | { ok: false; problems: string[] };

/** Narration may run this much over the word budget; the spoken-length check catches the rest. */
const WORD_TOLERANCE = 1.1;

/**
 * Validates a storyboard file written by the Claude scheduled task. The problems are
 * phrased as instructions, because they go back to Claude as feedback.
 */
export function checkStoryboard(raw: string, job: Pick<QueueJob, "post_url" | "max_words">): CheckResult {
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
  return problems.length ? { ok: false, problems } : { ok: true, storyboard: checked.data };
}
