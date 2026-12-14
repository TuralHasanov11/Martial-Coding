import { Bell, ThumbsUp } from "lucide-react";
import type React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { BRAND, FONT, HEIGHT, MONO, WIDTH } from "../theme";
import { END_SCENE, TRANSITION_FRAMES } from "../timing";

/*
 * The "like and subscribe" scene every video ends on: docs/logo-b.png and docs/banner-b.png
 * redrawn for 9:16 and animated. It takes no input, so it looks the same in every video.
 */

const CX = WIDTH / 2;
const GRADIENT = `linear-gradient(90deg, ${BRAND.from}, ${BRAND.to})`;
const BELT_Y = 1000;
const BELT_HEIGHT = 68;
const HORIZON_Y = 1440;
const CODE = [
  "const agent = new Agent({ tools });",
  "await agent.run(task);",
  "dotnet new console -n Demo",
  'git commit -m "ship it"',
  "export async function main() {",
  "return await client.messages.create(req);",
  "}",
  "var builder = WebApplication.CreateBuilder(args);",
  "npm run build && npm test",
  "if (update.isNew) publish(update);",
];

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const SubscribeScene: React.FC = () => {
  const { fps } = useVideoConfig();
  // Clamped, so the last second is perfectly still whatever the springs below do.
  const frame = Math.min(useCurrentFrame(), END_SCENE.settled);
  const enter = (delay: number, damping = 14) => spring({ frame: frame - delay, fps, config: { damping, stiffness: 160, mass: 0.8 } });
  const word = enter(6);
  const tagline = enter(END_SCENE.knot + 8);
  return (
    <AbsoluteFill
      style={{
        opacity: interpolate(frame, [0, TRANSITION_FRAMES], [0, 1], clamp),
        background: `radial-gradient(ellipse 110% 60% at 50% 42%, ${BRAND.glowTop}, ${BRAND.bg} 100%)`,
      }}
    >
      <Backdrop />
      <Row top={230}>
        <Logo draw={interpolate(frame, [0, 18], [0, 1], clamp)} pop={enter(4, 11)} />
      </Row>
      <Row top={660}>
        <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 148, lineHeight: 1.02, letterSpacing: -6, textAlign: "center", opacity: Math.min(1, word), transform: `translateY(${(1 - word) * 50}px)` }}>
          <div style={{ color: BRAND.text }}>MARTIAL</div>
          <div style={{ filter: `drop-shadow(0 0 20px ${BRAND.from}99)` }}>
            <span style={{ background: GRADIENT, backgroundClip: "text", WebkitBackgroundClip: "text", color: "transparent", padding: "0 8px" }}>CODING</span>
          </div>
        </div>
      </Row>
      <Belt sweep={interpolate(frame, [END_SCENE.belt, END_SCENE.knot], [0, 1], clamp) ** 2} knot={enter(END_SCENE.knot, 9)} />
      <Row top={1200}>
        <div style={{ display: "flex", gap: 28 }}>
          <PressButton label="LIKE" Icon={ThumbsUp} enter={enter(END_SCENE.knot + 4)} sincePress={frame - END_SCENE.like} />
          <PressButton label="SUBSCRIBE" Icon={Bell} enter={enter(END_SCENE.knot + 8)} sincePress={frame - END_SCENE.subscribe} ring />
        </div>
      </Row>
      <Row top={1352}>
        <div style={{ fontFamily: MONO, fontWeight: 700, fontSize: 32, color: BRAND.muted, opacity: Math.min(1, tagline) }}>// latest AI &amp; dev tech updates</div>
      </Row>
    </AbsoluteFill>
  );
};

/** Full-width row with centred content, `top` pixels down. */
const Row: React.FC<{ top: number; children: React.ReactNode }> = ({ top, children }) => (
  <div style={{ position: "absolute", top, left: 0, right: 0, display: "flex", justifyContent: "center" }}>{children}</div>
);

