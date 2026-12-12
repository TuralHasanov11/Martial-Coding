---
status: accepted
date: 2026-12-10
---

# First scan of a source only marks its posts as seen; flood guard per run

## Context

Without a rule, adding a source would queue its whole back catalogue, and a site redesign that changes its
URLs would make every post look new.

## Decision

The first scan of a source (including any added later) marks all its current posts as seen and makes no
videos (`seeded_at`, `seeded` in the Sheet). After that, at most `MAX_NEW_POSTS_PER_SOURCE` (3) new posts per
source per run are queued; the rest are marked as seen and Tural gets a Telegram warning.

## Consequences

- Only news from after a source was added becomes a video. To make a video of an older post, run
  `npm run produce -- <url>` or the workflow's manual run.
- A real burst of more than three posts in an hour loses the extras unless produced by hand.
