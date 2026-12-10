import type React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { Scene } from "../../src/storyboard/schema";
import { Callouts, GlassCard, IconTile, Kicker, KineticText, formatNumber, useEnter } from "../components/motion";
import { fitFontSize, fitMonoSize } from "../fit";
import { COUNT_FRAMES, ENTER_FRAMES, type ScenePlan, comparisonTitleIndexes, spotlightIndex } from "../timing";
import { FONT, MONO, type Palette, SAFE } from "../theme";

type Props<T extends Scene["type"]> = { scene: Extract<Scene, { type: T }>; palette: Palette; plan: ScenePlan };

/** Width of the content column inside the Shorts safe zone. */
const W = SAFE.right - SAFE.left;

/** Content area inside the Shorts safe zone, above the subtitles. */
const Stage: React.FC<{ children: React.ReactNode; justify?: "center" | "flex-start" }> = ({ children, justify = "center" }) => (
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

const Heading: React.FC<{ text: string; palette: Palette; size?: number; kicker: string }> = ({ text, palette, size = 76, kicker }) => {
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
function useSpotlight(plan: ScenePlan, count: number): { index: number; progress: number } {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const index = spotlightIndex(frame, plan.beats, count);
  if (index < 0) return { index, progress: 0 };
  const since = Math.max(...plan.beats.filter((b) => b <= frame));
  return { index, progress: spring({ frame: frame - since, fps, config: { damping: 14, stiffness: 160 } }) };
}

/** Single-visual scenes have no items to spotlight: each beat gives the main visual a short pulse instead (0..1..0). */
function useBeatPulse(plan: ScenePlan): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const past = plan.beats.filter((b) => b <= frame);
  if (!past.length) return 0;
  const t = frame - Math.max(...past);
  const up = spring({ frame: t, fps, config: { damping: 12, stiffness: 180 } });
  return up * interpolate(t, [8, 26], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
}

const spotOf = (spot: { index: number; progress: number }, i: number) => (spot.index === i ? spot.progress : 0);

export const HookScene: React.FC<Props<"hook">> = ({ scene, palette, plan }) => {
  const frame = useCurrentFrame();
  const icon = useEnter(4, { damping: 9 });
  const sub = useEnter(ENTER_FRAMES + 10);
  const shake = frame < 8 ? Math.sin(frame * 3) * (8 - frame) * 2 : 0;
  const pulse = useBeatPulse(plan);
  return (
    <Stage>
      <div style={{ display: "flex", justifyContent: "center", transform: `translateX(${shake}px) scale(${1 + 0.12 * pulse}) rotate(${pulse * 6}deg)` }}>
        <IconTile name={scene.icon} size={220} palette={palette} progress={icon} />
      </div>
      <KineticText
        text={scene.headline}
        size={fitFontSize(scene.headline, { max: 124, min: 84, width: W, maxLines: 3, em: 0.62 })}
        highlight={palette.primary}
        stagger={4}
      />
      {scene.subline && (
        <div
          style={{
            fontFamily: FONT,
            fontWeight: 700,
            fontSize: fitFontSize(scene.subline, { max: 48, min: 38, width: W, maxLines: 2, em: 0.55 }),
            color: "rgba(255,255,255,0.82)",
            textAlign: "center",
            opacity: sub,
            transform: `translateY(${(1 - sub) * 30}px)`,
          }}
        >
          {scene.subline}
        </div>
      )}
      <Callouts texts={scene.callouts} frames={plan.callouts} palette={palette} />
    </Stage>
  );
};

export const BulletsScene: React.FC<Props<"bullets">> = ({ scene, palette, plan }) => {
  const spot = useSpotlight(plan, scene.items.length);
  return (
    <Stage>
      <Heading kicker="Highlights" text={scene.heading} palette={palette} />
      <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
        {scene.items.map((item, i) => (
          <BulletRow key={i} delay={plan.items[i] ?? 0} palette={palette} icon={item.icon} text={item.text} highlight={spotOf(spot, i)} />
        ))}
      </div>
    </Stage>
  );
};

const BulletRow: React.FC<{ delay: number; palette: Palette; icon: Extract<Scene, { type: "bullets" }>["items"][number]["icon"]; text: string; highlight: number }> = ({
  delay,
  palette,
  icon,
  text,
  highlight,
}) => {
  const p = useEnter(delay);
  return (
    <GlassCard progress={p} palette={palette} from="left" highlight={highlight} style={{ padding: "26px 30px", display: "flex", alignItems: "center", gap: 30 }}>
      <IconTile name={icon} size={96} palette={palette} progress={p} />
      <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: fitFontSize(text, { max: 52, min: 40, width: W - 186, maxLines: 2, em: 0.57 }), color: "#fff", lineHeight: 1.12 }}>
        {text}
      </div>
    </GlassCard>
  );
};

