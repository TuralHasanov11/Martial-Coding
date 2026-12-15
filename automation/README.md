# Martial Coding automation

Turns new posts from tech blogs into English, vertical (9:16) YouTube Shorts of at most 3 minutes (the Shorts limit), with:

- 3D motion graphics (animated text, icons, shapes, charts) rendered with Remotion and three.js
- sound design synthesized in code (transitions, accents, ambience with ducking under the voice)
- narration with Kokoro, a free AI voice model that runs on your PC (no account, no paid voice service)
- burned-in subtitles plus an `.srt` file
- YouTube title and description in English, German, Russian, Turkish and Azerbaijani

Twice a day a scheduled task in the Claude desktop app checks the sources in the Sheet's **Resources** tab, asks you in
Telegram which new posts to make, writes storyboards for the approved ones and starts the render, which makes the videos, uploads them to
the app's own **Videos** folder in Google Drive, records them in the Sheet's **Videos** tab and sends a Telegram message
with direct and panel links.

## How it works

```
Claude desktop scheduled task, twice a day (storyboard/scheduled-task.md)
  (it runs only `node task.mjs poll | article <id> | check <id> | render-start`)
  1. poll                    your Telegram answers ──► approved: "awaiting_storyboard"
                                                           + storyboard-queue/queue/<video_id>.json
                                                       skipped: no video
                             Resources tab ──► Seen tab + Videos row "awaiting_approval"
                                               + Telegram message with Approve / Skip
  2. for each queued post:   article ──► Claude writes storyboards/<video_id>.json
                             (English narration + 5-language metadata), check until OK
  3. render-start            starts the render in the background, then the task ends

npm run render (background)
  1. check the storyboard again (invalid or too long ──► back to the queue with feedback, "needs_rewrite")
  2. Kokoro speaks it; Whisper times every word
  3. sound design (DSP) synced to the same scene timing as the visuals
  4. Remotion renders 1080x1920 MP4 + thumbnail
  5. upload to Drive, fill the Videos row, Telegram message
```

- **First scan of a source only marks its posts as seen.** No videos are made for posts that existed before.
  This also applies to any source you add to the Resources tab later.
- **No video without your approval.** With `npm run listen` running, a tap is saved at once (an approved post is
  queued right away): you see a short popup and the buttons change to the answer. Without it, taps are collected at
  the next run. Either way the storyboard and video are made at the next run. An unanswered post is never made; you get one reminder after 2 days. Telegram keeps uncollected taps
  for 24 hours, so if nothing collected them in time, tap again on the reminder or type `approved` or `skipped` in the
  post's `status` cell in the Videos tab.
  `npm run produce -- <url>` counts as approval.
- If a page redesign makes many posts look new, at most `MAX_NEW_POSTS_PER_SOURCE` (3) are sent for approval and you get a
  Telegram warning; the rest are marked as seen.
- A failed or interrupted render is tried again on every run until the video exists; its storyboard is kept. From the
  third failure on (`MAX_ATTEMPTS`) you get a Telegram alert each time, and the video goes to the back of the line.
- There is no Claude API key and no API bill: Claude's work runs on your Pro plan, two task runs a day.

## The Sheet

| Tab | What it holds | Who edits it |
| --- | --- | --- |
| Resources | One row per source: `enabled`, `name`, `url`, `type` (`auto`, `rss` or `html`), `feed_url`, `link_pattern`, `notes`; the pipeline fills `last_checked_at`, `last_status`, `seeded_at` | You: add, disable or change sources here |
| Seen | Every post URL ever found, so nothing is made twice | Pipeline |
| Videos | One row per video (the approved schema): status, links, 5-language titles and descriptions, timings | Pipeline (you can read and filter it) |

To add a source, add a row in **Resources** with `enabled` = TRUE, a `name` and the `url`. Leave `type` as
`auto`: the pipeline uses the site's RSS feed when it has one, otherwise it reads links from the page. Use
`link_pattern` (a regular expression on the link path, such as `^/resources/[^/]+/[^/]+/?$`) only if the page
or feed has many links that are not posts.

## One-time setup

You need Node.js 22+, and for local runs Python 3.11 and ffmpeg.

```bash
cd automation
npm ci
cp .env.example .env      # Windows: copy .env.example .env
```

### 1. Google (Sheets + Drive)

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project (or use an existing one).
2. Enable the **Google Sheets API** and the **Google Drive API**.
3. Configure the **OAuth consent screen** (External), add yourself as a user, then set the publishing status to
   **In production**. In "Testing" status Google expires the refresh token after 7 days and the pipeline would
   stop. Google will show an "unverified app" warning when you sign in; that is expected for a personal app.
