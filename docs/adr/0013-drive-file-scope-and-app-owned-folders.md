---
status: accepted
date: 2026-12-11
---

# Use the `drive.file` scope; the app creates its own Drive folders

## Context

The pipeline first asked for the full `drive` scope so it could upload into a Videos folder Tural had made by
hand. Google classes that scope as restricted: when Tural signed in, the warning page offered only "Back to
safety", with no way to continue. Passing Google's verification for a restricted scope needs a paid security
assessment, which is out of proportion for a personal app.

## Decision

Ask only for `drive.file` (plus `spreadsheets` for the existing Sheet). With `drive.file` the app sees nothing in
Drive except what it created, so it creates its own folders: **Videos** (`npm run init-drive`, or the first
produced video) and **Voice samples** (`npm run voice:upload`). Each carries a private app property
(`martial_role`), and the app finds it by that property wherever Tural moves or renames it. `DRIVE_FOLDER_ID` is
gone; the hand-made Videos folder is no longer used.

## Considered options

- **Keep `drive` in Testing mode, with Tural as a test user:** sign-in works, but Google expires the refresh token
  after 7 days, which breaks the hourly job.
- **Google file picker to grant the existing folder:** keeps the hand-made folder, but needs a web page, an API
  key and checks on what a picked folder allows. More work for the same result.

## Consequences

- Sign-in works for an unverified app in production, and the app cannot read anything else in Tural's Drive.
- Copying the Videos folder makes a folder the app cannot see; moving or renaming it is fine.
- If the folder is deleted, the next video creates a new one at the top of My Drive (logged as a warning).
- The retention cleanup ([ADR-0011](0011-drive-retention-after-publish.md)) can only ever touch files the app
  created, which is what it should do anyway.
