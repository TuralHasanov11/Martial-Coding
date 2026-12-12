# Article approval before queueing

**Why:** every new post from a listed source became a video, including off-topic ones. Tural wants to decide per article.

**Goal:** a new post waits for a yes in Telegram; only approved posts reach the storyboard queue.
**Not a goal:** reviewing finished videos before publishing (PRD R-43), or judging relevance automatically.

## Approaches

1. **Telegram buttons, collected by the next run (chosen):** one tap from the phone, nothing extra running. Answers take effect at the next run, so a second daily run (18:00) keeps videos same-day.
2. Approve only in the Sheet: durable, but awkward on a phone. Kept as a fallback.
3. An always-running listener: reacts at once, but must stay alive on the PC, and storyboards are still only written in scheduled runs.

## Behavior

- `poll` first collects button taps, then queues approved posts, then scans sources, then asks about new posts.
- New posts get a Videos row with status `awaiting_approval` and no queue job. One message per post: source, title, link, Approve and Skip buttons.
- `approved` becomes a queue job and `awaiting_storyboard`. `skipped` is final. Both can also be typed in the Sheet's `status` cell.
- No answer means no video. One reminder after 2 days. A question that could not be sent is retried on the next run.
- Telegram keeps taps for 24 hours; they are confirmed to Telegram only after the Sheet is updated. The reminder covers lost ones.
- Only taps from the configured chat count. The last tap wins.
- A Telegram failure is logged and never stops the source scan.
- `produce <url|id>` counts as approval. Posts already queued are untouched. The limit of 3 new posts per source per run stays.
