---
status: accepted
date: 2026-12-10
---

# Google access through Tural's OAuth refresh token, not a service account

## Context

The pipeline writes to Tural's Sheet and uploads into his Drive without anyone signing in at run time.

## Decision

Use an OAuth client of type "Desktop app" and a long-lived refresh token of Tural's own account, obtained once
with `npm run google:auth` and stored as `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_REFRESH_TOKEN`.
The consent screen is set to "In production", because in "Testing" Google expires refresh tokens after 7 days.

## Considered options

- **Service account:** no browser sign-in, but service accounts have no Drive storage quota of their own, so they
  cannot own uploads in a personal My Drive. Shared drives would fix that but need Google Workspace.

## Consequences

- Files are owned by Tural's account and count against his quota.
- Scopes are `drive.file` and `spreadsheets` ([ADR-0013](0013-drive-file-scope-and-app-owned-folders.md)).
- Sign-in shows an "unverified app" warning, which is expected for a personal app.
- Adding scopes (for example YouTube upload, [ADR-0012](0012-automate-youtube-upload.md)) needs a new sign-in and
  a new refresh token.
- If the token is revoked or the password changes, every run fails until `google:auth` is run again.
