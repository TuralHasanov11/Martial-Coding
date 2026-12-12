---
status: proposed
date: 2026-12-11
---

# Delete a video's MP4 from Drive once it has been on YouTube for a while

## Context

Drive is a handoff to YouTube ([ADR-0002](0002-google-drive-for-video-storage.md)). Its free 15 GB, shared with
Gmail and Photos, fills up in about 3 to 4 months at a few Shorts a day. YouTube keeps the published copy.

## Decision (proposed)

A cleanup step in the hourly job permanently deletes `video.mp4` from a video's Drive folder when the Videos row
has a `youtube_url` and was published more than `DRIVE_RETENTION_DAYS` ago (default 7, to confirm). It keeps the
thumbnail, subtitles and storyboard, which are small. It only touches files carrying the pipeline's
`appProperties.video_id`, deletes permanently rather than to the trash (trashed files still use quota), marks
the row `archived`, and never deletes an unpublished video: those get a Telegram reminder instead.

Details and acceptance criteria: PRD section 7.1 (R-41).

## Considered options

- **Delete by age alone:** simpler, but could delete a video that was never posted.
- **Move to another storage (R2) instead of deleting:** keeps an archive, adds an account and secrets for files
  YouTube already holds.

## Consequences

- Drive use stays roughly flat at a few days of videos.
- The original MP4 is gone from Drive; re-downloading needs YouTube Studio or a re-render from the storyboard.
- Depends on `youtube_url` being filled: by hand until [ADR-0012](0012-automate-youtube-upload.md) is built.
