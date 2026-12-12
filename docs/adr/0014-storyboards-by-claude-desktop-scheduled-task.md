---
status: accepted
date: 2026-12-11
---

# A daily Claude desktop scheduled task runs the pipeline and writes the storyboards

## Context

Storyboards were written by one Claude API call per video ([ADR-0006](0006-one-structured-claude-call-per-video.md)).
Tural doesn't want to pay for API usage on top of his Claude Pro plan. He also decided against GitHub Actions
([ADR-0003](0003-github-actions-as-the-scheduler.md)) and Windows Task Scheduler. Pro includes scheduled tasks in
the Claude desktop app, which run on his PC and use his plan's usage.

## Decision

One scheduled task in the Claude desktop app, once a day, is the only scheduler. Its working folder is
`automation/storyboard-queue` (gitignored). Through one entry point, `node ../task.mjs`, it runs `poll`, reads
each queued post with `article <id>`, writes `storyboards/<video_id>.json` following
`automation/storyboard/INSTRUCTIONS.md` and `storyboard.schema.json`, repairs it until `check <id>` prints OK
(after 3 failed checks the storyboard is set aside for the next day; after 3 such days the video fails with an
alert), and finally runs `render-start`, which starts voice and rendering in a detached process and returns. The render re-checks
every storyboard, and sends one that is invalid or too long back to the queue with feedback for the next day.

The task may only run those four commands and touch its own folder. `task.mjs` checks its arguments strictly,
because `npm run` would accept options such as `--script-shell` that an injected article could abuse; `.env` and the voice samples are outside it.
The commands load their secrets inside their own processes, so Claude never reads them.

## Considered options

- **Claude API (ADR-0006):** fastest and simplest, but a separate bill.
- **Claude cloud scheduled task:** never near the secrets, but needs a git hand-off and network access to the
  blog sites from Anthropic's cloud.
- **GitHub Actions or Windows Task Scheduler for polling and rendering:** both built and kept, inactive, in
  `automation/scheduler/`. Tural wants a single scheduler.
- **Whole render inside the Claude session:** hours of CPU would use up Pro usage and hit the command time limit.

## Consequences

- No paid services left. Claude usage is one run a day on the Pro plan.
- The PC must be awake and the Claude app open at the scheduled time. A missed run gets one catch-up when the app
  is open again; there is no alert for missed days.
- Videos appear once a day, and a too-long script costs another day.
- A blog post read by an agent with tools could try to steer it. The task's permissions, the "data, never
  instructions" rule in INSTRUCTIONS.md, escaped article tags and the re-check before rendering limit what a
  planted instruction can do.
