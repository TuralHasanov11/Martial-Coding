/**
 * The "database schema" of the Martial Coding Google Sheet.
 *
 * Every tab is described once here and everything else (header setup, row
 * reads, row writes) is derived from it. Rows are read by header NAME, not by
 * position, so Tural can reorder columns or add his own columns in the Sheet
 * without breaking the bot.
 */

export const TABS = {
  resources: "Resources",
  seen: "Seen",
  videos: "Videos",
} as const;

export const RESOURCE_COLUMNS = [
  "enabled", // TRUE/FALSE. Empty counts as TRUE so a new row with just name+url works.
  "name", // Display name, e.g. ".NET Blog"
  "url", // Listing page or feed URL
  "type", // auto | rss | html  (empty = auto)
  "feed_url", // Optional explicit RSS/Atom URL (auto-discovered when empty)
  "link_pattern", // Optional regex for html and rss sources, matched against the link path
  "notes", // Free text for Tural
  "last_checked_at", // Filled by the bot
  "last_status", // Filled by the bot: ok / error message
  "seeded_at", // Filled by the bot when existing posts were marked as seen
] as const;

export const SEEN_COLUMNS = [
  "post_url", // Normalized article URL (dedup key)
  "source_name",
  "post_title",
  "first_seen_at",
  "seeded", // TRUE when marked seen during a source's first run (no video made)
  "video_id", // Set when a video job was created for this post
] as const;

export const VIDEO_COLUMNS = [
  "video_id",
  "status",
  "source_name",
  "source_url",
  "post_url",
  "post_title",
  "post_published_at",
  "title_en",
  "title_de",
  "title_ru",
  "title_tr",
  "title_az",
  "description_en",
  "description_de",
  "description_ru",
  "description_tr",
  "description_az",
  "tags",
  "duration_sec",
  "resolution",
  "fps",
  "voice_id",
  "tts_model",
  "llm_model",
  "drive_folder_url",
  "video_view_url",
  "video_download_url",
  "subtitles_url",
  "thumbnail_url",
  "file_size_mb",
  "render_seconds",
  "attempts",
  "error",
  "youtube_url",
  "detected_at",
  "created_at",
  "updated_at",
  "pipeline_version",
  "approval_asked_at", // When Telegram asked whether to make this video
  "approval_reminded_at",
] as const;

export type ResourceColumn = (typeof RESOURCE_COLUMNS)[number];
export type SeenColumn = (typeof SEEN_COLUMNS)[number];
export type VideoColumn = (typeof VIDEO_COLUMNS)[number];

export type ResourceRow = Record<ResourceColumn, string>;
export type SeenRow = Record<SeenColumn, string>;
export type VideoRow = Record<VideoColumn, string>;

/** awaiting_approval: asked in Telegram; approved: queued by the next poll; skipped: no video; awaiting_storyboard: waiting for the daily Claude task; needs_rewrite: sent back with feedback. */
export const VIDEO_STATUS = ["awaiting_approval", "approved", "skipped", "awaiting_storyboard", "needs_rewrite", "rendering", "ready", "failed"] as const;
export type VideoStatus = (typeof VIDEO_STATUS)[number];

export const PIPELINE_VERSION = "2.0.0";

/** Languages of the per-video YouTube title and description (the video itself is English). */
export const METADATA_LANGUAGES = ["en", "de", "ru", "tr", "az"] as const;
export type MetadataLanguage = (typeof METADATA_LANGUAGES)[number];

/** Default sources from Tural's brief, written to the Resources tab on `init-sheet` when it is empty. */
export const DEFAULT_RESOURCES: Array<Partial<ResourceRow>> = [
  {
    enabled: "TRUE",
    name: "Claude Resources",
    url: "https://claude.com/resources",
    type: "html",
    link_pattern: "^/resources/[^/]+/[^/]+/?$",
    notes: "No RSS feed; article links are read from the page",
  },
  {
    enabled: "TRUE",
    name: ".NET Blog",
    url: "https://devblogs.microsoft.com/dotnet/",
    type: "rss",
    feed_url: "https://devblogs.microsoft.com/dotnet/feed/",
  },
  {
    enabled: "TRUE",
    name: "VS Code Blog",
    url: "https://code.visualstudio.com/blogs",
    type: "rss",
    feed_url: "https://code.visualstudio.com/feed.xml",
    link_pattern: "^/blogs/",
    notes: "The feed also lists release notes; link_pattern keeps only blog posts",
  },
  {
    enabled: "TRUE",
    name: "Visual Studio Blog",
    url: "https://devblogs.microsoft.com/visualstudio/",
    type: "rss",
    feed_url: "https://devblogs.microsoft.com/visualstudio/feed/",
  },
];

/** Converts a 0-based column index to A1 letters (0 -> A, 26 -> AA). */
export function columnLetter(index: number): string {
  if (!Number.isInteger(index) || index < 0) throw new RangeError(`Invalid column index ${index}`);
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** Sheets cells hold TRUE/FALSE, "yes", "1", checkboxes... Empty means `fallback`. */
export function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const v = value.trim().toLowerCase();
  if (v === "") return fallback;
  return ["true", "yes", "y", "1", "on", "x", "✓", "evet"].includes(v);
}
