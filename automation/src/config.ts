import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

/** Python packages live in this project's virtual environment, never in the global Python. */
export const VENV_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".venv");
export const VENV_PYTHON = process.platform === "win32" ? path.join(VENV_DIR, "Scripts", "python.exe") : path.join(VENV_DIR, "bin", "python");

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
 * Default length limit: anything YouTube still treats as a Short. The storyboard
 * instructions keep videos only as long as their topic needs.
 */
export const DEFAULT_MAX_VIDEO_SECONDS = SHORTS_MAX_SECONDS;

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
  SPREADSHEET_ID: z.string().min(1),
  /** When true, each uploaded video/subtitle/thumbnail gets "anyone with the link can view". */
  DRIVE_SHARE_PUBLIC_LINK: boolish.default(true),

  // Narration, generated locally with Kokoro (voice/narrate.py)
  /** A built-in English Kokoro voice: af_/am_ (American) or bf_/bm_ (British). */
  KOKORO_VOICE: z.string().default("am_michael"),
  TTS_SPEED: z.coerce.number().min(0.5).max(2).default(1),
  /** Defaults to the project's own virtual environment, created by `npm run voice:setup`. */
  PYTHON_BIN: z.string().default(VENV_PYTHON),
  WHISPER_MODEL: z.string().default("small"),

  // Telegram
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  TELEGRAM_CHAT_ID: z.string().min(1),

  // Behaviour
  MAX_VIDEOS_PER_RUN: intish(3),
  MAX_NEW_POSTS_PER_SOURCE: intish(3),
  MAX_ATTEMPTS: intish(3),
  /** Whole video, including lead-in and the subscribe scene. YouTube Shorts allow at most 3 minutes, so 180 is the ceiling. */
  MAX_VIDEO_SECONDS: intish(DEFAULT_MAX_VIDEO_SECONDS).pipe(z.number().min(30).max(SHORTS_MAX_SECONDS)),
  /** Remotion GL backend. "swangle" for Linux servers without GPU (GitHub Actions), "angle" for desktops. */
  RENDER_GL: z.enum(["angle", "angle-egl", "swangle", "egl", "swiftshader", "vulkan"]).default("swangle"),
  RENDER_CONCURRENCY: z
    .string()
    .optional()
    .transform((v) => (v ? Number.parseInt(v, 10) : null)),
  WORK_DIR: z.string().default("work"),
  /** Hand-off folder with the daily Claude scheduled task (queue/, storyboards/, done/). Never commit it. */
  STORYBOARD_QUEUE_DIR: z.string().default("storyboard-queue"),
  HTTP_USER_AGENT: z
    .string()
    .default("Mozilla/5.0 (compatible; MartialCodingBot/1.0; +https://www.youtube.com/@martialcoding3297)"),
});

export type AppConfig = z.infer<typeof EnvSchema>;

/** Keys each command really needs, so `poll` does not demand ElevenLabs keys etc. */
export const REQUIRED_KEYS = {
  google: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "SPREADSHEET_ID"],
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
