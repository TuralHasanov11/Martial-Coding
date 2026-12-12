---
status: accepted
date: 2026-12-12
---

# Articles are approved in Telegram before they are queued

## Context

Every new post from a listed source became a video, also off-topic ones. Tural wants to decide per article. Nothing
runs between the scheduled runs ([ADR-0014](0014-storyboards-by-claude-desktop-scheduled-task.md)), so nothing can
react to an answer at once.

## Decision

`poll` gives a new post the status `awaiting_approval` and sends a Telegram message with Approve and Skip buttons.
The next `poll` reads the taps, stores them in the Sheet and only then queues the approved posts. A second daily run
at 18:00 turns posts approved during the day into videos the same evening.

## Considered options

- **Approval only in the Sheet:** durable, but awkward on a phone. It still works as a fallback (`approved` or
  `skipped` in the `status` cell).
- **An always-running Telegram listener:** answers at once, but must stay alive on the PC, and storyboards are only
  written in scheduled runs anyway.

## Consequences

- A video needs at least two runs: one to ask and one to make it.
- A tap shows no confirmation until the next run replaces the buttons.
- Telegram keeps taps for 24 hours. Taps lost while the PC was off are covered by one reminder after 2 days.
- Only one program may read the bot's updates. Another one using the same bot token would take the taps.
