import type React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { Scene } from "../../src/storyboard/schema";
import { Kicker, KineticText, useEnter } from "../components/motion";
import { fitFontSize } from "../fit";
import { type Palette, SAFE } from "../theme";
import { type ScenePlan, spotlightIndex } from "../timing";

export type Props<T extends Scene["type"]> = { scene: Extract<Scene, { type: T }>; palette: Palette; plan: ScenePlan };

/** Width of the content column inside the Shorts safe zone. */
export const W = SAFE.right - SAFE.left;

/** Content area inside the Shorts safe zone, above the subtitles. */
export const Stage: React.FC<{ children: React.ReactNode; justify?: "center" | "flex-start" }> = ({ children, justify = "center" }) => (
  <div
    style={{
      position: "absolute",
      left: SAFE.left,
      right: 1080 - SAFE.right,
      top: SAFE.top,
      height: 980,
      display: "flex",
      flexDirection: "column",
      justifyContent: justify,
      gap: 44,
    }}
  >
    {children}
  </div>
);

export const Heading: React.FC<{ text: string; palette: Palette; size?: number; kicker: string }> = ({ text, palette, size = 76, kicker }) => {
  const p = useEnter(0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <Kicker text={kicker} palette={palette} progress={p} />
      <KineticText text={text} size={fitFontSize(text, { max: size, min: 52, width: W, maxLines: 2, em: 0.6 })} align="left" />
    </div>
  );
};

/**
 * Spotlight beat: which item the narrator is on during a long stretch, and how far
 * its highlight has animated in (0..1). Every beat moves the spotlight to the next item.
 */
export function useSpotlight(plan: ScenePlan, count: number): { index: number; progress: number } {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const index = spotlightIndex(frame, plan.beats, count);
  if (index < 0) return { index, progress: 0 };
  const since = Math.max(...plan.beats.filter((b) => b <= frame));
  return { index, progress: spring({ frame: frame - since, fps, config: { damping: 14, stiffness: 160 } }) };
}

/** Single-visual scenes have no items to spotlight: each beat gives the main visual a short pulse instead (0..1..0). */
export function useBeatPulse(plan: ScenePlan): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const past = plan.beats.filter((b) => b <= frame);
  if (!past.length) return 0;
  const t = frame - Math.max(...past);
  const up = spring({ frame: t, fps, config: { damping: 12, stiffness: 180 } });
  return up * interpolate(t, [8, 26], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
}

export const spotOf = (spot: { index: number; progress: number }, i: number) => (spot.index === i ? spot.progress : 0);
