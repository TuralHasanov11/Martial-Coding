import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * The hand-off between the pipeline and the daily Claude desktop scheduled task.
 *
 *   queue/<video_id>.json        written by `poll`: what to write a storyboard for (never article text)
 *   storyboards/<video_id>.json  written by Claude, checked by `storyboard:check`
 *   articles/<video_id>.txt      the article text Claude was given, for the checks; deleted when the video is done
 *   images/<video_id>/           the post's pictures, only for Claude to look at; deleted when the video is done
 *   done/                        finished and rejected files, kept for reference
 *
 * The folder is gitignored, so nothing in it reaches the public repository.
 */
export interface QueueJob {
  video_id: string;
  post_url: string;
  post_title: string;
  source_name: string;
  /** Upper bound on total narration words, from MAX_VIDEO_SECONDS. */
  max_words: number;
  /** Problems with the previous storyboard, for Claude to fix on the next run. */
  feedback?: string;
  queued_at: string;
  /** Failed `storyboard:check` runs since the last pass; at CHECKS_PER_DAY Claude gives up for the day. */
  check_failures?: number;
  /** Days on which Claude gave up; at MAX_FAILED_RUNS the job is abandoned and its video fails. */
  failed_runs?: number;
}

export const CHECKS_PER_DAY = 3;
export const MAX_FAILED_RUNS = 3;

/** Ids name files, so they must not be able to point outside the queue folder. */
export function assertVideoId(id: string): void {
  if (!/^[A-Za-z0-9._-]+$/.test(id) || id.includes("..")) throw new Error(`Invalid video_id: ${JSON.stringify(id)}`);
}

export class StoryboardQueue {
  readonly queueDir: string;
  readonly storyboardDir: string;
  readonly doneDir: string;

  constructor(readonly root: string) {
    this.queueDir = path.join(root, "queue");
    this.storyboardDir = path.join(root, "storyboards");
    this.doneDir = path.join(root, "done");
  }

  storyboardPath(id: string): string {
    assertVideoId(id);
    return path.join(this.storyboardDir, `${id}.json`);
  }

  /** True when both the job and its storyboard exist. Never throws, also not for odd ids from the Sheet. */
  isReady(id: string): boolean {
    try {
      return existsSync(this.jobPath(id)) && existsSync(this.storyboardPath(id));
    } catch {
      return false;
    }
  }

  /**
   * Records a failed check. On the CHECKS_PER_DAY-th failure the storyboard is moved aside with
   * the problems as feedback, so Claude needs no delete command; returns true when it gave up.
   */
  async checkFailed(id: string, problems: string[]): Promise<boolean> {
    const job = await this.requireJob(id);
    const failures = (job.check_failures ?? 0) + 1;
    if (failures < CHECKS_PER_DAY) {
      await this.writeJob({ ...job, check_failures: failures });
      return false;
    }
    await this.reject(id, problems.join("\n"), job.max_words);
    await this.writeJob({ ...(await this.requireJob(id)), check_failures: 0, failed_runs: (job.failed_runs ?? 0) + 1 });
    return true;
  }

  async checkPassed(id: string): Promise<void> {
    const job = await this.requireJob(id);
    if (job.check_failures) await this.writeJob({ ...job, check_failures: 0 });
  }

  /** Jobs Claude gave up on MAX_FAILED_RUNS times: the pipeline fails their videos and clears them. */
  async abandoned(): Promise<string[]> {
    return (await this.allJobs()).filter((j) => (j.failed_runs ?? 0) >= MAX_FAILED_RUNS).map((j) => j.video_id);
  }

