import type { ResourceRow } from "../google/sheet-schema";
import { fetchText } from "../util/http";
import { looksLikeFeed, parseFeed } from "./feed";
import { discoverFeedUrls, extractPostLinks } from "./html";
import type { DiscoveredPost, SourceDefinition, SourceScanResult } from "./types";

/** Builds a validated source from a Resources row; throws a readable error for Tural to see in last_status. */
export function sourceFromRow(row: ResourceRow): SourceDefinition {
  const url = row.url.trim();
  if (!/^https?:\/\//i.test(url)) throw new Error(`url must start with http(s):// (got "${url}")`);
  const rawType = row.type.trim().toLowerCase() || "auto";
  if (!["auto", "rss", "html"].includes(rawType)) throw new Error(`type must be auto, rss or html (got "${row.type}")`);
  let linkPattern: RegExp | null = null;
  if (row.link_pattern.trim()) {
    try {
      linkPattern = new RegExp(row.link_pattern.trim(), "i");
    } catch (e) {
      throw new Error(`link_pattern is not a valid regex: ${(e as Error).message}`);
    }
  }
  return {
    name: row.name.trim() || new URL(url).hostname,
    url,
    type: rawType as SourceDefinition["type"],
    feedUrl: row.feed_url.trim() || null,
    linkPattern,
  };
}

/** Feed posts whose link path matches link_pattern; some feeds mix in release notes and other non-posts. */
function feedPosts(xml: string, baseUrl: string, linkPattern: RegExp | null): DiscoveredPost[] {
  const posts = parseFeed(xml, baseUrl);
  return linkPattern ? posts.filter((p) => linkPattern.test(new URL(p.url).pathname)) : posts;
}

/** Strategy selection: explicit feed > feed URL itself > advertised feed > HTML link extraction. */
export async function scanSource(source: SourceDefinition, userAgent: string): Promise<SourceScanResult> {
  const http = { userAgent };

  if (source.type === "rss" || source.feedUrl) {
    const feedUrl = source.feedUrl ?? source.url;
    const res = await fetchText(feedUrl, http);
    if (!looksLikeFeed(res.contentType, res.body)) {
      throw new Error(`${feedUrl} did not return an RSS/Atom feed`);
    }
    return { kind: "rss", scannedUrl: feedUrl, posts: feedPosts(res.body, res.url, source.linkPattern) };
  }

  const page = await fetchText(source.url, http);
  if (looksLikeFeed(page.contentType, page.body)) {
    return { kind: "rss", scannedUrl: source.url, posts: feedPosts(page.body, page.url, source.linkPattern) };
  }

  if (source.type === "auto") {
    for (const feedUrl of discoverFeedUrls(page.body, page.url)) {
      try {
        const res = await fetchText(feedUrl, http);
        if (!looksLikeFeed(res.contentType, res.body)) continue;
        const posts = feedPosts(res.body, res.url, source.linkPattern);
        if (posts.length > 0) return { kind: "rss", scannedUrl: feedUrl, posts };
      } catch {
        // Fall through to the next advertised feed, then to HTML extraction.
      }
    }
  }

  return { kind: "html", scannedUrl: page.url, posts: extractPostLinks(page.body, page.url, source.linkPattern) };
}
