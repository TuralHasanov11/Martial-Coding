/**
 * Font sizing without measuring the DOM: picks the largest size between `min` and
 * `max` at which `text` wraps into at most `maxLines` lines of `width` px.
 * `em` is the average glyph width as a fraction of the font size (Inter Black
 * ~0.6, Inter ExtraBold ~0.57, JetBrains Mono 0.6). Words never break, so the
 * longest word must also fit on one line.
 *
 * The minimums follow the readable sizes for a 1080x1920 canvas shown on a phone
 * (~0.36x scale): nothing the viewer has to read goes below ~30 px.
 */
export function fitFontSize(text: string, opts: { max: number; min: number; width: number; maxLines: number; em?: number; gapEm?: number }): number {
  const em = opts.em ?? 0.58;
  const gap = opts.gapEm ?? 0.28;
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return opts.max;
  for (let size = opts.max; size > opts.min; size -= 2) {
    if (linesAt(words, size, em, gap, opts.width) <= opts.maxLines) return size;
  }
  return opts.min;
}

function linesAt(words: string[], size: number, em: number, gap: number, width: number): number {
  let lines = 1;
  let used = 0;
  for (const w of words) {
    const wpx = w.length * em * size;
    if (wpx > width) return Number.POSITIVE_INFINITY;
    const add = used === 0 ? wpx : gap * size + wpx;
    if (used + add > width) {
      lines++;
      used = wpx;
    } else {
      used += add;
    }
  }
  return lines;
}

/** Monospace sizing for code: the longest line must fit `width`. */
export function fitMonoSize(lines: string[], opts: { max: number; min: number; width: number }): number {
  const longest = Math.max(1, ...lines.map((l) => l.length));
  return Math.max(opts.min, Math.min(opts.max, Math.floor(opts.width / (longest * 0.6))));
}
