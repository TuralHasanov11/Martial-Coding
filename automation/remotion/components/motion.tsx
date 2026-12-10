import * as Icons from "lucide-react";
import type React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { IconName } from "../../src/storyboard/schema";
import { FONT, type Palette } from "../theme";

/** Spring progress 0..1 starting at `delay` frames. */
export function useEnter(delay = 0, config: { damping?: number; stiffness?: number; mass?: number } = {}): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping: 14, stiffness: 140, mass: 0.8, ...config } });
}

/** A lucide icon by its export name, with a glowing rounded tile behind it. */
export const IconTile: React.FC<{ name: IconName; size?: number; palette: Palette; progress?: number }> = ({
  name,
  size = 120,
  palette,
  progress = 1,
}) => {
  const Cmp = (Icons as unknown as Record<string, React.FC<{ size?: number; color?: string; strokeWidth?: number }>>)[name] ?? Icons.Sparkles;
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: `linear-gradient(145deg, ${palette.primary}33, ${palette.secondary}22)`,
        border: `2px solid ${palette.primary}88`,
        boxShadow: `0 0 ${40 * progress}px ${palette.glow}, inset 0 0 24px ${palette.primary}22`,
        transform: `scale(${0.4 + 0.6 * progress}) rotate(${(1 - progress) * -25}deg)`,
        opacity: Math.min(1, progress * 1.4),
        flexShrink: 0,
      }}
    >
      <Cmp size={size * 0.55} color="#ffffff" strokeWidth={2.2} />
    </div>
  );
};

/** Kinetic headline: each word flies in with a 3D flip, staggered. */
export const KineticText: React.FC<{
  text: string;
  size: number;
  delay?: number;
  color?: string;
  highlight?: string;
  weight?: number;
  align?: "left" | "center";
  stagger?: number;
}> = ({ text, size, delay = 0, color = "#fff", highlight, weight = 900, align = "center", stagger = 3 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent: align === "center" ? "center" : "flex-start",
        gap: `${size * 0.12}px ${size * 0.26}px`,
        perspective: 1200,
        fontFamily: FONT,
        fontWeight: weight,
        fontSize: size,
        lineHeight: 1.05,
        letterSpacing: -size * 0.02,
        textAlign: align,
      }}
    >
      {words.map((w, i) => {
        const p = spring({ frame: frame - delay - i * stagger, fps, config: { damping: 13, stiffness: 160 } });
        const isHi = highlight !== undefined && i === words.length - 1;
        return (
          <span
            key={`${w}-${i}`}
            style={{
              display: "inline-block",
              color: isHi ? highlight : color,
              opacity: interpolate(p, [0, 0.4], [0, 1], { extrapolateRight: "clamp" }),
              transform: `translateY(${(1 - p) * 60}px) rotateX(${(1 - p) * -80}deg)`,
              textShadow: isHi ? `0 0 40px ${highlight}` : "0 6px 30px rgba(0,0,0,0.5)",
            }}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
};

/** Frosted-glass card with a subtle 3D tilt that settles as it enters. */
export const GlassCard: React.FC<{
  progress: number;
  palette: Palette;
  children: React.ReactNode;
  style?: React.CSSProperties;
  tilt?: number;
  from?: "left" | "right" | "bottom";
  /** 0..1 spotlight: accent border, glow and a slight lift while the narrator talks about this card. */
  highlight?: number;
}> = ({ progress, palette, children, style, tilt = 18, from = "bottom", highlight = 0 }) => {
  const dx = from === "left" ? -1 : from === "right" ? 1 : 0;
  const dy = from === "bottom" ? 1 : 0;
  return (
    <div
      style={{
        background: `linear-gradient(160deg, rgba(255,255,255,${0.1 + 0.06 * highlight}), rgba(255,255,255,0.03))`,
        border: `${1.5 + highlight * 1.5}px solid ${highlight > 0.05 ? palette.primary : "rgba(255,255,255,0.14)"}`,
        borderRadius: 34,
        boxShadow: `0 30px 80px rgba(0,0,0,0.45), 0 0 0 1px ${palette.primary}22, 0 0 ${60 + 40 * highlight}px ${highlight > 0.05 ? palette.glow : `${palette.primary}${progress > 0.9 ? "22" : "00"}`}`,
        backdropFilter: "blur(18px)",
        opacity: Math.min(1, progress * 1.5),
        transform: `perspective(1400px) translate3d(${dx * (1 - progress) * 220}px, ${dy * (1 - progress) * 160}px, 0) rotateY(${dx * (1 - progress) * tilt}deg) rotateX(${dy * (1 - progress) * tilt}deg) scale(${(0.85 + 0.15 * progress) * (1 + 0.03 * highlight)})`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/** Small uppercase label above scene content. */
export const Kicker: React.FC<{ text: string; palette: Palette; progress: number }> = ({ text, palette, progress }) => (
  <div
    style={{
      fontFamily: FONT,
      fontWeight: 800,
      fontSize: 34,
      letterSpacing: 6,
      textTransform: "uppercase",
      color: palette.primary,
      opacity: progress,
      transform: `translateX(${(1 - progress) * -40}px)`,
      display: "flex",
      alignItems: "center",
      gap: 18,
    }}
  >
    <div style={{ width: 70 * progress, height: 6, borderRadius: 3, background: palette.primary, boxShadow: `0 0 20px ${palette.glow}` }} />
    {text}
  </div>
);

/** Pops in short context chips one by one at the planned frames. */
export const Callouts: React.FC<{ texts: string[]; frames: number[]; palette: Palette }> = ({ texts, frames, palette }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (texts.length === 0) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 20 }}>
      {texts.map((t, i) => {
        const p = spring({ frame: frame - (frames[i] ?? 0), fps, config: { damping: 11, stiffness: 180 } });
        return (
          <div
            key={i}
            style={{
              padding: "16px 30px",
              borderRadius: 999,
              border: `2.5px solid ${palette.primary}`,
              background: `${palette.primary}26`,
              boxShadow: `0 0 ${30 * p}px ${palette.glow}`,
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: 40,
              color: "#fff",
              opacity: Math.min(1, p * 1.6),
              transform: `scale(${0.6 + 0.4 * p}) translateY(${(1 - p) * 30}px)`,
            }}
          >
            {t}
          </div>
        );
      })}
    </div>
  );
};

export function formatNumber(value: number, decimals: number): string {
  return value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