  /** Adds a job; returns false (and changes nothing) when the job already exists. */
  async enqueue(job: QueueJob): Promise<boolean> {
    assertVideoId(job.video_id);
    await this.ensureDirs();
    try {
      await writeFile(this.jobPath(job.video_id), `${JSON.stringify(job, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw err;
    }
  }

  async job(id: string): Promise<QueueJob | null> {
    const raw = await readIfExists(this.jobPath(id));
    return raw === null ? null : (JSON.parse(raw) as QueueJob);
  }

  async storyboardRaw(id: string): Promise<string | null> {
    return readIfExists(this.storyboardPath(id));
  }

  /** Where the pictures of a post are saved for Claude. */
  imagesDir(id: string): string {
    assertVideoId(id);
    return path.join(this.root, "images", id);
  }

  async saveSource(id: string, text: string): Promise<void> {
    await mkdir(path.dirname(this.sourcePath(id)), { recursive: true });
    await writeFile(this.sourcePath(id), text, "utf8");
  }

  /** The article text the storyboard was written from, or null when it was never saved. */
  async source(id: string): Promise<string | null> {
    return readIfExists(this.sourcePath(id));
  }

  /** Ids of jobs whose storyboard is written but whose video is not finished, oldest first. */
  async ready(): Promise<string[]> {
    return (await this.allJobs())
      .filter((j) => this.isReady(j.video_id))
      .sort((a, b) => a.queued_at.localeCompare(b.queued_at))
      .map((j) => j.video_id);
  }

  /** Ids of jobs that still need a storyboard, oldest first (abandoned jobs excluded). */
  async waiting(): Promise<string[]> {
    await this.ensureDirs();
    const written = new Set((await readdir(this.storyboardDir)).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)));
    return (await this.allJobs())
      .filter((j) => !written.has(j.video_id) && (j.failed_runs ?? 0) < MAX_FAILED_RUNS)
      .sort((a, b) => a.queued_at.localeCompare(b.queued_at))
      .map((j) => j.video_id);
  }

  /** Sends a storyboard back: it moves to done/, and the job gets feedback for the next Claude run. */
  async reject(id: string, feedback: string, maxWords: number): Promise<void> {
    const job = await this.requireJob(id);
    await this.ensureDirs();
    if ((await this.storyboardRaw(id)) !== null) {
      const done = new Set(await readdir(this.doneDir));
      let n = 1;
      while (done.has(`${id}.rejected-${n}.json`)) n++;
      await rename(this.storyboardPath(id), path.join(this.doneDir, `${id}.rejected-${n}.json`));
    }
    await this.writeJob({ ...job, feedback, max_words: maxWords });
  }

  /** Moves the job and its storyboard to done/ once the video is published. */
  async complete(id: string): Promise<void> {
    await this.ensureDirs();
    await moveIfExists(this.jobPath(id), path.join(this.doneDir, `${id}.job.json`));
    await moveIfExists(this.storyboardPath(id), path.join(this.doneDir, `${id}.storyboard.json`));
    await rm(this.sourcePath(id), { force: true });
    await rm(this.imagesDir(id), { recursive: true, force: true });
  }

  private async allJobs(): Promise<QueueJob[]> {
    await this.ensureDirs();
    const jobs: QueueJob[] = [];
    for (const file of await readdir(this.queueDir)) {
      if (!file.endsWith(".json")) continue;
      const j = await this.job(file.slice(0, -5)).catch(() => null);
      if (j) jobs.push(j);
    }
    return jobs;
  }

  private async requireJob(id: string): Promise<QueueJob> {
    const job = await this.job(id);
    if (!job) throw new Error(`No queue job for ${id}`);
    return job;
  }

  private async writeJob(job: QueueJob): Promise<void> {
    await writeFile(this.jobPath(job.video_id), `${JSON.stringify(job, null, 2)}\n`, "utf8");
  }

  private jobPath(id: string): string {
    assertVideoId(id);
    return path.join(this.queueDir, `${id}.json`);
  }

  private sourcePath(id: string): string {
    assertVideoId(id);
    return path.join(this.root, "articles", `${id}.txt`);
  }

  private async ensureDirs(): Promise<void> {
    await Promise.all([this.queueDir, this.storyboardDir, this.doneDir].map((d) => mkdir(d, { recursive: true })));
  }
}

async function readIfExists(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

async function moveIfExists(from: string, to: string): Promise<void> {
  try {
    await rename(from, to);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
}
