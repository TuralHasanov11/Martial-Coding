import { stat } from "node:fs/promises";

/** A render that has held the lock this long is assumed to have crashed. */
export const LOCK_STALE_HOURS = 6;

/** True while another render holds the lock (one render at a time, also across catch-up runs). */
export function lockIsActive(lockMtimeMs: number | null, now: Date, staleHours = LOCK_STALE_HOURS): boolean {
  return lockMtimeMs !== null && now.getTime() - lockMtimeMs < staleHours * 3600_000;
}

export async function lockMtime(file: string): Promise<number | null> {
  try {
    return (await stat(file)).mtimeMs;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}
