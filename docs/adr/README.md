# Architecture decision records

One file per decision, numbered in order. Each has a `status` in its frontmatter:

- **accepted**: decided and built (or being built)
- **proposed**: suggested, waiting for a decision; the work is pending in the [PRD](../PRD.md)
- **deprecated** / **superseded by ADR-NNNN**: no longer applies

To record a new decision, copy the newest file, increase the number, set `status: proposed`, and change it to
`accepted` once agreed. Write an ADR only for decisions that are hard to reverse, surprising without context,
and the result of a real trade-off.

| ADR | Decision | Status | PRD |
| --- | --- | --- | --- |
| [0001](0001-google-sheet-as-the-database.md) | Google Sheet as the pipeline's database | ✅ accepted | R-01, R-04 |
| [0002](0002-google-drive-for-video-storage.md) | Google Drive for video storage | ✅ accepted | R-38, R-39 |
| [0003](0003-github-actions-as-the-scheduler.md) | GitHub Actions as the scheduler, Task Scheduler as fallback | ⛔ deprecated | R-50 to R-53 |
| [0004](0004-self-hosted-voice-clone.md) | Tural's cloned voice, generated locally with Chatterbox | ⛔ superseded by 0015 | R-20 to R-26 |
| [0005](0005-english-video-five-language-metadata.md) | English video, metadata in five languages | ✅ accepted | R-17 |
| [0006](0006-one-structured-claude-call-per-video.md) | One structured Claude call per video; the rest is code | ⛔ superseded by 0014 | R-11 to R-16 |
| [0007](0007-motion-graphics-rendered-in-code.md) | Motion graphics rendered in code with Remotion | ✅ accepted | R-30 to R-37 |
| [0008](0008-seed-new-sources-and-flood-guard.md) | Seed new sources; flood guard per run | ✅ accepted | R-05, R-06 |
| [0009](0009-oauth-refresh-token-not-service-account.md) | OAuth refresh token, not a service account | ✅ accepted | R-56 |
| [0010](0010-sixty-second-default-length.md) | 60-second default, hard guard at the Shorts limit | ⛔ superseded by 0017 | R-15, R-36 |
| [0011](0011-drive-retention-after-publish.md) | Delete published MP4s from Drive after a retention period | ⏳ proposed | R-41, R-42 |
| [0012](0012-automate-youtube-upload.md) | Upload to YouTube with the Data API | ⏳ proposed | R-40, R-43 |
| [0013](0013-drive-file-scope-and-app-owned-folders.md) | `drive.file` scope; the app creates its own Drive folders | ✅ accepted | R-38, R-56 |
| [0014](0014-storyboards-by-claude-desktop-scheduled-task.md) | A daily Claude desktop scheduled task runs the pipeline and writes storyboards | ✅ accepted | R-11 to R-16, R-51 |
| [0015](0015-kokoro-narration-in-a-project-venv.md) | Narration with Kokoro, in a project virtual environment | ✅ accepted | R-20 to R-24 |
| [0016](0016-approve-articles-in-telegram.md) | Articles are approved in Telegram before they are queued | ✅ accepted | R-19 |
| [0017](0017-length-up-to-the-shorts-limit.md) | Videos may use the full Shorts limit | ✅ accepted | R-15, R-36 |
| [0018](0018-redraw-product-screens.md) | Product screens are redrawn in code, never copied from the post | ✅ accepted | R-63 |