export const StatScene: React.FC<Props<"stat">> = ({ scene, palette, plan }) => {
  const frame = useCurrentFrame();
  const enter = useEnter(ENTER_FRAMES);
  const count = interpolate(frame, [ENTER_FRAMES, ENTER_FRAMES + COUNT_FRAMES], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const eased = 1 - (1 - count) ** 3;
  const landed = useEnter(ENTER_FRAMES + COUNT_FRAMES, { damping: 8, stiffness: 200 });
  const value = formatNumber(scene.value * eased, scene.decimals);
  const ring = 2 * Math.PI * 300;
  const text = `${scene.prefix ?? ""}${formatNumber(scene.value, scene.decimals)}${scene.suffix ?? ""}`;
  const pulse = useBeatPulse(plan);
  return (
    <Stage>
      <div style={{ position: "relative", height: scene.callouts.length ? 600 : 680, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <svg width={700} height={700} style={{ position: "absolute", transform: `rotate(-90deg) scale(${(0.8 + 0.2 * enter) * (scene.callouts.length ? 0.88 : 1)})`, opacity: enter }}>
          <circle cx={350} cy={350} r={300} stroke="rgba(255,255,255,0.08)" strokeWidth={26} fill="none" />
          <circle
            cx={350}
            cy={350}
            r={300}
            stroke={palette.primary}
            strokeWidth={26}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={ring}
            strokeDashoffset={ring * (1 - eased * 0.92)}
            style={{ filter: `drop-shadow(0 0 18px ${palette.glow})` }}
          />
        </svg>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          <IconTile name={scene.icon} size={100} palette={palette} progress={enter} />
          <div
            style={{
              fontFamily: FONT,
              fontWeight: 900,
              fontSize: fitFontSize(text, { max: 170, min: 110, width: 520, maxLines: 1, em: 0.62 }),
              color: "#fff",
              letterSpacing: -6,
              transform: `scale(${1 + (1 - landed) * 0.15 * (count >= 1 ? 1 : 0) + 0.08 * pulse})`,
              textShadow: `0 0 ${50 + 60 * pulse}px ${palette.glow}`,
              whiteSpace: "nowrap",
            }}
          >
            {scene.prefix ?? ""}
            {value}
            <span style={{ color: palette.primary }}>{scene.suffix ?? ""}</span>
          </div>
        </div>
      </div>
      <KineticText text={scene.label} size={fitFontSize(scene.label, { max: 60, min: 44, width: W, maxLines: 2, em: 0.57 })} weight={800} delay={ENTER_FRAMES + 8} />
      <Callouts texts={scene.callouts} frames={plan.callouts} palette={palette} />
    </Stage>
  );
};

export const BarChartScene: React.FC<Props<"bar_chart">> = ({ scene, palette, plan }) => {
  const frame = useCurrentFrame();
  const spot = useSpotlight(plan, scene.bars.length);
  const max = Math.max(...scene.bars.map((b) => b.value), 1e-9);
  return (
    <Stage>
      <Heading kicker="By the numbers" text={scene.heading} palette={palette} size={66} />
      <div style={{ display: "flex", flexDirection: "column", gap: 24, perspective: 1600 }}>
        {scene.bars.map((bar, i) => {
          const delay = plan.items[i] ?? 0;
          const grow = interpolate(frame, [delay, delay + 22], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          const eased = 1 - (1 - grow) ** 3;
          const pct = (bar.value / max) * eased;
          const hi = spotOf(spot, i);
          const color = bar.highlight ? palette.primary : `rgba(255,255,255,${0.35 + 0.3 * hi})`;
          return (
            <div key={i} style={{ opacity: Math.min(1, grow * 3), transform: `rotateX(${(1 - eased) * 40}deg) scale(${1 + 0.03 * hi})` }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 20, fontFamily: FONT, fontWeight: 800, fontSize: 44, color: "#fff", marginBottom: 10 }}>
                <span style={{ color: bar.highlight ? palette.primary : "rgba(255,255,255,0.88)", fontSize: fitFontSize(bar.label, { max: 44, min: 34, width: W - 220, maxLines: 1, em: 0.57 }) }}>
                  {bar.label}
                </span>
                <span>
                  {formatNumber(bar.value * eased, Number.isInteger(bar.value) ? 0 : 1)}
                  {scene.unit ?? ""}
                </span>
              </div>
              <div style={{ height: 50, borderRadius: 14, background: "rgba(255,255,255,0.07)", overflow: "hidden", boxShadow: hi > 0.05 ? `0 0 ${30 * hi}px ${palette.glow}` : "none" }}>
                <div
                  style={{
                    width: `${pct * 100}%`,
                    height: "100%",
                    borderRadius: 14,
                    background: bar.highlight ? `linear-gradient(90deg, ${palette.secondary}, ${palette.primary})` : color,
                    boxShadow: bar.highlight ? `0 0 30px ${palette.glow}` : "none",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      {scene.note && <div style={{ fontFamily: FONT, fontWeight: 600, fontSize: 32, color: "rgba(255,255,255,0.6)" }}>{scene.note}</div>}
    </Stage>
  );
};

export const ComparisonScene: React.FC<Props<"comparison">> = ({ scene, palette, plan }) => {
  const [leftIdx, rightIdx] = comparisonTitleIndexes(scene);
  const left = useEnter(plan.items[leftIdx] ?? 0);
  const right = useEnter(plan.items[rightIdx] ?? 0);
  const vs = useEnter((plan.items[rightIdx] ?? 0) + 4, { damping: 8 });
  const spot = useSpotlight(plan, 2);
  const colWidth = (W - 28) / 2 - 56;
  const column = (side: "left" | "right", data: { title: string; points: string[] }, p: number, accent: string, offset: number, hi: number) => (
    <GlassCard progress={p} palette={palette} from={side} highlight={hi} style={{ flex: 1, padding: "34px 28px", display: "flex", flexDirection: "column", gap: 22 }}>
      <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: fitFontSize(data.title, { max: 50, min: 38, width: colWidth, maxLines: 2, em: 0.62 }), color: accent, lineHeight: 1.05 }}>
        {data.title}
      </div>
      {data.points.map((pt, j) => (
        <Point key={j} text={pt} delay={plan.items[offset + j] ?? 0} width={colWidth} />
      ))}
    </GlassCard>
  );
  return (
    <Stage>
      <Heading kicker="Comparison" text={scene.heading} palette={palette} size={66} />
      <div style={{ position: "relative", display: "flex", gap: 28 }}>
        {column("left", scene.left, left, palette.secondary, leftIdx + 1, spotOf(spot, 0))}
        {column("right", scene.right, right, palette.primary, rightIdx + 1, spotOf(spot, 1))}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: -36,
            transform: `translateX(-50%) scale(${vs}) rotate(${(1 - vs) * 180}deg)`,
            width: 92,
            height: 92,
            borderRadius: 46,
            background: palette.primary,
            color: "#0b0b12",
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: 38,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: `0 0 40px ${palette.glow}`,
          }}
        >
          VS
        </div>
      </div>
    </Stage>
  );
};

const Point: React.FC<{ text: string; delay: number; width: number }> = ({ text, delay, width }) => {
  const p = useEnter(delay);
  return (
    <div
      style={{
        fontFamily: FONT,
        fontWeight: 700,
        fontSize: fitFontSize(text, { max: 38, min: 30, width: width - 30, maxLines: 3, em: 0.55 }),
        color: "rgba(255,255,255,0.9)",
        lineHeight: 1.2,
        opacity: p,
        transform: `translateY(${(1 - p) * 20}px)`,
      }}
    >
      • {text}
    </div>
  );
};

export const QuoteScene: React.FC<Props<"quote">> = ({ scene, palette, plan }) => {
  const p = useEnter(ENTER_FRAMES);
  const mark = useEnter(2, { damping: 9 });
  const pulse = useBeatPulse(plan);
  return (
    <Stage>
      <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 220, lineHeight: 0.6, color: palette.primary, opacity: mark, transform: `scale(${mark + 0.2 * pulse})`, textShadow: `0 0 60px ${palette.glow}` }}>
        “
      </div>
      <GlassCard progress={p} palette={palette} highlight={pulse} style={{ padding: "44px 40px" }}>
        <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: fitFontSize(scene.text, { max: 60, min: 40, width: W - 80, maxLines: 7, em: 0.57 }), color: "#fff", lineHeight: 1.18 }}>
          {scene.text}
        </div>
        <div style={{ marginTop: 28, fontFamily: FONT, fontWeight: 700, fontSize: 36, color: palette.primary }}>— {scene.attribution}</div>
      </GlassCard>
      <Callouts texts={scene.callouts} frames={plan.callouts} palette={palette} />
    </Stage>
  );
};

export const CodeScene: React.FC<Props<"code">> = ({ scene, palette, plan }) => {
  const frame = useCurrentFrame();
  const lines = scene.code.split("\n");
  const p = useEnter(ENTER_FRAMES - 6);
  const spot = useSpotlight(plan, lines.length);
  // Three extra characters for the line-number gutter.
  const size = fitMonoSize(lines.map((l) => `   ${l}`), { max: 40, min: 26, width: W - 60 });
  return (
    <Stage>
      <Heading kicker="Code" text={scene.heading} palette={palette} size={64} />
      <GlassCard progress={p} palette={palette} style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ display: "flex", gap: 12, padding: "20px 26px", background: "rgba(255,255,255,0.05)", alignItems: "center" }}>
          {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
            <div key={c} style={{ width: 20, height: 20, borderRadius: 10, background: c }} />
          ))}
          <div style={{ marginLeft: 16, fontFamily: MONO, fontSize: 30, color: "rgba(255,255,255,0.6)" }}>{scene.language}</div>
        </div>
        <div style={{ padding: "26px 30px", fontFamily: MONO, fontSize: size, lineHeight: 1.5, color: "#e6edf3" }}>
          {lines.map((line, i) => {
            const start = plan.items[i] ?? 0;
            const chars = Math.floor(interpolate(frame, [start, start + 10], [0, line.length], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
            const cursor = frame >= start && chars < line.length;
            const hi = spotOf(spot, i);
            return (
              <div key={i} style={{ whiteSpace: "pre", minHeight: size * 1.5, margin: "0 -30px", padding: "0 30px", background: `${palette.primary}${Math.round(hi * 40).toString(16).padStart(2, "0")}` }}>
                <span style={{ color: "rgba(255,255,255,0.3)", marginRight: size * 0.6 }}>{String(i + 1).padStart(2, " ")}</span>
                {colorize(line.slice(0, chars), palette)}
                {cursor && <span style={{ background: palette.primary, color: palette.primary }}>_</span>}
              </div>
            );
          })}
        </div>
      </GlassCard>
    </Stage>
  );
};

