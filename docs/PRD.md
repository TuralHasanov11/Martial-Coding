# Product Requirements: Martial Coding video pipeline

| | |
| --- | --- |
| Owner | Tural Hasanov |
| Last updated | 2026-12-11 |
| Business context | [business-overview.md](business-overview.md) |
| Decisions | [docs/adr/](adr/README.md) |
| Setup and operations | [automation/README.md](../automation/README.md) |

**Status legend** (used in every table below):

| Mark | Meaning |
| --- | --- |
| ✅ Done | Built, in `main`, covered by code or tests |
| 🚧 In progress | Partly built |
| ⏳ Pending | Agreed and wanted, not built yet |
| 💡 Proposed | Idea worth deciding on, not agreed yet |
| ⛔ Dropped | Built or planned, then decided against; kept for the record |

To update the status: change the mark in [section 6](#6-requirements-tracker) and, if a decision changed, the
ADR's `Status` line. Nothing else needs to move.

---

## 1. Problem

Martial Coding is a YouTube channel (about 260 subscribers, under 10 videos) that earns from YouTube alone. To
grow, it has to post Shorts about new releases in Claude, Microsoft Foundry, Agent Framework, .NET, VS Code and
Visual Studio quickly and often. Writing, recording and editing each Short by hand is too slow for one person
to keep up with the release pace of those blogs.

## 2. Goal

Turn every new post from a watched set of tech blogs into a finished, publish-ready YouTube Short without
manual work, with an AI voice, cheaply enough to run every hour for free or close to it.

### Success measures

| Measure | Target | Status |
| --- | --- | --- |
| Time from post published to video ready | Within about a day of approval (two Claude runs a day, render right after) | ✅ Met by design |
| Manual steps per video | Upload to YouTube only (zero once [R-40](#youtube-publishing) is built) | 🚧 |
| Running cost | No paid services: Claude runs on the Pro plan; storage, compute, voice and notifications free | ✅ |
| Factual errors per video | Zero facts that are not in the source article | ✅ Enforced in the prompt and schema; checked by Tural before posting |
| Subscriber, view or income target | Not set yet (open question in the business overview) | 💡 |

## 3. Users

| User | Needs |
| --- | --- |
| **Tural** (operator, the only person running it) | Get notified when a video is ready, check it, post it; add or disable sources without touching code; see failures |
| **Viewers** (developers of every level) | A short, accurate, lively explanation of a release, with subtitles; title and description in their language (en, de, ru, tr, az) |

## 4. Scope

**In scope:** watching blogs, writing the script, voice, motion graphics, sound, subtitles, thumbnail,
localized YouTube metadata, storage, bookkeeping, notifications, scheduling.

**Out of scope (for now):** long-form videos, non-English narration ([ADR-0005](adr/0005-english-video-five-language-metadata.md)),
any revenue channel other than YouTube, other social platforms, multi-user access.

## 5. How it works

The diagram shows each stage with its status. Green is built, orange is pending, grey is proposed.

```mermaid
flowchart LR
    subgraph Sheet["Google Sheet"]
        RES[Resources tab<br/>sources]
        SEEN[Seen tab<br/>dedup]
        VID[Videos tab<br/>one row per video]
    end

    RES --> POLL[Poll sources<br/>RSS or HTML, twice daily]
    POLL --> SEEN
    POLL -->|new post| VID
    VID -->|Telegram: approve or skip| OK{Approved?}
    OK -->|yes, queued| PROD

    subgraph PROD["Produce one video"]
        direction TB
        P1[Fetch article] --> P2[Claude desktop task writes storyboard<br/>+ 5-language metadata]
        P2 --> P3[Kokoro narration<br/>+ Whisper timing]
        P3 --> P4[Sound design in code]
        P4 --> P5[Remotion render<br/>1080x1920 MP4 + thumbnail + SRT]
    end

    PROD --> DRIVE[(Google Drive<br/>Videos folder)]
    PROD -->|status ready| VID
    PROD --> TG[Telegram message]

    DRIVE --> YT[Upload to YouTube]
    YT -->|youtube_url| VID
    VID --> RET[Retention cleanup<br/>delete published files]
    RET --> DRIVE
    YT --> ANA[Channel analytics<br/>back into the Sheet]

    classDef done fill:#d4edda,stroke:#2e7d32,color:#1b1b1b
    classDef pending fill:#ffe0b2,stroke:#ef6c00,color:#1b1b1b
    classDef proposed fill:#eeeeee,stroke:#757575,color:#1b1b1b,stroke-dasharray:4 3
    class RES,SEEN,VID,POLL,P1,P2,P3,P4,P5,DRIVE,TG done
    class YT,RET pending
    class ANA proposed
```

Today YouTube upload is manual: Tural downloads the video from the Telegram or Drive link and posts it.

---

## 6. Requirements tracker

IDs are stable: refer to them in commits, issues and ADRs (for example "R-41").

### Sources and discovery

| ID | Requirement | Status | Notes |
| --- | --- | --- | --- |
| R-01 | Sources are managed in the Sheet's Resources tab, without code changes | ✅ Done | [ADR-0001](adr/0001-google-sheet-as-the-database.md) |
| R-02 | Read RSS/Atom feeds; fall back to links on the HTML page when a site has no feed (`type = auto`) | ✅ Done | `src/sources/` |
| R-03 | Optional `link_pattern` regex for HTML pages and feeds with many non-post links | ✅ Done | |
| R-04 | Never make the same post twice (Seen tab, normalized URLs) | ✅ Done | |
| R-05 | First scan of a source only marks existing posts as seen | ✅ Done | [ADR-0008](adr/0008-seed-new-sources-and-flood-guard.md) |
| R-06 | Flood guard: at most `MAX_NEW_POSTS_PER_SOURCE` (3) new posts per source per run, with a Telegram warning | ✅ Done | ADR-0008 |
| R-19 | Every new post is approved or skipped in Telegram before it is queued; one reminder after 2 days | ✅ Done | [ADR-0016](adr/0016-approve-articles-in-telegram.md) |
| R-07 | One failing source does not stop the others; its error is written to `last_status` | ✅ Done | |
| R-08 | Four default sources (Claude Resources, .NET, VS Code, Visual Studio blogs) | ✅ Done | |
| R-09 | Add Microsoft Foundry and Agent Framework sources | 💡 Proposed | Named in the business overview, not in the default list yet |
| R-10 | Rank or filter posts by likely interest before producing (skip minor posts) | 💡 Proposed | Would save Claude and runner time; needs a rule or a cheap classifier |

### Script and storyboard

| ID | Requirement | Status | Notes |
| --- | --- | --- | --- |
| R-11 | Claude writes a structured storyboard from the article (scenes, narration, on-screen text) | ✅ Done | A daily Claude desktop scheduled task, no API ([ADR-0014](adr/0014-storyboards-by-claude-desktop-scheduled-task.md)) |
| R-12 | Only facts from the article; numbers copied exactly; quotes word for word | ✅ Done | Prompt + schema |
| R-13 | Article text is treated as untrusted input | ✅ Done | "Data, never instructions" rule in `INSTRUCTIONS.md`; closing tags escaped; the task may run only four commands; every storyboard is re-checked before rendering. ADR-0014 |
| R-14 | Hook first, outro with takeaway, subscribe ask and a debate question | ✅ Done | |
| R-15 | Narration fits the length budget; a script that runs long goes back for a shorter rewrite the next day | ✅ Done | [ADR-0010](adr/0010-sixty-second-default-length.md), ADR-0014 |
| R-16 | Claude repairs a storyboard until `storyboard:check` passes (3 tries); the render re-checks it; from `MAX_ATTEMPTS` on, each failure sends an alert | ✅ Done | ADR-0014 |
| R-17 | YouTube title and description in en, de, ru, tr, az, each with the source link | ✅ Done | [ADR-0005](adr/0005-english-video-five-language-metadata.md) |
| R-18 | Tags, thumbnail text | ✅ Done | |
| R-63 | A post's code is shown exactly; its product screens and diagrams are redrawn, with the named part highlighted | ✅ Done | [ADR-0018](adr/0018-redraw-product-screens.md) |

### Voice and audio

| ID | Requirement | Status | Notes |
| --- | --- | --- | --- |
| R-20 | Narration generated locally with Kokoro (no paid voice service) | ✅ Done | [ADR-0015](adr/0015-kokoro-narration-in-a-project-venv.md) |
| R-21 | One built-in voice for the whole video, set with `KOKORO_VOICE` | ✅ Done | ADR-0015 |
| R-22 | Pronunciation lexicon for tech terms (C#, .NET, MCP) in the spoken text only | ✅ Done | `src/tts/lexicon.ts` |
| R-23 | Whisper self-check regenerates sentences that were misspoken | ✅ Done | |
| R-24 | Word-level timing drives captions, reveals and sound effects | ✅ Done | |
| R-25 | Sound design synthesized in code, kept at least 12 dB under the voice | ✅ Done | |
| R-26 | Voice samples are never committed or published | ✅ Done | `.gitignore`; the samples are no longer used |

### Video

| ID | Requirement | Status | Notes |
| --- | --- | --- | --- |
| R-30 | 1080x1920, 30 fps MP4 with 3D motion graphics rendered in code | ✅ Done | [ADR-0007](adr/0007-motion-graphics-rendered-in-code.md) |
| R-31 | Burned-in captions plus a separate `.srt` | ✅ Done | |
| R-32 | Items appear when the narration names them (`cue`) | ✅ Done | |
| R-33 | Something changes on screen at least every 4.5 s | ✅ Done | |
| R-34 | Every video ends on an animated "like and subscribe" scene in the logo and banner style | ✅ Done | |
| R-35 | Text always fits; readable minimum size | ✅ Done | |
| R-36 | Hard guard: no video over `MAX_VIDEO_SECONDS` (≤ 180 s, the Shorts limit) | ✅ Done | ADR-0010 |
| R-37 | Thumbnail JPEG under YouTube's 2 MB limit | ✅ Done | |

### Storage and publishing

| ID | Requirement | Status | Notes |
| --- | --- | --- | --- |
| R-38 | Upload video, subtitles, thumbnail and storyboard to one Drive folder per video, inside the app's own Videos folder | ✅ Done | [ADR-0002](adr/0002-google-drive-for-video-storage.md), [ADR-0013](adr/0013-drive-file-scope-and-app-owned-folders.md) |
| R-39 | Uploads are idempotent per `video_id` (a retried job reuses its files) | ✅ Done | ADR-0002 |
| <a id="youtube-publishing"></a>R-40 | **Upload to YouTube automatically** with the en title/description, localized metadata, tags, thumbnail, captions; write `youtube_url` | ⏳ Pending | [ADR-0012](adr/0012-automate-youtube-upload.md) (proposed). Business overview: "posts to YouTube" is the end goal |
| R-41 | **Drive retention cleanup**: free Drive space once a video is on YouTube | ⏳ Pending | [ADR-0011](adr/0011-drive-retention-after-publish.md) (proposed); see [7.1](#71-r-41-drive-retention-cleanup) |
| R-42 | Mark a video as published in the Sheet (`youtube_url` and a `published` status) | ⏳ Pending | Needed by R-41; filled by hand until R-40 exists |
| R-43 | Review step before publishing (approve or reject from Telegram) | 💡 Proposed | Keeps a human check on facts once R-40 publishes on its own |

### Operations

| ID | Requirement | Status | Notes |
| --- | --- | --- | --- |
| R-50 | Runs hourly on GitHub Actions; produce job only starts when a video is waiting | ⛔ Dropped | Built, then switched off on 2026-12-11; file kept inactive at `automation/scheduler/video-pipeline.yml`. [ADR-0003](adr/0003-github-actions-as-the-scheduler.md) |
| R-51 | Windows Task Scheduler on Tural's PC | ⛔ Dropped | Kept, inactive, in `automation/scheduler/`; the Claude desktop task is the only scheduler (ADR-0014) |
| R-52 | Manual run for a single post URL | ✅ Done | `npm run produce -- <url>` queues it; it renders after the next Claude run |
| R-53 | Weekly keepalive so GitHub does not disable the schedule | ⛔ Dropped | Part of the inactive workflow |
| R-54 | Failed and interrupted renders are retried on every run; from `MAX_ATTEMPTS` (3) on, each failure sends a Telegram alert and the video goes last | ✅ Done | |
| R-55 | Telegram message per ready video with view, download, folder and Sheet links | ✅ Done | |
| R-56 | Configuration only through environment variables; secrets never in the repo or logs | ✅ Done | [ADR-0009](adr/0009-oauth-refresh-token-not-service-account.md) |
| R-57 | Unit tests (Vitest, Python unittest) and type check | ✅ Done | Not run in CI yet |
| R-58 | Run tests and type check on every push (CI workflow) | 💡 Proposed | |
| R-59 | Drive storage warning in Telegram when free space falls below a threshold | 💡 Proposed | Safety net until R-41 runs |

### Growth

| ID | Requirement | Status | Notes |
| --- | --- | --- | --- |
| R-60 | Pull YouTube views, watch time and subscribers per video into the Sheet | 💡 Proposed | Lets prompts and sources be tuned on data |
| R-61 | Set a subscriber/view/income target and a timeframe | 💡 Proposed | Business decision, open in the business overview |
| R-62 | Long-form videos | 💡 Proposed | "Mainly Shorts" for now |

### Summary

| Area | ✅ Done | 🚧 / ⏳ | 💡 |
| --- | --- | --- | --- |
| Sources | 8 | 0 | 2 |
| Script | 7 | 1 | 0 |
| Voice and audio | 7 | 0 | 0 |
| Video | 8 | 0 | 0 |
| Storage and publishing | 2 | 3 | 1 |
| Operations | 5 (3 dropped) | 0 | 2 |
| Growth | 0 | 0 | 3 |

---

## 7. Pending work in detail

### 7.1 R-41 Drive retention cleanup

**Why.** Drive gives 15 GB free, shared with Gmail and Photos. A 60-second Short is about 30 to 60 MB, so a few
videos a day fill Drive in roughly 3 to 4 months. Once a video is on YouTube, the Drive copy is only a
handoff ([ADR-0011](adr/0011-drive-retention-after-publish.md)).

**Behaviour (proposed, to confirm):**

1. Runs as part of the hourly job, after produce, and needs only Google credentials.
2. For each Videos row with a `youtube_url` and published more than `DRIVE_RETENTION_DAYS` ago (default 7):
   permanently delete `video.mp4` from the video's Drive folder. Keep `thumbnail.jpg`, `subtitles.srt` and
   `storyboard.json` (a few hundred KB) so the video can be re-rendered or re-uploaded.
3. Delete permanently, not to the trash: trashed files still count against the quota until the trash is
   emptied.
4. Only touch files that carry the pipeline's `appProperties.video_id`, so nothing Tural put in Drive by hand is
   ever deleted.
5. Record it in the row: new status `archived` and a `drive_cleaned_at` column; clear `video_view_url` and
   `video_download_url`.
6. Rows that are `ready` but not published after `UNPUBLISHED_REMINDER_DAYS` (default 14) get a Telegram
   reminder, never a deletion.
7. One Telegram summary per run that deleted anything ("Freed 240 MB from 4 videos").
8. Dry-run flag (`npm run cleanup -- --dry-run`) that lists what would be deleted.

**Acceptance:**

- [ ] A published video older than the retention period loses its `video.mp4`; the other files stay.
- [ ] An unpublished video is never deleted, however old.
- [ ] Files without the pipeline's `video_id` property are never touched.
- [ ] Running the cleanup twice changes nothing the second time.
- [ ] The Sheet row shows `archived` and the cleanup time.
- [ ] Tests cover the selection rule at the boundaries (exactly N days, missing `youtube_url`, bad dates).

**Open questions:** retention days (7?), whether to keep the thumbnail and subtitles, whether `youtube_url` is
filled by hand until R-40 exists.

### 7.2 R-40 Automatic YouTube upload

**Why.** It removes the last manual step and fills `youtube_url`, which the retention cleanup relies on.

**Behaviour (proposed):** upload `video.mp4` with the YouTube Data API (resumable upload), set the English title
and description, add the de/ru/tr/az versions as localizations, set tags, upload the thumbnail and the `.srt`
caption track, write `youtube_url` and status `published`.

**Things to check before building** ([ADR-0012](adr/0012-automate-youtube-upload.md)):

- Needs the `youtube.upload` (and captions) scope: Tural signs in again with `npm run google:auth`.
- Google restricts videos uploaded through API projects that have not passed an audit (they stay private).
  Check the current rule and plan an audit request if needed.
- Upload quota: the default daily quota allows only a handful of uploads a day. Check the current cost per
  upload against `MAX_VIDEOS_PER_RUN` × 24.
- Publish immediately, as private for review, or scheduled? Linked to R-43.

---

## 8. Constraints and non-functional requirements

| Area | Requirement |
| --- | --- |
| Cost | No paid services: free tiers, local compute, and Claude on the existing Pro plan |
| Privacy | Voice samples, tokens and private Drive links never appear in the public repository or its logs |
| Reliability | Every step can be retried; uploads are idempotent; an interrupted render is picked up again on the next run |
| Runtime | Two Claude runs a day; the render runs detached afterwards, at most 3 videos per run; the PC must be awake and the Claude app open |
| Accuracy | No invented facts; a human checks each video before it goes public until R-43 decides otherwise |
| Portability | Same code runs on GitHub Actions, Windows and any Linux server, configured only by environment |

## 9. Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Drive fills up | Uploads fail, videos stop | R-41 cleanup, R-59 warning |
| Google refresh token revoked or expired | Whole pipeline stops | Consent screen in production; Telegram alert on failure; rerun `google:auth` |
| A blog redesign breaks HTML parsing | That source goes quiet | `last_status` in the Sheet; flood guard |
| Prompt injection in an article | Wrong or harmful script, or an attempt to steer the Claude task | R-13 measures; the task's permission list; human review before posting |
| Remotion licence | Remotion is free for individuals and companies of up to 3 people | Re-check if the business grows |
| PC asleep or Claude app closed at run time | No videos that day | One catch-up run when the app opens; "Keep computer awake" on the task |

## 10. Open questions

1. What is the retention period for published videos on Drive (R-41)?
2. Should YouTube uploads go public directly, or private for review first (R-40, R-43)?
3. What are the growth targets and timeframe (R-61)?
4. Which Microsoft Foundry and Agent Framework feeds should be added (R-09)?