4. Create an **OAuth client ID** of type **Desktop app**. Put its ID and secret in `.env` as
   `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
5. Run `npm run google:auth`, sign in with the Google account that owns the Sheet and the Drive folder, and put
   the printed value in `.env` as `GOOGLE_REFRESH_TOKEN`.
6. Run `npm run init-sheet`. It creates the Seen tab, writes the column headers and fills Resources with the
   four default sources if that tab is empty.
7. Run `npm run init-drive`. It creates a **Videos** folder at the top of your My Drive and prints its link.
   Drag it into the "Martial Coding" folder if you like; the pipeline finds it wherever it is.

The pipeline only asks for the `drive.file` scope: it can see the folders and files it created, nothing else in
your Drive. Google blocks sign-in to unverified personal apps that ask for full Drive access, so a Videos folder
you make by hand would not work. See `docs/adr/0013-drive-file-scope-and-app-owned-folders.md`.

### 2. Claude (scheduled task)

No API key. Create the two daily tasks in the Claude desktop app by following
[`storyboard/scheduled-task.md`](storyboard/scheduled-task.md). The writing rules Claude follows are in
[`storyboard/INSTRUCTIONS.md`](storyboard/INSTRUCTIONS.md); after changing the storyboard schema in code, run
`npm run storyboard:schema` (a test fails until you do).

### 3. Voice

```bash
npm run voice:setup
```

This creates a Python virtual environment in `automation/.venv`, installs the voice packages into it and downloads
the Kokoro and Whisper models (about 800 MB) to `automation/voice/models`. Nothing goes into your global Python.
Renders then work offline from these files. During setup, Hugging Face may print a warning about
"unauthenticated requests" while Whisper downloads; it is harmless and no account is needed.

Pick a voice with `KOKORO_VOICE` in `.env`. Kokoro has built-in voices only; it cannot clone yours. The old samples
in `docs/my-voices/` are no longer used, but must still never be committed: the repository is public.

### 4. Telegram

1. Message [@BotFather](https://t.me/BotFather), send `/newbot`, and copy the token into `TELEGRAM_BOT_TOKEN`.
2. Send any message to your new bot, then open
   `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser and copy `message.chat.id` into
   `TELEGRAM_CHAT_ID`.
3. Optional, for instant answers: keep `npm run listen` running. To start it when you log on to Windows, run this
   once in PowerShell from the `automation` folder:

   ```powershell
   $action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c npm run listen >> logs\listen.log 2>&1" -WorkingDirectory (Get-Location)
   Register-ScheduledTask -TaskName "Martial Coding Telegram listener" -Action $action -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME) -Settings (New-ScheduledTaskSettingsSet -ExecutionTimeLimit 0 -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1))
   ```

   The listener only saves answers and queues approved posts, so it is safe to have it running while the scheduled task runs `poll`.

### 5. Check it locally

```bash
npm run preview 5           # silent 5-second sample render to out/video.mp4 (no API calls)
npm run poll                # first run: marks all current posts as seen, makes no videos
npm run produce -- https://www.anthropic.com/claude-haiku-5-5   # queues it; renders after the next Claude run
```

## Running it

The Claude desktop scheduled task is the only scheduler (see step 2 and ADR-0014). It runs twice a day while the
PC is awake and the Claude app is open; a missed run gets one catch-up when the app is open again. The render
log is `automation/logs/render-YYYY-MM-DD.log`. On a desktop with a GPU, set `RENDER_GL=angle` in `.env`.

The two options below were built earlier and are kept, inactive, for possible later use.

### Option A: GitHub Actions (not in use, kept for later)

> Not active. The workflow file is kept at `automation/scheduler/video-pipeline.yml`. To use it, move it to
> `.github/workflows/` on the default branch (`main`). The rest of this section describes it as it would run.

Runs on GitHub's servers, so it works while your PC is off. Actions minutes are free for public repositories.

Add these in **GitHub → repository → Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Value |
| --- | --- |
| `GOOGLE_CLIENT_ID` | from step 1 |
| `GOOGLE_CLIENT_SECRET` | from step 1 |
| `GOOGLE_REFRESH_TOKEN` | from step 1 |
| `TELEGRAM_BOT_TOKEN` | from step 4 |
| `TELEGRAM_CHAT_ID` | from step 4 |

What the workflow does:

- **Every hour (minute 7, UTC):** a small job scans the sources. Only if a video is waiting does a second job
  install the voice and render stack and produce it (up to `MAX_VIDEOS_PER_RUN` per run, 5-hour limit).
- **Manual run:** Actions tab → *Video pipeline* → *Run workflow*. Optionally paste a post URL to make a video for
  it right away.
- **Weekly keepalive:** GitHub switches off scheduled workflows in public repositories after 60 days without
  activity. A weekly job re-enables the workflow. If GitHub ever switches it off anyway, re-enable it in the
  Actions tab.

Rendering runs on CPU on GitHub's runners, so a video takes longer there than on a PC with a GPU.
The models are cached between runs.

**Public logs:** anyone can read the logs of a public repository. GitHub hides the secrets above, and the code
never prints tokens or private Drive links. Don't add `echo` steps that print environment values.

