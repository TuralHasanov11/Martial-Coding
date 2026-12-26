import "@fontsource/inter/500.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "@fontsource/inter/900.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/700.css";
import type { ACCENTS } from "../src/storyboard/schema";

export type Accent = (typeof ACCENTS)[number];

export interface Palette {
  primary: string;
  secondary: string;
  glow: string;
  bgTop: string;
  bgBottom: string;
}

export const PALETTES: Record<Accent, Palette> = {
  violet: { primary: "#a78bfa", secondary: "#22d3ee", glow: "rgba(167,139,250,0.55)", bgTop: "#0d0a1f", bgBottom: "#05040c" },
  cyan: { primary: "#22d3ee", secondary: "#a3e635", glow: "rgba(34,211,238,0.5)", bgTop: "#03141c", bgBottom: "#02070b" },
  orange: { primary: "#fb923c", secondary: "#f472b6", glow: "rgba(251,146,60,0.5)", bgTop: "#1c0d05", bgBottom: "#0a0503" },
  green: { primary: "#4ade80", secondary: "#22d3ee", glow: "rgba(74,222,128,0.45)", bgTop: "#04170c", bgBottom: "#020905" },
  pink: { primary: "#f472b6", secondary: "#a78bfa", glow: "rgba(244,114,182,0.5)", bgTop: "#1a0716", bgBottom: "#0a0309" },
  blue: { primary: "#60a5fa", secondary: "#c084fc", glow: "rgba(96,165,250,0.5)", bgTop: "#06102a", bgBottom: "#030713" },
};

/** The channel's own colours, from docs/logo-b.png and docs/banner-b.png. Never changes with a video's accent. */
export const BRAND = { from: "#a78bfa", to: "#22d3ee", text: "#f5f3ff", muted: "#a9a3c9", ink: "#0d0d1a", glowTop: "#1e1645", bg: "#05040c" } as const;

export const FONT = "'Inter', system-ui, sans-serif";
export const MONO = "'JetBrains Mono', ui-monospace, monospace";

export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FPS = 30;

/**
 * YouTube Shorts safe area: the bottom ~22% holds title/channel UI and the right
 * edge holds the action buttons, so content stays inside this box.
 */
export const SAFE = { top: 210, bottom: 1500, left: 70, right: 930 } as const;
export const CAPTION_Y = 1240;

/** The presenter avatar: lower-left, beside the subtitles, its feet on the safe area's bottom edge. */
export const AVATAR = { left: 34, top: 1200, width: 230 } as const;
/** Subtitles start right of the avatar. */
export const CAPTION_LEFT = AVATAR.left + AVATAR.width + 14;
