import { z } from "zod";

/**
 * All runtime configuration comes from environment variables, so the same code
 * runs unchanged on GitHub Actions, Windows Task Scheduler or a VPS.
 * Secrets are never hard-coded; see .env.example for the full list.
 */
const boolish = z
  .string()
  .optional()
  .transform((v) => (v === undefined ? undefined : ["1", "true", "yes", "on"].includes(v.trim().toLowerCase())));

/** YouTube Shorts length limit: https://support.google.com/youtube/answer/15424877 */
export const SHORTS_MAX_SECONDS = 180;
/**
 * Default length limit. News Shorts hold viewers best when they are tight, so the
 * default is a minute; raise MAX_VIDEO_SECONDS (up to 180) for dense topics.
 */
export const DEFAULT_MAX_VIDEO_SECONDS = 60;

const intish = (fallback: number) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v.trim() === "" ? fallback : Number.parseInt(v, 10)))
    .pipe(z.number().int().nonnegative());

const EnvSchema = z.object({
  // Google (OAuth "Desktop app" client + long-lived refresh token of Tural's account)
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  GOOGLE_REFRESH_TOKEN: z.string().min(1),
  SPREADSHEET_ID: z.string().default("1FURiZ6fjVia4AUwcaor14Ld_bckYDMM2zzaIk3daiBE"),
  DRIVE_FOLDER_ID: z.string().default("1vfgYWI232ydEiwGW_BxBcsfSPqOkorzN"),
  /** When true, each uploaded video/subtitle/thumbnail gets "anyone with the link can view". */
  DRIVE_SHARE_PUBLIC_LINK: boolish.default(true),

  // Claude (storyboard + English script + 5-language metadata)
  ANTHROPIC_API_KEY: z.string().min(1),
  CLAUDE_MODEL: z.string().default("claude-opus-5-5"),
  CLAUDE_EFFORT: z.enum(["low", "medium", "high", "xhigh", "max"]).default("high"),

  // Narration in Tural's own voice, generated in code (voice/narrate.py, Chatterbox Multilingual)
  /** Local folder with Tural's voice samples (e.g. ../docs/my-voices). Takes precedence over Drive. */
  VOICE_SAMPLES_DIR: z.string().optional(),
  /** Private Drive folder holding the same samples, for cloud runners (see `npm run voice:upload`). */
  VOICE_SAMPLES_DRIVE_FOLDER_ID: z.string().optional(),
  /** "auto" picks a delivery mode per scene; or a sample name such as "narration" for every scene. */
  VOICE_STYLE: z.string().default("auto"),
  PYTHON_BIN: z.string().default(process.platform === "win32" ? "python" : "python3"),
  TTS_DEVICE: z.enum(["auto", "cpu", "cuda", "mps"]).default("auto"),
  WHISPER_MODEL: z.string().default("small"),

  // Telegram
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  TELEGRAM_CHAT_ID: z.string().min(1),

  // Behaviour
  MAX_VIDEOS_PER_RUN: intish(2),
  MAX_NEW_POSTS_PER_SOURCE: intish(3),
  MAX_ATTEMPTS: intish(3),
  /** Whole video, including lead-in and outro tail. YouTube Shorts allow at most 3 minutes, so 180 is the ceiling. */
  MAX_VIDEO_SECONDS: intish(DEFAULT_MAX_VIDEO_SECONDS).pipe(z.number().min(30).max(SHORTS_MAX_SECONDS)),
  /** Remotion GL backend. "swangle" for Linux servers without GPU (GitHub Actions), "angle" for desktops. */
  RENDER_GL: z.enum(["angle", "angle-egl", "swangle", "egl", "swiftshader", "vulkan"]).default("swangle"),
  RENDER_CONCURRENCY: z
    .string()
    .optional()
    .transform((v) => (v ? Number.parseInt(v, 10) : null)),
  WORK_DIR: z.string().default("work"),
  HTTP_USER_AGENT: z
    .string()
    .default("Mozilla/5.0 (compatible; MartialCodingBot/1.0; +https://www.youtube.com/@martialcoding3297)"),
});

export type AppConfig = z.infer<typeof EnvSchema>;

/** Throws unless the voice samples can be found locally or on Drive. */
export function assertVoiceSamples(config: AppConfig): void {
  if (!config.VOICE_SAMPLES_DIR && !config.VOICE_SAMPLES_DRIVE_FOLDER_ID) {
    throw new Error("Set VOICE_SAMPLES_DIR (local folder) or VOICE_SAMPLES_DRIVE_FOLDER_ID (Drive folder) for the narrator voice samples");
  }
}

/** Keys each command really needs, so `poll` does not demand ElevenLabs keys etc. */
export const REQUIRED_KEYS = {
  google: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"],
  claude: ["ANTHROPIC_API_KEY"],
  telegram: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"],
} as const satisfies Record<string, ReadonlyArray<keyof AppConfig>>;

export type Capability = keyof typeof REQUIRED_KEYS;

/**
 * Parses the environment. Keys belonging to capabilities that the current
 * command does not use are filled with a placeholder so validation passes;
 * `assertCapabilities` guards the ones that are actually used.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env, needed: Capability[] = []): AppConfig {
  const missing = needed.flatMap((cap) => REQUIRED_KEYS[cap].filter((k) => !env[k] || env[k]!.trim() === ""));
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${[...new Set(missing)].join(", ")}`);
  }
  const placeholders = Object.fromEntries(
    Object.values(REQUIRED_KEYS)
      .flat()
      .filter((k) => !env[k] || env[k]!.trim() === "")
      .map((k) => [k, "__unset__"]),
  );
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ""));
  return EnvSchema.parse({ ...cleaned, ...placeholders });
}