/** The <MC> logo, in the coordinates of docs/logo-b.png (a 610 px ring centred on 400,400). */
const Logo: React.FC<{ draw: number; pop: number }> = ({ draw, pop }) => (
  <svg width={400} height={400} viewBox="85 85 630 630" style={{ overflow: "visible" }}>
    <defs>
      {/* Diagonal before the ring's -90 degree turn, so it ends up violet top-left, cyan bottom-right. */}
      <linearGradient id="mc-ring" x1="1" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={BRAND.from} />
        <stop offset="1" stopColor={BRAND.to} />
      </linearGradient>
      <linearGradient id="mc-flat" gradientUnits="userSpaceOnUse" x1="135" y1="0" x2="665" y2="0">
        <stop offset="0" stopColor={BRAND.from} />
        <stop offset="1" stopColor={BRAND.to} />
      </linearGradient>
    </defs>
    <circle cx={400} cy={400} r={300} fill={BRAND.ink} fillOpacity={0.75 * draw} />
    <circle cx={400} cy={400} r={300} fill="none" stroke="url(#mc-ring)" strokeWidth={10} pathLength={1} strokeDasharray={draw < 1 ? `${draw} 1` : undefined} transform="rotate(-90 400 400)" />
    <g opacity={Math.min(1, pop)} transform={`translate(400 400) scale(${0.6 + 0.4 * pop}) translate(-400 -400)`}>
      <g fill="url(#mc-flat)">
        <path d="M205 361 L135 392 V412 L205 444 V419 L153 402 L205 386 Z" />
        <path d="M595 361 L665 392 V412 L595 444 V419 L647 402 L595 386 Z" />
        <rect x={250} y={530} width={300} height={22} rx={11} />
        <text x={222} y={472} textLength={368} lengthAdjust="spacingAndGlyphs" style={{ fontFamily: FONT, fontWeight: 900, fontSize: 227, filter: `drop-shadow(0 0 14px ${BRAND.from}cc)` }}>
          MC
        </text>
      </g>
    </g>
  </svg>
);

/** The banner's belt: both halves sweep in from the edges and the </> knot snaps tight over them. */
const Belt: React.FC<{ sweep: number; knot: number }> = ({ sweep, knot }) => {
  const half = (side: "left" | "right"): React.CSSProperties => ({
    position: "absolute",
    top: BELT_Y,
    [side]: 0,
    width: CX,
    height: BELT_HEIGHT,
    transform: `translateX(${(side === "left" ? -1 : 1) * (1 - sweep) * CX}px)`,
    // One gradient across both halves.
    background: GRADIENT,
    backgroundSize: `${WIDTH}px 100%`,
    backgroundPosition: side,
    display: "flex",
    alignItems: "center",
  });
  const stitching = <div style={{ width: "100%", height: 4, backgroundImage: "repeating-linear-gradient(90deg, rgba(13,13,26,0.4) 0 16px, transparent 16px 28px)" }} />;
  const shown = Math.min(1, knot * 2);
  return (
    <>
      <svg width={WIDTH} height={HEIGHT} style={{ position: "absolute", inset: 0, opacity: shown }}>
        {([-1, 1] as const).map((side) => (
          <g key={side} transform={`translate(${CX} ${BELT_Y + BELT_HEIGHT / 2}) rotate(${side * -26 * knot}) scale(1 ${knot})`}>
            <rect x={-17} y={10} width={34} height={124} fill={side < 0 ? BRAND.from : BRAND.to} transform={`translate(${side * 6} 0)`} />
            <rect x={-17} y={134} width={34} height={18} fill={side < 0 ? BRAND.from : BRAND.to} opacity={0.75} transform={`translate(${side * 6} 0)`} />
          </g>
        ))}
      </svg>
      <div style={half("left")}>{stitching}</div>
      <div style={half("right")}>{stitching}</div>
      <div
        style={{
          position: "absolute",
          left: CX - 72,
          top: BELT_Y + BELT_HEIGHT / 2 - 58,
          width: 144,
          height: 116,
          boxSizing: "border-box",
          border: "7px solid transparent",
          borderRadius: 26,
          background: `linear-gradient(${BRAND.ink}, ${BRAND.ink}) padding-box, ${GRADIENT} border-box`,
          boxShadow: `0 0 30px ${BRAND.from}80`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: MONO,
          fontWeight: 700,
          fontSize: 54,
          color: BRAND.text,
          opacity: shown,
          transform: `scale(${1.8 - 0.8 * knot})`,
        }}
      >
        {"</>"}
      </div>
    </>
  );
};

