import { JSDOM } from "jsdom";
import type { DiscoveredPost } from "./types";
import { normalizeUrl, pathDepth } from "./url";

/** Finds RSS/Atom feeds advertised by a page (<link rel="alternate">), skipping comment feeds. */
export function discoverFeedUrls(html: string, pageUrl: string): string[] {
  const doc = new JSDOM(html, { url: pageUrl }).window.document;
  const urls = [...doc.querySelectorAll<HTMLLinkElement>('link[rel~="alternate"]')]
    .filter((l) => /(rss|atom)\+xml/i.test(l.type))
    .map((l) => ({ href: l.href, title: l.title ?? "" }))
    .filter((l) => l.href && !/comment/i.test(l.href + l.title));
  return [...new Set(urls.map((l) => l.href))];
}

/**
 * Extracts article links from a listing page.
 *
 * With a `linkPattern`, a link is kept when its path matches the regex.
 * Without one, the heuristic keeps same-site links that live *below* the
 * listing path (e.g. /resources/articles/foo under /resources) and drops
 * "index" pages, i.e. paths that are a prefix of another found link
 * (/resources/articles is dropped because /resources/articles/foo exists).
 */
export function extractPostLinks(html: string, pageUrl: string, linkPattern: RegExp | null): DiscoveredPost[] {
  const dom = new JSDOM(html, { url: pageUrl });
  const doc = dom.window.document;
  const page = new URL(pageUrl);
  const listingPath = page.pathname.replace(/\/+$/, "");
  const listingDepth = pathDepth(listingPath);
  const pageKey = normalizeUrl(pageUrl);

  const candidates = new Map<string, { title: string; path: string }>();
  for (const a of doc.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    const url = normalizeUrl(a.getAttribute("href") ?? "", pageUrl);
    if (!url || url === pageKey) continue;
    const u = new URL(url);
    if (u.hostname !== page.hostname.toLowerCase().replace(/^www\./, "")) continue;
    if (/\.(png|jpe?g|gif|svg|webp|pdf|zip|css|js|xml|ico)$/i.test(u.pathname)) continue;

    if (linkPattern) {
      if (!linkPattern.test(u.pathname)) continue;
    } else {
      const underListing = listingPath === "" || u.pathname.startsWith(`${listingPath}/`);
      if (!underListing || pathDepth(u.pathname) <= listingDepth) continue;
    }
    const title = cleanTitle(a);
    const prev = candidates.get(url);
    // Several anchors (image + title) often point to the same post: keep the most descriptive text.
    if (!prev || title.length > prev.title.length) candidates.set(url, { title, path: u.pathname });
  }

  const paths = [...candidates.values()].map((c) => c.path);
  const posts: DiscoveredPost[] = [];
  for (const [url, { title, path }] of candidates) {
    if (!linkPattern && paths.some((p) => p !== path && p.startsWith(`${path}/`))) continue;
    posts.push({ url, title: title || path, publishedAt: null });
  }
  return posts;
}

function cleanTitle(a: HTMLAnchorElement): string {
  const heading = a.querySelector("h1,h2,h3,h4,h5,h6");
  const raw = heading?.textContent ?? a.getAttribute("aria-label") ?? a.textContent ?? "";
  return raw.replace(/\s+/g, " ").trim().slice(0, 300);
}
