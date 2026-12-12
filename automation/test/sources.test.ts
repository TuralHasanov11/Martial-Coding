import { afterEach, describe, expect, it, vi } from "vitest";
import { parseFeed } from "../src/sources/feed";
import { extractPostLinks } from "../src/sources/html";
import { scanSource } from "../src/sources/scan";
import { normalizeUrl, slugFromUrl, slugify } from "../src/sources/url";

describe("normalizeUrl", () => {
  it("canonicalizes scheme, host, fragment, tracking params, query order and trailing slash", () => {
    expect(normalizeUrl("http://WWW.Example.com/a/b/?utm_source=x&b=2&a=1#top")).toBe("https://example.com/a/b?a=1&b=2");
  });
  it("resolves relative links against a base", () => {
    expect(normalizeUrl("/resources/blog/post-1/", "https://claude.com/resources")).toBe("https://claude.com/resources/blog/post-1");
  });
  it("keeps the root slash and rejects non-http URLs", () => {
    expect(normalizeUrl("https://claude.com/")).toBe("https://claude.com/");
    expect(normalizeUrl("mailto:someone@example.com")).toBeNull();
    expect(normalizeUrl("javascript:void(0)")).toBeNull();
    expect(normalizeUrl("::not a url::")).toBeNull();
  });
});

describe("slugify", () => {
  it("makes ASCII slugs, folding Turkish letters and accents", () => {
    expect(slugify("Çok Güzel Şey: İşte .NET 10!")).toBe("cok-guzel-sey-iste-net-10");
    expect(slugify("Ünïcödé")).toBe("unicode");
  });
  it("respects the max length without a trailing dash and never returns empty", () => {
    expect(slugify("aaaa bbbb", 5)).toBe("aaaa");
    expect(slugify("!!!")).toBe("post");
  });
  it("uses the last path segment of a URL", () => {
    expect(slugFromUrl("https://www.anthropic.com/claude-haiku-5-5")).toBe("claude-haiku-5-5");
  });
});

describe("parseFeed", () => {
  it("reads RSS 2.0 items newest first and normalizes links", () => {
    const xml = `<?xml version="1.0"?><rss version="2.0"><channel>
      <item><title>Old</title><link>https://devblogs.microsoft.com/dotnet/old/?utm_source=rss</link><pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate></item>
      <item><title><![CDATA[New & shiny]]></title><link>https://devblogs.microsoft.com/dotnet/new/</link><pubDate>Tue, 08 Dec 2026 10:00:00 GMT</pubDate></item>
      <item><title>Dup</title><link>https://devblogs.microsoft.com/dotnet/new</link></item>
    </channel></rss>`;
    const posts = parseFeed(xml, "https://devblogs.microsoft.com/dotnet/feed/");
    expect(posts.map((p) => p.url)).toEqual(["https://devblogs.microsoft.com/dotnet/new", "https://devblogs.microsoft.com/dotnet/old"]);
    expect(posts[0]!.title).toBe("New & shiny");
    expect(posts[0]!.publishedAt).toBe("2026-12-08T10:00:00.000Z");
  });
  it("reads Atom entries using the alternate link", () => {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom">
      <entry><title>A</title><link rel="self" href="https://x.dev/api/a"/><link rel="alternate" href="https://x.dev/posts/a"/><updated>2026-12-01T00:00:00Z</updated></entry>
    </feed>`;
    expect(parseFeed(xml, "https://x.dev/feed").map((p) => p.url)).toEqual(["https://x.dev/posts/a"]);
  });
  it("returns nothing for an empty or foreign document", () => {
    expect(parseFeed("<html><body>hi</body></html>", "https://x.dev")).toEqual([]);
  });
});

describe("scanSource", () => {
  afterEach(() => vi.unstubAllGlobals());

  const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
    <entry><title>1.151 (Insiders)</title><link href="https://code.visualstudio.com/updates/v1_151"/><updated>2026-12-15T17:00:00Z</updated></entry>
    <entry><title>Sweeper</title><link href="https://code.visualstudio.com/blogs/2026/12/10/vscode-sweeper"/><updated>2026-12-10T00:00:00Z</updated></entry>
  </feed>`;
  const source = { name: "VS Code Blog", url: "https://code.visualstudio.com/blogs", type: "rss" as const, feedUrl: "https://code.visualstudio.com/feed.xml" };
  const stubFeed = () => vi.stubGlobal("fetch", vi.fn(async () => new Response(atom, { headers: { "content-type": "application/xml" } })));

  it("applies link_pattern to feed posts", async () => {
    stubFeed();
    const scan = await scanSource({ ...source, linkPattern: /^\/blogs\//i }, "test");
    expect(scan.posts.map((p) => p.url)).toEqual(["https://code.visualstudio.com/blogs/2026/12/10/vscode-sweeper"]);
  });
  it("keeps every feed post without a link_pattern", async () => {
    stubFeed();
    expect((await scanSource({ ...source, linkPattern: null }, "test")).posts).toHaveLength(2);
  });
});

describe("extractPostLinks", () => {
  const html = `<html><body>
    <a href="/resources">Resources</a>
    <a href="/resources/blog">Blog</a>
    <a href="/resources/blog/first-post"><img src="x.png"></a>
    <a href="/resources/blog/first-post">First post title</a>
    <a href="/resources/blog/second-post/">Second</a>
    <a href="/pricing">Pricing</a>
    <a href="https://other.com/resources/blog/x">External</a>
    <a href="/resources/blog/file.pdf">PDF</a>
  </body></html>`;

  it("heuristic: keeps posts below the listing path and drops index pages", () => {
    const posts = extractPostLinks(html, "https://claude.com/resources", null);
    expect(posts.map((p) => p.url).sort()).toEqual([
      "https://claude.com/resources/blog/first-post",
      "https://claude.com/resources/blog/second-post",
    ]);
    expect(posts.find((p) => p.url.endsWith("first-post"))!.title).toBe("First post title");
  });

  it("link_pattern: keeps only matching paths", () => {
    const posts = extractPostLinks(html, "https://claude.com/resources", /^\/resources\/[^/]+\/[^/]+\/?$/);
    expect(posts.map((p) => p.url).sort()).toEqual([
      "https://claude.com/resources/blog/first-post",
      "https://claude.com/resources/blog/second-post",
    ]);
  });
});