/** Very small, language-agnostic highlighter: strings, comments, keywords, numbers. */
function colorize(code: string, palette: Palette): React.ReactNode {
  const re = /("[^"]*"?|'[^']*'?|`[^`]*`?|\/\/.*$|#.*$|\b(?:const|let|var|function|return|await|async|new|class|public|private|static|void|var|using|import|from|export|if|else|for|while|def|true|false|null|None)\b|\b\d+(?:\.\d+)?\b)/g;
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of code.matchAll(re)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(code.slice(last, idx));
    const tok = m[0];
    const color = /^["'`]/.test(tok) ? "#a5d6ff" : /^(\/\/|#)/.test(tok) ? "#8b949e" : /^\d/.test(tok) ? "#79c0ff" : palette.primary;
    out.push(
      <span key={idx} style={{ color }}>
        {tok}
      </span>,
    );
    last = idx + tok.length;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}

export const StepsScene: React.FC<Props<"steps">> = ({ scene, palette, plan }) => {
  const frame = useCurrentFrame();
  const n = scene.steps.length;
  const spot = useSpotlight(plan, n);
  const lineProgress = interpolate(frame, [plan.items[0] ?? 0, (plan.items[n - 1] ?? 0) + 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <Stage>
      <Heading kicker="How it works" text={scene.heading} palette={palette} size={66} />
      <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 30, paddingLeft: 10 }}>
        <div
          style={{
            position: "absolute",
            left: 58,
            top: 50,
            width: 6,
            height: `calc(${lineProgress * 100}% - 100px)`,
            background: `linear-gradient(${palette.primary}, ${palette.secondary})`,
            borderRadius: 3,
            boxShadow: `0 0 20px ${palette.glow}`,
          }}
        />
        {scene.steps.map((s, i) => (
          <StepRow key={i} index={i} delay={plan.items[i] ?? 0} palette={palette} icon={s.icon} title={s.title} highlight={spotOf(spot, i)} />
        ))}
      </div>
    </Stage>
  );
};

