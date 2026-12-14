import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { errorMessage, log } from "../util/log";

/**
 * Pictures of a post, saved only so the Claude task can look at them and redraw what matters
 * (ADR-0018). They are never shown in a video. Addresses come from untrusted pages.
 */
export interface ArticlePicture {
  /** Number used in the article text ("[picture 1: ...]") and as the file name. */
  n: number;
  url: string;
}

const MAX_PICTURES = 8;
const MAX_BYTES = 8 * 1024 * 1024;
const MIN_WIDTH = 300;
const MIN_HEIGHT = 100;

/** Judged by address, alt text and declared width alone: portraits, emojis, banners and icons explain nothing. */
export function isUsefulPicture(url: string, alt: string, width: number | null): boolean {
  if (!/^https?:/i.test(url)) return false;
  if (width !== null && width < MIN_WIDTH) return false;
  const file = new URL(url).pathname;
  if (/\.svg$/i.test(file) || /emoji|avatar|headshot|gravatar|[-_]banner|banner[-_]/i.test(file) || /\b(banner|headshot|avatar)\b/i.test(alt)) return false;
  const thumb = /-(\d+)x(\d+)\.\w+$/.exec(file); // WordPress thumbnails: jane-96x96.jpg
  return !thumb || Number(thumb[1]) >= MIN_WIDTH;
}

/** True for https addresses on a public-looking host name: no IP addresses, ports or local names. */
export function isPublicHttps(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const labels = u.hostname.split(".");
  const tld = labels.at(-1)!;
  return (
    u.protocol === "https:" &&
    u.port === "" &&
    labels.length > 1 &&
    /^(?:[a-z]{2,}|xn--[a-z0-9-]+)$/i.test(tld) &&
    !/^(?:local|localhost|internal|lan|home|corp|arpa)$/i.test(tld)
  );
}

export interface ImageInfo {
  ext: "png" | "gif" | "webp" | "jpg";
  width: number;
  height: number;
}

/** Type and size from the file's first bytes, or null when it is not a PNG, GIF, WebP or JPEG. */
export function imageInfo(b: Buffer): ImageInfo | null {
  if (b.length < 30) return null;
  if (b.readUInt32BE(0) === 0x89504e47) return { ext: "png", width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.toString("latin1", 0, 4) === "GIF8") return { ext: "gif", width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return webpInfo(b);
  if (b.readUInt16BE(0) === 0xffd8) return jpegInfo(b);
  return null;
}

function webpInfo(b: Buffer): ImageInfo | null {
  switch (b.toString("latin1", 12, 16)) {
    case "VP8X":
      return { ext: "webp", width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
    case "VP8L": {
      const bits = b.readUInt32LE(21);
      return { ext: "webp", width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case "VP8 ":
      return { ext: "webp", width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    default:
      return null;
  }
}

/** Walks the JPEG segments to the frame header, which holds the size. */
function jpegInfo(b: Buffer): ImageInfo | null {
  for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) {
    const marker = b[i + 1]!;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { ext: "jpg", height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
  }
  return null;
}

/** Saves the first useful pictures as <n>.<type> in `dir` (emptied first) and returns the file names. Failures are skipped. */
export async function savePictures(pictures: ArticlePicture[], dir: string, userAgent: string): Promise<string[]> {
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const saved: string[] = [];
  for (const { n, url } of pictures.slice(0, MAX_PICTURES)) {
    try {
      const bytes = await download(url, userAgent);
      const info = imageInfo(bytes);
      if (!info || info.width < MIN_WIDTH || info.height < MIN_HEIGHT) continue;
      const file = `${n}.${info.ext}`;
      await writeFile(path.join(dir, file), bytes);
      saved.push(file);
    } catch (err) {
      log.warn("Picture skipped", { picture: n, error: errorMessage(err) });
    }
  }
  return saved;
}

/** Follows redirects by hand so that every hop is checked, and stops reading at MAX_BYTES. */
async function download(url: string, userAgent: string): Promise<Buffer> {
  let target = url;
  for (let hop = 0; hop < 4; hop++) {
    if (!isPublicHttps(target)) throw new Error("not a public https address");
    const res = await fetch(target, { headers: { "User-Agent": userAgent, Accept: "image/*" }, redirect: "manual", signal: AbortSignal.timeout(20_000) });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      target = new URL(location, target).href;
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > MAX_BYTES) throw new Error(`larger than ${MAX_BYTES / 1024 / 1024} MB`);
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  throw new Error("too many redirects");
}
