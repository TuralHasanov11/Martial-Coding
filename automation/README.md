# Martial Coding automation

Turns new posts from tech blogs into English, vertical (9:16) YouTube Shorts of at most 3 minutes (the Shorts limit), with:

- 3D motion graphics (animated text, icons, shapes, charts) rendered with Remotion and three.js
- sound design synthesized in code (transitions, accents, ambience with ducking under the voice)
- narration in Tural's own voice, generated in code with Chatterbox (no paid voice service)
- burned-in subtitles plus an `.srt` file
- YouTube title and description in English, German, Russian, Turkish and Azerbaijani

Every hour it checks the sources in the Sheet's **Resources** tab, makes videos for new posts, uploads them to
Google Drive (`Martial Coding/Videos`), records them in the Sheet's **Videos** tab and sends a Telegram message
with direct and panel links.

## How it works

```
Resources tab ──► poll (RSS / HTML) ──► Seen tab + Videos row "queued"
                                            │
            produce ◄───────────────────────┘
              1. fetch article text
              2. Claude writes the storyboard (English narration + 5-language metadata)
              3. Chatterbox speaks it in Tural's voice; Whisper times every word
              4. sound design (DSP) synced to the same scene timing as the visuals
              5. Remotion renders 1080x1920 MP4 + thumbnail
              6. upload to Drive, fill the Videos row, Telegram message
```

- **First scan of a source only marks its posts as seen.** No videos are made for posts that existed before.
  This also applies to any source you add to the Resources tab later.
- If a page redesign makes many posts look new, at most `MAX_NEW_POSTS_PER_SOURCE` (3) are queued and you get a
  Telegram warning; the rest are marked as seen.
- A failed video is retried on the next runs, up to `MAX_ATTEMPTS` (3). The last failure sends a Telegram alert.

## The Sheet

| Tab | What it holds | Who edits it |
| --- | --- | --- |
| Resources | One row per source: `enabled`, `name`, `url`, `type` (`auto`, `rss` or `html`), `feed_url`, `link_pattern`, `notes`; the pipeline fills `last_checked_at`, `last_status`, `seeded_at` | You: add, disable or change sources here |
| Seen | Every post URL ever found, so nothing is made twice | Pipeline |
| Videos | One row per video (the approved schema): status, links, 5-language titles and descriptions, timings | Pipeline (you can read and filter it) |

To add a source, add a row in **Resources** with `enabled` = TRUE, a `name` and the `url`. Leave `type` as
`auto`: the pipeline uses the site's RSS feed when it has one, otherwise it reads links from the page. Use
`link_pattern` (a regular expression on the link path, such as `^/resources/[^/]+/[^/]+/?$`) only if the page
has many links that are not posts.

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

The full `drive` scope is requested because the pipeline uploads into a folder you created yourself.

### 2. Claude

