---
status: superseded by ADR-0017
date: 2026-12-10
---

> **Superseded 2026-12-14** by [ADR-0017](0017-length-up-to-the-shorts-limit.md): the default is now the Shorts limit.
> The hard guard still holds.

# Videos default to 60 seconds, with a hard guard at the Shorts limit

## Context

YouTube treats vertical videos up to 3 minutes as Shorts. Tight news Shorts keep viewers better than long
ones, and a video over the limit would be published as a long-form video.

## Decision

`MAX_VIDEO_SECONDS` defaults to 60 and can be raised up to 180. The narration word budget is derived from it
(about 2.5 words per second). If the spoken narration still runs long, the script is rewritten shorter once.
The final timeline is checked against the limit, and a video over it is never uploaded.

## Consequences

- Dense topics get cut to essentials; raise the limit for them.
- The guard fails the job rather than publish a non-Short.
