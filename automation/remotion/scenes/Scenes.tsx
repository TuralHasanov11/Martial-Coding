import type React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import type { Scene } from "../../src/storyboard/schema";
import { GlassCard, IconTile, Kicker, KineticText, formatNumber, useEnter } from "../components/motion";
import { COUNT_FRAMES, ENTER_FRAMES, itemCount, itemFrame } from "../timing";
import { FONT, MONO, type Palette, SAFE } from "../theme";

type Props<T extends Scene["type"]> = { scene: Extract<Scene, { type: T }>; palette: Palette; duration: number };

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
      <KineticText text={text} size={size} align="left" />
    </div>
  );
};

export const HookScene: React.FC<Props<"hook">> = ({ scene, palette }) => {
  const frame = useCurrentFrame();
  const icon = useEnter(4, { damping: 9 });
  const sub = useEnter(ENTER_FRAMES + 10);
  const shake = frame < 8 ? Math.sin(frame * 3) * (8 - frame) * 2 : 0;
  return (
    <Stage>
      <div style={{ display: "flex", justifyContent: "center", transform: `translateX(${shake}px)` }}>
        <IconTile name={scene.icon} size={220} palette={palette} progress={icon} />
      </div>
      <KineticText text={scene.headline} size={112} highlight={palette.primary} stagger={4} />
      {scene.subline && (
        <div
          style={{
            fontFamily: FONT,
            fontWeight: 700,
            fontSize: 46,
            color: "rgba(255,255,255,0.82)",
            textAlign: "center",
            opacity: sub,
            transform: `translateY(${(1 - sub) * 30}px)`,
          }}
        >
          {scene.subline}
        </div>
      )}
    </Stage>
  );
};

export const BulletsScene: React.FC<Props<"bullets">> = ({ scene, palette, duration }) => {
  const n = itemCount(scene);
  return (
    <Stage>
      <Heading kicker="Highlights" text={scene.heading} palette={palette} />
      <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
        {scene.items.map((item, i) => (
          <BulletRow key={i} delay={itemFrame(i, n, duration)} palette={palette} icon={item.icon} text={item.text} />
        ))}
      </div>
    </Stage>
  );
};

const BulletRow: React.FC<{ delay: number; palette: Palette; icon: Extract<Scene, { type: "bullets" }>["items"][number]["icon"]; text: string }> = ({
  delay,
  palette,
  icon,
  text,
}) => {
  const p = useEnter(delay);
  return (
    <GlassCard progress={p} palette={palette} from="left" style={{ padding: "26px 30px", display: "flex", alignItems: "center", gap: 30 }}>
      <IconTile name={icon} size={96} palette={palette} progress={p} />
      <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 50, color: "#fff", lineHeight: 1.12 }}>{text}</div>
    </GlassCard>
  );
};