const StepRow: React.FC<{
  index: number;
  delay: number;
  palette: Palette;
  icon: Extract<Scene, { type: "steps" }>["steps"][number]["icon"];
  title: string;
  highlight: number;
}> = ({ index, delay, palette, icon, title, highlight }) => {
  const p = useEnter(delay);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 30,
        opacity: Math.min(1, p * 1.5),
        transform: `translateX(${(1 - p) * 80 + highlight * 14}px) scale(${1 + 0.04 * highlight})`,
        transformOrigin: "left center",
      }}
    >
      <IconTile name={icon} size={104} palette={palette} progress={Math.min(1, p + highlight * 0.6)} />
      <div>
        <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 32, color: palette.primary, letterSpacing: 4 }}>STEP {index + 1}</div>
        <div
          style={{
            fontFamily: FONT,
            fontWeight: 800,
            fontSize: fitFontSize(title, { max: 52, min: 40, width: W - 144, maxLines: 2, em: 0.57 }),
            color: highlight > 0.5 ? palette.primary : "#fff",
            lineHeight: 1.1,
          }}
        >
          {title}
        </div>
      </div>
    </div>
  );
};

export const IconGridScene: React.FC<Props<"icon_grid">> = ({ scene, palette, plan }) => {
  const n = scene.items.length;
  const cols = n <= 4 ? 2 : 3;
  const spot = useSpotlight(plan, n);
  const colWidth = (W - 26 * (cols - 1)) / cols;
  return (
    <Stage>
      <Heading kicker="Features" text={scene.heading} palette={palette} size={66} />
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 26 }}>
        {scene.items.map((item, i) => (
          <GridItem
            key={i}
            delay={plan.items[i] ?? 0}
            palette={palette}
            icon={item.icon}
            label={item.label}
            cols={cols}
            labelWidth={colWidth - 36}
            highlight={spotOf(spot, i)}
          />
        ))}
      </div>
    </Stage>
  );
};

