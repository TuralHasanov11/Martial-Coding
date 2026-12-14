---
status: accepted
date: 2026-12-14
---

# Videos may use the full Shorts limit

## Context

[ADR-0010](0010-sixty-second-default-length.md) kept videos to 60 seconds because tight Shorts hold viewers better.
Tural finds short scripts too vague and wants topics explained clearly, at any length YouTube still treats as a Short.

## Decision

`MAX_VIDEO_SECONDS` defaults to 180, the Shorts limit. The storyboard instructions treat it as a ceiling, not a
target: use the time the topic needs, never pad. The hard guard is unchanged: a longer video is never uploaded.

## Consequences

- Longer videos take proportionally longer to narrate and render.
- If viewers drop off early, lower `MAX_VIDEO_SECONDS`; no code change is needed.