/** Outlined until it is pressed, then filled with the brand gradient. */
const PressButton: React.FC<{
  label: string;
  Icon: React.FC<{ size?: number; color?: string; strokeWidth?: number; style?: React.CSSProperties }>;
  enter: number;
  sincePress: number;
  ring?: boolean;
}> = ({ label, Icon, enter, sincePress, ring = false }) => {
  const pressed = interpolate(sincePress, [0, 4], [0, 1], clamp);
  const dip = interpolate(sincePress, [-4, 0, 8], [0, 1, 0], clamp);
  const swing = ring ? Math.sin(sincePress * 0.9) * interpolate(sincePress, [0, 18], [22, 0], clamp) * pressed : 0;
  const color = pressed > 0.5 ? BRAND.ink : BRAND.text;
  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        alignItems: "center",
        gap: 18,
        padding: "28px 38px",
        borderRadius: 30,
        border: "5px solid transparent",
        background: `linear-gradient(${BRAND.ink}, ${BRAND.ink}) padding-box, ${GRADIENT} border-box`,
        boxShadow: `0 0 ${44 * pressed}px ${BRAND.from}99`,
        opacity: Math.min(1, enter),
        transform: `translateY(${(1 - enter) * 60}px) scale(${1 - 0.1 * dip})`,
      }}
    >
      <div style={{ position: "absolute", inset: -1, borderRadius: 25, background: GRADIENT, opacity: pressed }} />
      <Icon size={52} color={color} strokeWidth={2.6} style={{ position: "relative", transform: `rotate(${swing}deg)`, transformOrigin: "50% 10%" }} />
      <div style={{ position: "relative", fontFamily: FONT, fontWeight: 900, fontSize: 50, letterSpacing: 1, color }}>{label}</div>
    </div>
  );
};

/** The banner's faint code lines and perspective floor. */
const Backdrop: React.FC = () => (
  <>
    {CODE.map((line, i) => (
      <div key={line} style={{ position: "absolute", top: 130 + i * 128, [i % 2 ? "right" : "left"]: 40, fontFamily: MONO, fontWeight: 700, fontSize: 30, whiteSpace: "pre", color: BRAND.from, opacity: 0.1 }}>
        {line}
      </div>
    ))}
    <svg width={WIDTH} height={HEIGHT} style={{ position: "absolute", inset: 0, opacity: 0.35 }}>
      <defs>
        <linearGradient id="floor" gradientUnits="userSpaceOnUse" x1="0" y1={HORIZON_Y} x2="0" y2={HEIGHT}>
          <stop offset="0" stopColor={BRAND.from} />
          <stop offset="1" stopColor={BRAND.from} stopOpacity={0.15} />
        </linearGradient>
      </defs>
      <g stroke="url(#floor)" strokeWidth={2}>
        {Array.from({ length: 33 }, (_, i) => (
          <line key={i} x1={CX} y1={HORIZON_Y} x2={CX + (i - 16) * 150 + 0.1} y2={HEIGHT} />
        ))}
      </g>
      <g stroke={BRAND.to} strokeOpacity={0.25} strokeWidth={2}>
        {Array.from({ length: 9 }, (_, i) => {
          const y = HORIZON_Y + (HEIGHT - HORIZON_Y) * ((i + 1) / 9) ** 2;
          return <line key={i} x1={0} y1={y} x2={WIDTH} y2={y} />;
        })}
      </g>
    </svg>
  </>
);
