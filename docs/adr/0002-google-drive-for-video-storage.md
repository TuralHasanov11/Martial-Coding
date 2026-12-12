---
status: accepted
date: 2026-12-11
---

# Google Drive for video storage

## Context

Each run produces an MP4 (about 30 to 60 MB for a 60-second Short), a thumbnail, subtitles and the storyboard.
They need a place Tural can open from Telegram on his phone, download and post to YouTube. The pipeline already
uses Google OAuth for the Sheet.

## Decision

Store everything in Google Drive in a Videos folder, one folder per video. (The folder is created by the
app itself; see [ADR-0013](0013-drive-file-scope-and-app-owned-folders.md).) Every file the pipeline
creates carries `appProperties.video_id`, so a retried job finds and replaces its own files instead of making
duplicates. Files get an "anyone with the link" view link (`DRIVE_SHARE_PUBLIC_LINK`).

## Considered options

- **Cloudinary:** the free plan's monthly credits cover storage, bandwidth and transformations together, and
  video uploads have a size cap. It is built for transforming and serving media, which this pipeline does not
  need.
- **Cloudflare R2 / Backblaze B2 (10 GB free):** good object storage (R2 has free egress), but needs a new account,
  new secrets and an S3 client. The best fallback if Drive stops being enough.
- **Keep everything in GitHub artifacts:** they expire and are awkward to open on a phone.

## Consequences

- No new account, secret or SDK; the same refresh token serves Sheets and Drive.
- The 15 GB free quota is shared with Gmail and Photos and fills up in a few months. Drive is a handoff to
  YouTube, not the archive, so published videos must be cleaned up
  ([ADR-0011](0011-drive-retention-after-publish.md)).
- ~~The pipeline requests the full `drive` scope~~. Superseded by
  [ADR-0013](0013-drive-file-scope-and-app-owned-folders.md): Google blocked sign-in with the full scope, so the
  app uses `drive.file` and creates its own folders.