export const StatScene: React.FC<Props<"stat">> = ({ scene, palette }) => {
  const frame = useCurrentFrame();
  const enter = useEnter(ENTER_FRAMES);
  const count = interpolate(frame, [ENTER_FRAMES, ENTER_FRAMES + COUNT_FRAMES], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const eased = 1 - (1 - count) ** 3;
  const landed = useEnter(ENTER_FRAMES + COUNT_FRAMES, { damping: 8, stiffness: 200 });
  const value = formatNumber(scene.value * eased, scene.decimals);
  const ring = 2 * Math.PI * 300;
  return (
    <Stage>
      <div style={{ position: "relative", height: 680, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <svg width={700} height={700} style={{ position: "absolute", transform: `rotate(-90deg) scale(${0.8 + 0.2 * enter})`, opacity: enter }}>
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
              fontSize: 170,
              color: "#fff",
              letterSpacing: -6,
              transform: `scale(${1 + (1 - landed) * 0.15 * (count >= 1 ? 1 : 0)})`,
              textShadow: `0 0 50px ${palette.glow}`,
              whiteSpace: "nowrap",
            }}
          >
            {scene.prefix ?? ""}
            {value}
            <span style={{ color: palette.primary }}>{scene.suffix ?? ""}</span>
          </div>
        </div>
      </div>
      <KineticText text={scene.label} size={58} weight={800} delay={ENTER_FRAMES + 8} />
    </Stage>
  );
};

export const BarChartScene: React.FC<Props<"bar_chart">> = ({ scene, palette, duration }) => {
  const frame = useCurrentFrame();
  const n = scene.bars.length;
  const max = Math.max(...scene.bars.map((b) => b.value), 1e-9);
  return (
    <Stage>
      <Heading kicker="By the numbers" text={scene.heading} palette={palette} size={66} />
      <div style={{ display: "flex", flexDirection: "column", gap: 24, perspective: 1600 }}>
        {scene.bars.map((bar, i) => {
          const delay = itemFrame(i, n, duration);
          const grow = interpolate(frame, [delay, delay + 22], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          const eased = 1 - (1 - grow) ** 3;
          const pct = (bar.value / max) * eased;
          const color = bar.highlight ? palette.primary : "rgba(255,255,255,0.35)";
          return (
            <div key={i} style={{ opacity: Math.min(1, grow * 3), transform: `rotateX(${(1 - eased) * 40}deg)` }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontFamily: FONT, fontWeight: 800, fontSize: 38, color: "#fff", marginBottom: 10 }}>
                <span style={{ color: bar.highlight ? palette.primary : "rgba(255,255,255,0.85)" }}>{bar.label}</span>
                <span>
                  {formatNumber(bar.value * eased, Number.isInteger(bar.value) ? 0 : 1)}
                  {scene.unit ?? ""}
                </span>
              </div>
              <div style={{ height: 46, borderRadius: 14, background: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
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
      {scene.note && (
        <div style={{ fontFamily: FONT, fontWeight: 500, fontSize: 30, color: "rgba(255,255,255,0.55)" }}>{scene.note}</div>
      )}
    </Stage>
  );
};

export const ComparisonScene: React.FC<Props<"comparison">> = ({ scene, palette, duration }) => {
  const n = itemCount(scene);
  const left = useEnter(itemFrame(0, n, duration));
  const right = useEnter(itemFrame(1, n, duration));
  const vs = useEnter(itemFrame(1, n, duration) + 4, { damping: 8 });
  let k = 2;
  const column = (side: "left" | "right", data: { title: string; points: string[] }, p: number, accent: string) => (
    <GlassCard progress={p} palette={palette} from={side} style={{ flex: 1, padding: "34px 28px", display: "flex", flexDirection: "column", gap: 22 }}>
      <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 48, color: accent, lineHeight: 1.05 }}>{data.title}</div>
      {data.points.map((pt) => {
        const idx = k++;
        return <Point key={idx} text={pt} delay={itemFrame(idx, n, duration)} />;
      })}
    </GlassCard>
  );
  return (
    <Stage>
      <Heading kicker="Comparison" text={scene.heading} palette={palette} size={66} />
      <div style={{ position: "relative", display: "flex", gap: 28 }}>
        {column("left", scene.left, left, palette.secondary)}
        {column("right", scene.right, right, palette.primary)}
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

const Point: React.FC<{ text: string; delay: number }> = ({ text, delay }) => {
  const p = useEnter(delay);
  return (
    <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: 36, color: "rgba(255,255,255,0.9)", lineHeight: 1.2, opacity: p, transform: `translateY(${(1 - p) * 20}px)` }}>
      • {text}
    </div>
  );
};

export const QuoteScene: React.FC<Props<"quote">> = ({ scene, palette }) => {
  const p = useEnter(ENTER_FRAMES);
  const mark = useEnter(2, { damping: 9 });
  return (
    <Stage>
      <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 260, lineHeight: 0.6, color: palette.primary, opacity: mark, transform: `scale(${mark})`, textShadow: `0 0 60px ${palette.glow}` }}>
        “
      </div>
      <GlassCard progress={p} palette={palette} style={{ padding: "44px 40px" }}>
        <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 56, color: "#fff", lineHeight: 1.18 }}>{scene.text}</div>
        <div style={{ marginTop: 28, fontFamily: FONT, fontWeight: 700, fontSize: 34, color: palette.primary }}>— {scene.attribution}</div>
      </GlassCard>
    </Stage>
  );
};

export const CodeScene: React.FC<Props<"code">> = ({ scene, palette, duration }) => {
  const frame = useCurrentFrame();
  const lines = scene.code.split("\n");
  const n = lines.length;
  const p = useEnter(ENTER_FRAMES - 6);
  return (
    <Stage>
      <Heading kicker="Code" text={scene.heading} palette={palette} size={64} />
      <GlassCard progress={p} palette={palette} style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ display: "flex", gap: 12, padding: "20px 26px", background: "rgba(255,255,255,0.05)", alignItems: "center" }}>
          {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
            <div key={c} style={{ width: 20, height: 20, borderRadius: 10, background: c }} />
          ))}
          <div style={{ marginLeft: 16, fontFamily: MONO, fontSize: 26, color: "rgba(255,255,255,0.55)" }}>{scene.language}</div>
        </div>
        <div style={{ padding: "26px 30px", fontFamily: MONO, fontSize: 34, lineHeight: 1.5, color: "#e6edf3" }}>
          {lines.map((line, i) => {
            const start = itemFrame(i, n, duration);
            const chars = Math.floor(interpolate(frame, [start, start + 10], [0, line.length], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
            const cursor = frame >= start && chars < line.length;
            return (
              <div key={i} style={{ whiteSpace: "pre", minHeight: 51 }}>
                <span style={{ color: "rgba(255,255,255,0.3)", marginRight: 22 }}>{String(i + 1).padStart(2, " ")}</span>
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

export const StepsScene: React.FC<Props<"steps">> = ({ scene, palette, duration }) => {
  const frame = useCurrentFrame();
  const n = scene.steps.length;
  const lineProgress = interpolate(frame, [itemFrame(0, n, duration), itemFrame(n - 1, n, duration) + 10], [0, 1], {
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
          <StepRow key={i} index={i} delay={itemFrame(i, n, duration)} palette={palette} icon={s.icon} title={s.title} />
        ))}
      </div>
    </Stage>
  );
};

const StepRow: React.FC<{ index: number; delay: number; palette: Palette; icon: Extract<Scene, { type: "steps" }>["steps"][number]["icon"]; title: string }> = ({
  index,
  delay,
  palette,
  icon,
  title,
}) => {
  const p = useEnter(delay);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 30, opacity: Math.min(1, p * 1.5), transform: `translateX(${(1 - p) * 80}px)` }}>
      <IconTile name={icon} size={104} palette={palette} progress={p} />
      <div>
        <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 28, color: palette.primary, letterSpacing: 4 }}>ADIM {index + 1}</div>
        <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 50, color: "#fff", lineHeight: 1.1 }}>{title}</div>
      </div>
    </div>
  );
};

