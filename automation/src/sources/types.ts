export interface DiscoveredPost {
  /** Normalized absolute URL (dedup key). */
  url: string;
  title: string;
  /** ISO timestamp when the source provides one. */
  publishedAt: string | null;
}

export type SourceKind = "rss" | "html";

export interface SourceDefinition {
  name: string;
  url: string;
  type: "auto" | SourceKind;
  feedUrl: string | null;
  linkPattern: RegExp | null;
}

export interface SourceScanResult {
  kind: SourceKind;
  /** The URL that was actually parsed (feed URL for RSS). */
  scannedUrl: string;
  /** Newest first when dates are known, otherwise page order. */
  posts: DiscoveredPost[];
}
