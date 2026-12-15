import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

/** Safety net for a lock whose process id was reused by another program, e.g. after a restart. */
export const LOCK_STALE_HOURS = 6;

export interface RenderLock {
  mtimeMs: number;
  /** Process that holds the lock; null when the file could not be parsed. */
  pid: number | null;
}

/** True while another render holds the lock. A lock left by a killed render is ignored at once. */
export function lockIsActive(lock: RenderLock | null, now: Date, isAlive: (pid: number) => boolean = processIsAlive): boolean {
  if (lock === null || now.getTime() - lock.mtimeMs >= LOCK_STALE_HOURS * 3600_000) return false;
  return lock.pid === null || isAlive(lock.pid);
}

export async function readLock(file: string): Promise<RenderLock | null> {
  try {
    const [{ mtimeMs }, text] = await Promise.all([stat(file), readFile(file, "utf8")]);
    const pid = Number.parseInt(text, 10);
    return { mtimeMs, pid: pid > 0 ? pid : null };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

/** Runs `work` while holding the lock; returns null without running it when another render is active. */
export async function withRenderLock<T>(file: string, now: Date, work: () => Promise<T>): Promise<T | null> {
  if (lockIsActive(await readLock(file), now)) return null;
  await mkdir(path.dirname(file), { recursive: true });
  await rm(file, { force: true });
  try {
    // "wx" fails when another render took the lock in the meantime.
    await writeFile(file, String(process.pid), { flag: "wx" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") return null;
    throw err;
  }
  try {
    return await work();
  } finally {
    await rm(file, { force: true });
  }
}

export function processIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0); // signal 0 only checks that the process exists
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}