const GridItem: React.FC<{
  delay: number;
  palette: Palette;
  icon: Extract<Scene, { type: "icon_grid" }>["items"][number]["icon"];
  label: string;
  cols: number;
  labelWidth: number;
  highlight: number;
}> = ({ delay, palette, icon, label, cols, labelWidth, highlight }) => {
  const p = useEnter(delay, { damping: 11 });
  return (
    <GlassCard progress={p} palette={palette} highlight={highlight} style={{ padding: "32px 18px", display: "flex", flexDirection: "column", alignItems: "center", gap: 22 }}>
      <IconTile name={icon} size={cols === 2 ? 130 : 104} palette={palette} progress={p} />
      <div
        style={{
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: fitFontSize(label, { max: cols === 2 ? 46 : 38, min: 32, width: labelWidth, maxLines: 2, em: 0.57 }),
          color: "#fff",
          textAlign: "center",
          lineHeight: 1.1,
        }}
      >
        {label}
      </div>
    </GlassCard>
  );
};

/** Outro while the narrator speaks: takeaway, then the call to action. The final still is rendered by FinalCard. */
export const OutroScene: React.FC<Props<"outro">> = ({ scene, palette, plan }) => {
  const cta = useEnter(plan.items[0] ?? ENTER_FRAMES + 12, { damping: 9 });
  const pulse = useBeatPulse(plan);
  return (
    <Stage>
      <KineticText text={scene.headline} size={fitFontSize(scene.headline, { max: 96, min: 64, width: W, maxLines: 3, em: 0.62 })} highlight={palette.primary} />
      <div style={{ display: "flex", justifyContent: "center" }}>
        <div
          style={{
            padding: "30px 54px",
            borderRadius: 999,
            background: `linear-gradient(90deg, ${palette.primary}, ${palette.secondary})`,
            color: "#0b0b12",
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: 52,
            transform: `scale(${cta * (1 + 0.08 * pulse)})`,
            boxShadow: `0 0 ${50 * cta + 40 * pulse}px ${palette.glow}`,
          }}
        >
          {scene.cta}
        </div>
      </div>
    </Stage>
  );
};

export const SceneView: React.FC<{ scene: Scene; palette: Palette; plan: ScenePlan }> = ({ scene, palette, plan }) => {
  switch (scene.type) {
    case "hook":
      return <HookScene scene={scene} palette={palette} plan={plan} />;
    case "bullets":
      return <BulletsScene scene={scene} palette={palette} plan={plan} />;
    case "stat":
      return <StatScene scene={scene} palette={palette} plan={plan} />;
    case "bar_chart":
      return <BarChartScene scene={scene} palette={palette} plan={plan} />;
    case "comparison":
      return <ComparisonScene scene={scene} palette={palette} plan={plan} />;
    case "quote":
      return <QuoteScene scene={scene} palette={palette} plan={plan} />;
    case "code":
      return <CodeScene scene={scene} palette={palette} plan={plan} />;
    case "steps":
      return <StepsScene scene={scene} palette={palette} plan={plan} />;
    case "icon_grid":
      return <IconGridScene scene={scene} palette={palette} plan={plan} />;
    case "outro":
      return <OutroScene scene={scene} palette={palette} plan={plan} />;
  }
};