Create an API key in the [Claude Console](https://console.anthropic.com/) and put it in `.env` as
`ANTHROPIC_API_KEY`.

### 3. Your voice

The samples in `docs/my-voices/` are your voice. They are listed in `.gitignore` and must never be committed,
because the repository is public and anyone could clone your voice from them.

- Local runs read them directly (`VOICE_SAMPLES_DIR=../docs/my-voices`).
- For GitHub Actions, run `npm run voice:upload` once. It copies them to a private "Voice samples" folder in
  your Drive and prints `VOICE_SAMPLES_DRIVE_FOLDER_ID`.

Python voice stack for local runs (CPU; skip the first line if you have an NVIDIA GPU and want CUDA PyTorch):

```bash
pip install torch==2.6.0 torchaudio==2.6.0 --index-url https://download.pytorch.org/whl/cpu
pip install -r voice/requirements.txt
```

The first run downloads the Chatterbox and Whisper models from Hugging Face.

### 4. Telegram

1. Message [@BotFather](https://t.me/BotFather), send `/newbot`, and copy the token into `TELEGRAM_BOT_TOKEN`.
2. Send any message to your new bot, then open
   `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser and copy `message.chat.id` into
   `TELEGRAM_CHAT_ID`.

### 5. Check it locally

```bash
npm run preview 5           # silent 5-second sample render to out/video.mp4 (no API calls)
npm run poll                # first run: marks all current posts as seen, makes no videos
npm run produce -- https://www.anthropic.com/claude-haiku-5-5   # one real video, end to end
```

## Running it every hour

Pick one. Both keep running when your terminal is closed.

### Option A (recommended): GitHub Actions

Runs on GitHub's servers, so it works while your PC is off. Actions minutes are free for public repositories.
The workflow is `.github/workflows/video-pipeline.yml`; it must be on the default branch (`main`) for the
schedule to run.

Add these in **GitHub → repository → Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Value |
| --- | --- |
| `GOOGLE_CLIENT_ID` | from step 1 |
| `GOOGLE_CLIENT_SECRET` | from step 1 |
| `GOOGLE_REFRESH_TOKEN` | from step 1 |
| `ANTHROPIC_API_KEY` | from step 2 |
| `VOICE_SAMPLES_DRIVE_FOLDER_ID` | from `npm run voice:upload` |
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

Speech generation runs on CPU on GitHub's runners, so a video takes much longer there than on a PC with a GPU.
The models are cached between runs.

**Public logs:** anyone can read the logs of a public repository. GitHub hides the secrets above, and the code
never prints tokens or private Drive links. Don't add `echo` steps that print environment values.

### Option B: Windows Task Scheduler (on your PC)

Runs on your PC every hour, also when you are signed out, but only while the PC is on. Uses `automation\.env`
and reads your voice samples from `docs\my-voices` directly.

From PowerShell opened with **Run as administrator**, in the repository folder:

```powershell
powershell -ExecutionPolicy Bypass -File .\automation\scheduler\register-task.ps1
# wake the PC from sleep for each run:
powershell -ExecutionPolicy Bypass -File .\automation\scheduler\register-task.ps1 -WakeToRun
# remove it:
powershell -ExecutionPolicy Bypass -File .\automation\scheduler\register-task.ps1 -Unregister
```

Logs go to `automation\logs\pipeline-YYYY-MM-DD.log`. On a desktop with a GPU, set `RENDER_GL=angle` in `.env`.

Don't run both options at the same time against the same Sheet.

## Commands

| Command | What it does |
| --- | --- |
| `npm run run` | The hourly job: poll, then produce waiting videos |
| `npm run poll` | Only scan sources and queue new posts |
| `npm run pending` | Print how many videos are waiting |
| `npm run produce -- <post-url or video_id>` | Make one video now |
| `npm run init-sheet` | Create tabs and headers, fill default sources |
| `npm run preview [seconds]` | Silent sample render, no API calls |
| `npm run studio` | Open Remotion Studio with the sample storyboard |
| `npm run google:auth` | Get the Google refresh token |
| `npm run voice:upload` | Copy your voice samples to a private Drive folder |
| `npm test` / `npm run test:py` / `npm run typecheck` | Tests and type check |

## Settings

All settings are environment variables; see `.env.example` for the full list with defaults. The most useful:

| Variable | Default | Meaning |
| --- | --- | --- |
| `MAX_VIDEO_SECONDS` | 60 | Length limit for the whole video (30 to 180). Tight Shorts keep viewers, so the default is a minute; 180 s is the YouTube Shorts maximum. The script is rewritten shorter if the narration runs long, and a video over the limit is never uploaded |
| `MAX_VIDEOS_PER_RUN` | 2 | Videos produced per hourly run |
| `MAX_NEW_POSTS_PER_SOURCE` | 3 | Flood guard per source per run |
| `VOICE_STYLE` | auto | Which of your 4 samples to use; `auto` picks per scene type |
| `DRIVE_SHARE_PUBLIC_LINK` | true | Give each video "anyone with the link can view" so the links work from anywhere |
| `CLAUDE_MODEL` | claude-opus-5-5 | Model that writes the storyboard |

## Video craft rules (enforced in code)

- **Items appear when they are named.** Every list item carries a `cue` (words from the narration); `remotion/timing.ts` plans the reveal at that word, and the sound effects use the same plan. A cue that is not found falls back to an even stagger, so it never costs a repair call.
- **Something changes at least every 4.5 s.** Hook, stat and quote scenes get `callouts`; any remaining long stretch gets a "beat" (spotlight on the next item, or a pulse of the main visual).
- **The last 2.2 s are a still.** The video ends on `FinalCard` (topic, icon, takeaway, call to action), the same image as `thumbnail.jpg`. Backgrounds freeze and captions hide.
- **Text always fits.** `remotion/fit.ts` shrinks text to fit and never goes under a readable minimum; the storyboard schema caps word counts and code line length (42 characters).
- **Pronunciation.** `src/tts/lexicon.ts` rewrites terms such as C#, .NET and MCP only in the text the voice reads; subtitles keep the real spelling.
- **Effects stay under the voice.** `src/audio/loudness.ts` measures both stems and turns the effects down until their loudest moment is at least 12 dB below typical speech.
