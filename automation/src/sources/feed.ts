import { XMLParser } from "fast-xml-parser";
import type { DiscoveredPost } from "./types";
import { normalizeUrl } from "./url";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  // Feeds can be large; entities in titles (&amp; etc.) must still decode.
  processEntities: true,
  htmlEntities: true,
  isArray: (name) => ["item", "entry", "link", "category"].includes(name),
});

export function looksLikeFeed(contentType: string, body: string): boolean {
  if (/(rss|atom)\+xml|application\/xml|text\/xml/i.test(contentType)) return true;
  const head = body.slice(0, 500).trimStart();
  return /^<\?xml[\s\S]*?<(rss|feed|rdf:RDF)\b/i.test(head) || /^<(rss|feed)\b/i.test(head);
}

/** Parses RSS 2.0, RSS 1.0 (RDF) and Atom into posts, newest first. */
export function parseFeed(xml: string, baseUrl: string): DiscoveredPost[] {
  const doc = parser.parse(xml) as Record<string, any>;
  const items: any[] =
    doc.rss?.channel?.item ?? doc["rdf:RDF"]?.item ?? doc.feed?.entry ?? [];

  const posts: DiscoveredPost[] = [];
  for (const item of items) {
    const link = pickLink(item);
    const url = link ? normalizeUrl(link, baseUrl) : null;
    if (!url) continue;
    posts.push({
      url,
      title: text(item.title).trim() || url,
      publishedAt: toIso(text(item.pubDate) || text(item.published) || text(item.updated) || text(item["dc:date"])),
    });
  }
  return sortNewestFirst(dedupe(posts));
}

function pickLink(item: any): string | null {
  const links: any[] = item.link ?? [];
  for (const l of links) {
    if (typeof l === "string" && l.trim()) return l.trim();
    if (l && typeof l === "object") {
      // Atom: prefer rel="alternate" (or no rel) with an href.
      const rel = l["@_rel"];
      if (l["@_href"] && (!rel || rel === "alternate")) return String(l["@_href"]);
      if (l["#text"]) return String(l["#text"]);
    }
  }
  const guid = item.guid;
  const guidText = text(guid);
  const permalink = typeof guid === "object" ? guid?.["@_isPermaLink"] !== "false" : true;
  if (guidText && permalink && /^https?:\/\//.test(guidText)) return guidText;
  return null;
}

function text(v: unknown): string {
  if (v === undefined || v === null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === "object") return text((v as Record<string, unknown>)["#text"]);
  return "";
}

function toIso(value: string): string | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

export function dedupe(posts: DiscoveredPost[]): DiscoveredPost[] {
  const seen = new Set<string>();
  return posts.filter((p) => (seen.has(p.url) ? false : (seen.add(p.url), true)));
}

/** Stable sort: dated posts newest first; undated keep their original order after dated ones. */
export function sortNewestFirst(posts: DiscoveredPost[]): DiscoveredPost[] {
  return posts
    .map((p, i) => ({ p, i }))
    .sort((a, b) => {
      const ta = a.p.publishedAt ? Date.parse(a.p.publishedAt) : null;
      const tb = b.p.publishedAt ? Date.parse(b.p.publishedAt) : null;
      if (ta !== null && tb !== null && ta !== tb) return tb - ta;
      if (ta !== null && tb === null) return -1;
      if (ta === null && tb !== null) return 1;
      return a.i - b.i;
    })
    .map(({ p }) => p);
}
