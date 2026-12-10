/**
 * Minimal structured logger. GitHub Actions logs of a public repository are
 * public, so callers must never pass secrets or private links here.
 */
type Level = "debug" | "info" | "warn" | "error";

function emit(level: Level, message: string, fields?: Record<string, unknown>): void {
  if (level === "debug" && !process.env.DEBUG) return;
  const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${message}${
    fields && Object.keys(fields).length ? ` ${JSON.stringify(fields)}` : ""
  }`;
  (level === "error" || level === "warn" ? console.error : console.log)(line);
}

export const log = {
  debug: (m: string, f?: Record<string, unknown>) => emit("debug", m, f),
  info: (m: string, f?: Record<string, unknown>) => emit("info", m, f),
  warn: (m: string, f?: Record<string, unknown>) => emit("warn", m, f),
  error: (m: string, f?: Record<string, unknown>) => emit("error", m, f),
};

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
