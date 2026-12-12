---
status: deprecated
date: 2026-12-10
---

> **Deprecated 2026-12-11.** Tural decided not to use GitHub Actions. The workflow file is kept, inactive, at
> `automation/scheduler/video-pipeline.yml` for possible later use. Replaced by
> [ADR-0014](0014-storyboards-by-claude-desktop-scheduled-task.md): a daily Claude desktop scheduled task.

# GitHub Actions as the scheduler, Windows Task Scheduler as the fallback

## Context

The pipeline has to run every hour, also while Tural's PC is off. Rendering needs Node, Python, PyTorch,
ffmpeg and a headless browser, and can take a long time on CPU.

## Decision

The primary runner is a scheduled GitHub Actions workflow (then at `.github/workflows/video-pipeline.yml`) in a public
repository, where Actions minutes are free. It is split into two jobs: a cheap **poll** job every hour, and a
**produce** job that installs the heavy voice and render stack only when a video is waiting. A weekly job
re-enables the workflow so GitHub does not switch it off after 60 days without activity.

Windows Task Scheduler (`automation/scheduler/`) is the supported alternative for running on a PC with a GPU.
Only one of the two may run against the same Sheet.

## Considered options

- **A VPS or cloud function:** costs money and needs looking after; serverless limits are too short for a render.
- **Only the PC:** no videos while it is off.

## Consequences

- Free, and no server to maintain.
- The repository is public, so logs are public: no step may print secrets, tokens or private links.
- Speech runs on CPU on GitHub's runners, so a video takes much longer than on a GPU. `MAX_VIDEOS_PER_RUN` (2)
  and the 300-minute job timeout keep a run bounded.
- The code reads all configuration from the environment, so it can move to another runner without changes.
