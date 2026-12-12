---
status: proposed
date: 2026-12-11
---

# Upload finished videos to YouTube with the YouTube Data API

## Context

The business goal is a workflow that finds updates, makes videos and posts them to YouTube. Today the last step
is manual. The Videos tab already has a `youtube_url` column, and the retention cleanup
([ADR-0011](0011-drive-retention-after-publish.md)) needs it filled.

## Decision (proposed)

After a video is ready, upload it with the YouTube Data API (resumable upload) using the same OAuth client
([ADR-0009](0009-oauth-refresh-token-not-service-account.md)) with the upload and captions scopes added. Set the
English title and description, add the four other languages as localizations, set tags, upload the thumbnail
and the `.srt` caption track, then write `youtube_url` and status `published`.

## To verify before accepting

- Videos uploaded through API projects that have not passed Google's audit may be locked to private. Check the
  current rule and whether an audit is needed.
- The daily API quota limits uploads per day; compare the current cost per upload with the expected volume.
- Publish publicly at once, privately for Tural's review, or on a schedule (PRD R-43).

## Consequences

- No manual step left between a blog post and a published Short.
- Mistakes reach viewers unless a review step stays in place.
- Needs a new Google sign-in to grant the extra scopes.
