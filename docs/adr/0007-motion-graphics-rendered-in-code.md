---
status: accepted
date: 2026-12-10
---

# Motion graphics rendered in code with Remotion, not generated video

## Context

Videos need to look lively (something changes at least every 4.5 s), show exact product names and numbers, and
cost nothing per render.

## Decision

Videos are React compositions rendered with Remotion and three.js: typed scene kinds (hook, stat, bullets,
steps, comparison, code, quote, outro and so on), timed to the narration's word timings. Sound effects are
synthesized in code from the same timing plan.

## Considered options

- **AI video generation (text-to-video):** costly per clip, cannot reliably render exact text and numbers, and
  results vary between runs.
- **Stock footage:** licensing, and it rarely matches a specific release.

## Consequences

- Text is always correct and fits; the same input renders the same video.
- The visual style is limited to what the scene components can draw; new looks need code.
- Remotion is free for individuals and companies of up to three people. Re-check the licence if the business
  grows past that.
