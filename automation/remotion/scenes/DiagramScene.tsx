import type React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import type { IconName } from "../../src/storyboard/schema";
import { GlassCard, IconTile, useEnter } from "../components/motion";
import { fitFontSize } from "../fit";
import { FONT, type Palette } from "../theme";
import { Heading, type Props, Stage, spotOf, useSpotlight, W } from "./shared";

/* A diagram from the post, redrawn: boxes appear as the narrator names them, arrows once both ends are there. */

const MAX_HEIGHT = 720;
const COLUMN_GAP = 70;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

interface Placed {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Frame the box appears. */
  from: number;
}

export const DiagramScene: React.FC<Props<"diagram">> = ({ scene, palette, plan }) => {
  const boxes = scene.rows.flat();
  const spot = useSpotlight(plan, boxes.length);
  const rowGap = scene.rows.length === 4 ? 72 : 96;
  const h = Math.min(190, (MAX_HEIGHT - (scene.rows.length - 1) * rowGap) / scene.rows.length);
  const placed = new Map<string, Placed>();
  scene.rows.forEach((row, r) => {
    const w = row.length === 1 ? 480 : (W - (row.length - 1) * COLUMN_GAP) / row.length;
    const left = (W - row.length * w - (row.length - 1) * COLUMN_GAP) / 2;
    row.forEach((b, c) => placed.set(b.label, { x: left + c * (w + COLUMN_GAP), y: r * (h + rowGap), w, h, from: plan.items[placed.size] ?? 0 }));
  });
  const height = scene.rows.length * h + (scene.rows.length - 1) * rowGap;
  return (
    <Stage>
      <Heading kicker="How it works" text={scene.heading} palette={palette} size={64} />
      <div style={{ position: "relative", height }}>
        <svg width={W} height={height} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          {scene.arrows.map((a, i) => {
            const bothWays = scene.arrows.some((o) => o.from === a.to && o.to === a.from);
            return <Arrow key={i} from={placed.get(a.from)!} to={placed.get(a.to)!} shift={bothWays ? 22 : 0} palette={palette} />;
          })}
        </svg>
        {boxes.map((b, i) => (
          <Box key={b.label} place={placed.get(b.label)!} icon={b.icon} label={b.label} palette={palette} highlight={spotOf(spot, i)} />
        ))}
      </div>
    </Stage>
  );
};

const Box: React.FC<{ place: Placed; icon: IconName; label: string; palette: Palette; highlight: number }> = ({ place, icon, label, palette, highlight }) => {
  const p = useEnter(place.from, { damping: 12 });
  const stacked = place.w < 360;
  const tile = stacked ? 76 : Math.min(92, place.h - 36);
  const textWidth = stacked ? place.w - 44 : place.w - tile - 66;
  return (
    <div style={{ position: "absolute", left: place.x, top: place.y, width: place.w, height: place.h }}>
      <GlassCard
        progress={p}
        palette={palette}
        highlight={highlight}
        style={{ height: "100%", boxSizing: "border-box", padding: "12px 20px", display: "flex", flexDirection: stacked ? "column" : "row", alignItems: "center", justifyContent: "center", gap: stacked ? 12 : 22 }}
      >
        <IconTile name={icon} size={tile} palette={palette} progress={p} />
        <div style={{ fontFamily: FONT, fontWeight: 800, color: "#fff", lineHeight: 1.1, textAlign: stacked ? "center" : "left", fontSize: fitFontSize(label, { max: 42, min: 28, width: textWidth, maxLines: 2 }) }}>{label}</div>
      </GlassCard>
    </div>
  );
};

/** Draws itself after the later of its two boxes; a dot keeps travelling along it to show the direction. */
const Arrow: React.FC<{ from: Placed; to: Placed; shift: number; palette: Palette }> = ({ from, to, shift, palette }) => {
  const frame = useCurrentFrame();
  const start = Math.max(from.from, to.from) + 6;
  const p = interpolate(frame, [start, start + 12], [0, 1], clamp);
  if (p === 0) return null;
  const gap = 12;
  let [x1, y1] = [from.x + from.w / 2, from.y + from.h / 2];
  let [x2, y2] = [to.x + to.w / 2, to.y + to.h / 2];
  if (from.y === to.y) {
    const dir = Math.sign(x2 - x1);
    x1 += dir * (from.w / 2 + gap);
    x2 -= dir * (to.w / 2 + gap);
    y1 += dir * shift;
    y2 += dir * shift;
  } else {
    const dir = Math.sign(y2 - y1);
    y1 += dir * (from.h / 2 + gap);
    y2 -= dir * (to.h / 2 + gap);
    x1 += dir * shift;
    x2 += dir * shift;
  }
  const tipX = x1 + (x2 - x1) * p;
  const tipY = y1 + (y2 - y1) * p;
  const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  const t = ((frame - start) % 45) / 45;
  return (
    <g stroke={palette.primary} fill="none" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round">
      <line x1={x1} y1={y1} x2={tipX} y2={tipY} />
      <path d="M-18 -14 L0 0 L-18 14" transform={`translate(${tipX} ${tipY}) rotate(${angle})`} />
      {p === 1 && <circle cx={x1 + (x2 - x1) * t} cy={y1 + (y2 - y1) * t} r={8} fill="#fff" stroke="none" />}
    </g>
  );
};