export const IconGridScene: React.FC<Props<"icon_grid">> = ({ scene, palette, duration }) => {
  const n = scene.items.length;
  const cols = n <= 4 ? 2 : 3;
  return (
    <Stage>
      <Heading kicker="Features" text={scene.heading} palette={palette} size={66} />
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 26 }}>
        {scene.items.map((item, i) => (
          <GridItem key={i} delay={itemFrame(i, n, duration)} palette={palette} icon={item.icon} label={item.label} cols={cols} />
        ))}
      </div>
    </Stage>
  );
};

const GridItem: React.FC<{ delay: number; palette: Palette; icon: Extract<Scene, { type: "icon_grid" }>["items"][number]["icon"]; label: string; cols: number }> = ({
  delay,
  palette,
  icon,
  label,
  cols,
}) => {
  const p = useEnter(delay, { damping: 11 });
  return (
    <GlassCard progress={p} palette={palette} style={{ padding: "32px 18px", display: "flex", flexDirection: "column", alignItems: "center", gap: 22 }}>
      <IconTile name={icon} size={cols === 2 ? 130 : 104} palette={palette} progress={p} />
      <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: cols === 2 ? 40 : 32, color: "#fff", textAlign: "center", lineHeight: 1.1 }}>{label}</div>
    </GlassCard>
  );
};

export const OutroScene: React.FC<Props<"outro">> = ({ scene, palette }) => {
  const frame = useCurrentFrame();
  const cta = useEnter(ENTER_FRAMES + 12, { damping: 9 });
  const glow = 0.6 + 0.4 * Math.sin(frame / 6);
  return (
    <Stage>
      <KineticText text={scene.headline} size={92} highlight={palette.primary} />
      <div style={{ display: "flex", justifyContent: "center" }}>
        <div
          style={{
            padding: "30px 54px",
            borderRadius: 999,
            background: `linear-gradient(90deg, ${palette.primary}, ${palette.secondary})`,
            color: "#0b0b12",
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: 50,
            transform: `scale(${cta})`,
            boxShadow: `0 0 ${60 * glow}px ${palette.glow}`,
          }}
        >
          {scene.cta}
        </div>
      </div>
      <div style={{ textAlign: "center", fontFamily: FONT, fontWeight: 800, fontSize: 44, letterSpacing: 8, color: "rgba(255,255,255,0.8)", opacity: cta }}>
        MARTIAL CODING
      </div>
    </Stage>
  );
};

export const SceneView: React.FC<{ scene: Scene; palette: Palette; duration: number }> = ({ scene, palette, duration }) => {
  switch (scene.type) {
    case "hook":
      return <HookScene scene={scene} palette={palette} duration={duration} />;
    case "bullets":
      return <BulletsScene scene={scene} palette={palette} duration={duration} />;
    case "stat":
      return <StatScene scene={scene} palette={palette} duration={duration} />;
    case "bar_chart":
      return <BarChartScene scene={scene} palette={palette} duration={duration} />;
    case "comparison":
      return <ComparisonScene scene={scene} palette={palette} duration={duration} />;
    case "quote":
      return <QuoteScene scene={scene} palette={palette} duration={duration} />;
    case "code":
      return <CodeScene scene={scene} palette={palette} duration={duration} />;
    case "steps":
      return <StepsScene scene={scene} palette={palette} duration={duration} />;
    case "icon_grid":
      return <IconGridScene scene={scene} palette={palette} duration={duration} />;
    case "outro":
      return <OutroScene scene={scene} palette={palette} duration={duration} />;
  }
};
