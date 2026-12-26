import { createTikTokStyleCaptions } from "@remotion/captions";
import type React from "react";
import { useMemo } from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { type CaptionToken, type TimedWord, toCaptions, wordKey } from "../../src/captions/timeline";
import { CAPTION_LEFT, CAPTION_Y, FONT, type Palette } from "../theme";

/**
 * Burned-in English subtitles, TikTok style: short pages of 2-4 words, the word
 * being spoken pops and turns the accent color, emphasis words get a highlight block.
 */
export const Captions: React.FC<{ words: TimedWord[]; palette: Palette }> = ({ words, palette }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const nowMs = (frame / fps) * 1000;

  const { pages, emphasis } = useMemo(() => {
    const captions: CaptionToken[] = toCaptions(words);
    const { pages } = createTikTokStyleCaptions({
      captions,
      combineTokensWithinMilliseconds: 1100,
      breakOnSilenceAfterMilliseconds: 450,
    });
    return { pages, emphasis: new Set(words.filter((w) => w.emphasis).map((w) => Math.round(w.start * 1000))) };
  }, [words]);

  const page = pages.find((p) => nowMs >= p.startMs && nowMs < p.startMs + p.durationMs);
  if (!page || page.tokens.length === 0) return null;
  const last = page.tokens.at(-1)!;
  if (nowMs > last.toMs + 400) return null;

  const pageFrame = ((nowMs - page.startMs) / 1000) * fps;
  const enter = spring({ frame: pageFrame, fps, config: { damping: 15, stiffness: 220 } });

  return (
    <div
      style={{
        position: "absolute",
        left: CAPTION_LEFT,
        right: 60,
        top: CAPTION_Y,
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        alignItems: "baseline",
        gap: "10px 26px",
        fontFamily: FONT,
        fontWeight: 900,
        fontSize: 74,
        lineHeight: 1.12,
        textTransform: "uppercase",
        transform: `scale(${interpolate(enter, [0, 1], [0.85, 1])}) translateY(${(1 - enter) * 20}px)`,
        opacity: enter,
      }}
    >
      {page.tokens.map((tok, i) => {
        const active = nowMs >= tok.fromMs && nowMs < tok.toMs + 60;
        const spoken = nowMs >= tok.fromMs;
        const isEmph = emphasis.has(tok.fromMs);
        const text = tok.text.trim().toLocaleUpperCase("en-US");
        return (
          <span
            key={`${tok.fromMs}-${i}`}
            style={{
              position: "relative",
              color: active ? palette.primary : spoken ? "#ffffff" : "rgba(255,255,255,0.78)",
              transform: `scale(${active ? 1.06 : 1})`,
              display: "inline-block",
              padding: isEmph ? "0 14px" : 0,
              borderRadius: 14,
              background: isEmph && spoken ? `${palette.primary}` : "transparent",
              ...(isEmph && spoken ? { color: "#0b0b12" } : {}),
              WebkitTextStroke: isEmph && spoken ? "0px" : "3px rgba(0,0,0,0.85)",
              paintOrder: "stroke fill",
              textShadow: "0 6px 24px rgba(0,0,0,0.7)",
            }}
            data-key={wordKey(text)}
          >
            {text}
          </span>
        );
      })}
    </div>
  );
};
