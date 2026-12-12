import { Readability } from "@mozilla/readability";
import { JSDOM } from "jsdom";
import { fetchText } from "../util/http";

export interface Article {
  url: string;
  title: string;
  siteName: string | null;
  byline: string | null;
  publishedAt: string | null;
  excerpt: string | null;
  /** Markdown-like text: headings, lists, table rows ("a | b | c") and fenced code are kept. */
  text: string;
}

const MAX_CHARS = 120_000;

/**
 * The article as Claude reads it: metadata and text inside <article> tags. Blog posts are
 * untrusted input, so closing tags inside the text are escaped and cannot end the block early.
 */
export function articleAsText(a: Article): string {
  const safe = (s: string) => s.replace(/<\/(article|content|title|site|published)/gi, "&lt;/$1");
  return [
    `<article url="${a.url}">`,
    `<title>${safe(a.title)}</title>`,
    a.siteName ? `<site>${safe(a.siteName)}</site>` : null,
    a.publishedAt ? `<published>${safe(a.publishedAt)}</published>` : null,
    "<content>",
    safe(a.text),
    "</content>",
    "</article>",
  ]
    .filter((p) => p !== null)
    .join("\n");
}

export async function fetchArticle(url: string, userAgent: string): Promise<Article> {
  const res = await fetchText(url, { userAgent, timeoutMs: 45_000 });
  return extractArticle(res.body, res.url);
}

export function extractArticle(html: string, url: string): Article {
  const dom = new JSDOM(html, { url });
  const doc = dom.window.document;
  const meta = (sel: string) => doc.querySelector<HTMLMetaElement>(sel)?.content?.trim() || null;
  const publishedAt =
    meta('meta[property="article:published_time"]') ??
    doc.querySelector("time[datetime]")?.getAttribute("datetime") ??
    null;

  const parsed = new Readability(doc.cloneNode(true) as Document, { keepClasses: false }).parse();
  if (!parsed?.content) throw new Error(`Could not extract readable content from ${url}`);

  const contentDom = new JSDOM(`<body>${parsed.content}</body>`, { url });
  let text = toMarkdownText(contentDom.window.document.body).replace(/\n{3,}/g, "\n\n").trim();
  if (text.length < 200) throw new Error(`Extracted article text is too short (${text.length} chars) for ${url}`);
  if (text.length > MAX_CHARS) {
    // Opus has a 1M context, but a 3-minute Short never needs more than this; we say so explicitly.
    text = `${text.slice(0, MAX_CHARS)}\n\n[Article truncated at ${MAX_CHARS} characters for length]`;
  }

  return {
    url,
    title: (meta('meta[property="og:title"]') ?? parsed.title ?? doc.title ?? url).trim(),
    siteName: parsed.siteName ?? meta('meta[property="og:site_name"]'),
    byline: parsed.byline ?? null,
    publishedAt: publishedAt && !Number.isNaN(Date.parse(publishedAt)) ? new Date(publishedAt).toISOString() : null,
    excerpt: parsed.excerpt ?? meta('meta[name="description"]'),
    text,
  };
}

const BLOCK = new Set(["P", "DIV", "SECTION", "ARTICLE", "BLOCKQUOTE", "FIGURE", "FIGCAPTION", "HEADER", "FOOTER", "DL", "DT", "DD"]);

/** Text of an element with its text nodes joined by spaces ("Knowledge work" + "GDPval" -> "Knowledge work GDPval"). */
function spacedText(el: Element): string {
  const walker = el.ownerDocument.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */);
  const parts: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) parts.push(n.textContent ?? "");
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function toMarkdownText(node: Node): string {
  if (node.nodeType === 3) return (node.textContent ?? "").replace(/\s+/g, " ");
  if (node.nodeType !== 1) return "";
  const el = node as Element;
  const tag = el.tagName;
  const inner = () => [...el.childNodes].map(toMarkdownText).join("");

  if (/^H[1-6]$/.test(tag)) return `\n\n${"#".repeat(Number(tag[1]))} ${inner().trim()}\n\n`;
  if (tag === "LI") return `\n- ${inner().trim()}`;
  if (tag === "UL" || tag === "OL") return `\n${inner()}\n`;
  if (tag === "BR") return "\n";
  if (tag === "PRE") return `\n\n\`\`\`\n${el.textContent?.trimEnd() ?? ""}\n\`\`\`\n\n`;
  if (tag === "CODE") return `\`${el.textContent ?? ""}\``;
  if (tag === "TABLE") {
    const rows = [...el.querySelectorAll("tr")].map((tr) =>
      [...tr.querySelectorAll("th,td")].map(spacedText).join(" | "),
    );
    return `\n\n${rows.filter(Boolean).join("\n")}\n\n`;
  }
  if (tag === "IMG") {
    const alt = el.getAttribute("alt")?.trim();
    return alt ? ` [image: ${alt}] ` : "";
  }
  if (BLOCK.has(tag)) return `\n\n${inner().trim()}\n\n`;
  return inner();
}
