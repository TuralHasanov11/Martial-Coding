import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { Article } from "../article/extract";
import type { AppConfig } from "../config";
import { log } from "../util/log";
import { buildUserPrompt, SYSTEM_PROMPT } from "./prompt";
import { type Storyboard, StoryboardSchema, StoryboardWireSchema, totalNarrationWords } from "./schema";

export interface StoryboardRequest {
  article: Article;
  /** Upper bound on total narration words (derived from the max video length). */
  maxWords: number;
  /** Problems found in a previous attempt (validation errors, too long...). */
  feedback?: string;
}

export interface StoryboardResult {
  storyboard: Storyboard;
  model: string;
}

/**
 * Asks Claude for a storyboard using structured outputs, then validates it with the
 * strict local schema. One repair round-trip is attempted on validation failure.
 */
export class StoryboardWriter {
  private readonly client: Anthropic;

  constructor(private readonly config: Pick<AppConfig, "ANTHROPIC_API_KEY" | "CLAUDE_MODEL" | "CLAUDE_EFFORT">) {
    this.client = new Anthropic({ apiKey: config.ANTHROPIC_API_KEY });
  }

  async write(req: StoryboardRequest): Promise<StoryboardResult> {
    let feedback = req.feedback;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const raw = await this.request(req.article, req.maxWords, feedback);
      const checked = StoryboardSchema.safeParse(raw.parsed);
      if (checked.success) {
        const words = totalNarrationWords(checked.data);
        const missingSource = Object.entries(checked.data.metadata)
          .filter(([, m]) => !m.description.includes(req.article.url))
          .map(([lang]) => lang);
        if (words <= req.maxWords * 1.1 && missingSource.length === 0) return { storyboard: checked.data, model: raw.model };
        feedback = [
          words > req.maxWords * 1.1 ? `Total narration is ${words} words; the limit is ${req.maxWords}. Cut it down.` : "",
          missingSource.length ? `These descriptions lack the source line with ${req.article.url}: ${missingSource.join(", ")}` : "",
        ]
          .filter(Boolean)
          .join("\n");
      } else {
        feedback = checked.error.issues.map((i) => `- ${i.path.join(".")}: ${i.message}`).join("\n");
      }
      log.warn("Storyboard rejected, asking Claude to repair it", { attempt, feedback });
    }
    throw new Error(`Claude did not produce a valid storyboard after 2 attempts: ${feedback}`);
  }

  private async request(article: Article, maxWords: number, feedback?: string): Promise<{ parsed: unknown; model: string }> {
    const response = await this.client.beta.messages.parse({
      model: this.config.CLAUDE_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      // On a safety decline the API retries on a suitable fallback model inside the same call.
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: {
        effort: this.config.CLAUDE_EFFORT,
        format: betaZodOutputFormat(StoryboardWireSchema),
      },
      system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: buildUserPrompt(article, maxWords, feedback) }],
    });

    if (response.stop_reason === "refusal") {
      throw new Error(`Claude declined to write this storyboard (${response.stop_details?.category ?? "unknown category"})`);
    }
    if (response.stop_reason === "max_tokens") {
      throw new Error("Storyboard response was cut off at max_tokens");
    }
    if (!response.parsed_output) throw new Error("Claude returned no parseable storyboard");
    return { parsed: response.parsed_output, model: response.model };
  }
}