### Option B: Windows Task Scheduler (not in use, kept for later)

Runs on your PC every hour, also when you are signed out, but only while the PC is on. Uses `automation\.env`.

From PowerShell opened with **Run as administrator**, in the repository folder:

```powershell
powershell -ExecutionPolicy Bypass -File .\automation\scheduler\register-task.ps1
# wake the PC from sleep for each run:
powershell -ExecutionPolicy Bypass -File .\automation\scheduler\register-task.ps1 -WakeToRun
# remove it:
powershell -ExecutionPolicy Bypass -File .\automation\scheduler\register-task.ps1 -Unregister
```

Logs go to `automation\logs\pipeline-YYYY-MM-DD.log`. On a desktop with a GPU, set `RENDER_GL=angle` in `.env`.

Never run two schedulers at the same time against the same Sheet.

## Commands

| Command | What it does |
| --- | --- |
| `npm run run` | Poll, then render the videos whose storyboards are ready (manual use) |
| `npm run poll` | Scan sources and queue new posts for the Claude task |
| `npm run listen` | Stay running and save Telegram Approve / Skip taps the moment they come in |
| `npm run article -- <video_id>` | Print a queued post's article text (used by the Claude task) |
| `npm run storyboard:check -- <video_id>` | Check a storyboard file; prints `OK` or the problems |
| `npm run storyboard:schema` | Regenerate `storyboard/storyboard.schema.json` from the code |
| `npm run render` | Render waiting videos (one render at a time) |
| `npm run render:start` | Start `render` in the background and return (used by the Claude task) |
| `npm run pending` | Print how many videos are ready to render |
| `npm run produce -- <post-url or video_id>` | Queue one post; renders it now if its storyboard exists |
| `npm run init-sheet` | Create tabs and headers, fill default sources |
| `npm run init-drive` | Create (or find) the app's Videos folder in Drive |
| `npm run preview [seconds]` | Silent sample render, no API calls |
| `npm run studio` | Open Remotion Studio with the sample storyboard |
| `npm run google:auth` | Get the Google refresh token |
| `npm run voice:setup` | Create `automation/.venv`, install the voice packages into it and download the models |
| `npm test` / `npm run test:py` / `npm run typecheck` | Tests and type check |

## Settings

All settings are environment variables; see `.env.example` for the full list with defaults. The most useful:

| Variable | Default | Meaning |
| --- | --- | --- |
| `MAX_VIDEO_SECONDS` | 180 | Length limit for the whole video (30 to 180). 180 s is the YouTube Shorts maximum; scripts are told to use only the time the topic needs. The script is rewritten shorter if the narration runs long, and a video over the limit is never uploaded |
| `MAX_VIDEOS_PER_RUN` | 3 | Videos rendered per run (the Claude task also writes at most 3 storyboards per run) |
| `MAX_NEW_POSTS_PER_SOURCE` | 3 | Flood guard per source per run |
| `KOKORO_VOICE` | am_michael | Which built-in Kokoro voice speaks, e.g. `af_heart`, `bf_emma`, `bm_george` |
| `TTS_SPEED` | 1 | Speaking speed, 0.5 to 2 |
| `DRIVE_SHARE_PUBLIC_LINK` | true | Give each video "anyone with the link can view" so the links work from anywhere |

## Video craft rules (enforced in code)

- **Items appear when they are named.** Every list item carries a `cue` (words from the narration); `remotion/timing.ts` plans the reveal at that word, and the sound effects use the same plan. A cue that is not found falls back to an even stagger, so it never costs a repair call.
- **Something changes at least every 4.5 s.** Hook, stat and quote scenes get `callouts`; any remaining long stretch gets a "beat" (spotlight on the next item, or a pulse of the main visual).
- **Code and screens come from the post.** `code` scenes hold the post's own lines, compared with the article by `storyboard:check`. `screen` and `diagram` scenes redraw its screenshots and diagrams from a fixed set of parts; the blog's image files are only looked at by the Claude task and never shown (ADR-0018). Names on a redrawn screen that the post's text does not contain are listed in the Telegram message: compare those with the post before publishing.
- **Every video ends on the subscribe scene.** `SubscribeScene` (3.6 s, the last second still) redraws the logo and banner from `docs/` in the brand colours, whatever the video's accent. It is added by the renderer, not the storyboard. `thumbnail.jpg` is a separate image (`TopicCard`: topic, icon, takeaway, call to action).
- **Text always fits.** `remotion/fit.ts` shrinks text to fit and never goes under a readable minimum; the storyboard schema caps word counts and code line length (42 characters).
- **Pronunciation.** `src/tts/lexicon.ts` rewrites terms such as C#, .NET and MCP only in the text the voice reads; subtitles keep the real spelling.
- **Effects stay under the voice.** `src/audio/loudness.ts` measures both stems and turns the effects down until their loudest moment is at least 12 dB below typical speech.
