import { ChevronDown, MousePointer2 } from "lucide-react";
import type React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { elementRows, type ScreenElement } from "../../src/storyboard/schema";
import { GlassCard, useEnter } from "../components/motion";
import { fitFontSize, fitMonoSize } from "../fit";
import { FONT, MONO, type Palette } from "../theme";
import { cuedElements, ENTER_FRAMES } from "../timing";
import { Heading, type Props, Stage, useBeatPulse, W } from "./shared";

/*
 * A product screen redrawn from a fixed set of parts (never the blog's own picture, see ADR-0018).
 * Only the parts that matter are shown, large enough for a phone. When the narrator names a part
 * it lights up while the rest dims: menus open, buttons are clicked, toggles switch, text is typed.
 */

/** Height of one row at full size, gap included, and the height left for all rows. */
const ROW = 94;
const ROWS_HEIGHT = 560;
const PAD = 32;
const SIDEBAR = 220;
const LINE = "rgba(255,255,255,0.16)";
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** How one element looks at this frame. */
interface Look {
  palette: Palette;
  /** Size factor: 1, or less when the screen is tall. */
  k: number;
  width: number;
  /** 0..1: how strongly this element is highlighted. */
  lit: number;
  /** Frames since the narrator named it (negative before); +Infinity when it has no cue. */
  since: number;
}

export const ScreenScene: React.FC<Props<"screen">> = ({ scene, palette, plan }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = useEnter(ENTER_FRAMES - 8);
  const pulse = useBeatPulse(plan);
  const cued = cuedElements(scene);
  const at = (f: number | undefined) => (f === undefined ? 0 : Math.min(1, spring({ frame: frame - f, fps, config: { damping: 15, stiffness: 170 } })));
  const anyLit = at(plan.items[0]);
  const rows = scene.elements.reduce((n, e) => n + elementRows(e), 0);
  const k = Math.min(1, ROWS_HEIGHT / (rows * ROW));
  const width = W - 2 * PAD - (scene.sidebar ? SIDEBAR : 0);
  return (
    <Stage>
      <Heading kicker="On screen" text={scene.heading} palette={palette} size={64} />
      <div>
        <GlassCard progress={enter} palette={palette} style={{ padding: 0, overflow: "hidden", background: "#14141d" }}>
          <div style={{ display: "flex", gap: 12, padding: "18px 26px", background: "rgba(255,255,255,0.06)", alignItems: "center" }}>
            {[0, 1, 2].map((i) => (
              <div key={i} style={{ width: 18, height: 18, borderRadius: 9, background: "rgba(255,255,255,0.25)" }} />
            ))}
            <div style={{ marginLeft: 14, fontFamily: FONT, fontWeight: 700, fontSize: 30, color: "rgba(255,255,255,0.7)" }}>{scene.app}</div>
          </div>
          <div style={{ display: "flex" }}>
            {scene.sidebar && <Sidebar items={scene.sidebar.items} active={scene.sidebar.active} opacity={1 - 0.45 * anyLit} />}
            <div style={{ flex: 1, minWidth: 0, padding: PAD, display: "flex", flexDirection: "column", gap: 16 * k }}>
              {scene.elements.map((e, i) => {
                const order = cued.indexOf(i);
                const cueFrame = order < 0 ? undefined : plan.items[order];
                // Lit from its own cue until the next one.
                const lit = order < 0 ? 0 : at(cueFrame) * (1 - at(plan.items[order + 1]));
                return (
                  <ElementEnter key={i} delay={ENTER_FRAMES - 4 + i * 3} style={{ opacity: 1 - 0.45 * anyLit * (1 - lit), transform: `scale(${1 + (0.02 + 0.025 * pulse) * lit})` }}>
                    <Element e={e} look={{ palette, k, width, lit, since: cueFrame === undefined ? Number.POSITIVE_INFINITY : frame - cueFrame }} />
                  </ElementEnter>
                );
              })}
            </div>
          </div>
        </GlassCard>
        <div style={{ marginTop: 16, textAlign: "center", fontFamily: FONT, fontWeight: 700, fontSize: 28, color: "rgba(255,255,255,0.55)", opacity: Math.min(1, enter) }}>Simplified view</div>
      </div>
    </Stage>
  );
};

const Sidebar: React.FC<{ items: string[]; active: string; opacity: number }> = ({ items, active, opacity }) => (
  <div style={{ width: SIDEBAR, boxSizing: "border-box", padding: "28px 14px", borderRight: `2px solid ${LINE}`, display: "flex", flexDirection: "column", gap: 10, opacity }}>
    {items.map((item) => (
      <div
        key={item}
        style={{
          padding: "12px 14px",
          borderRadius: 12,
          background: item === active ? "rgba(255,255,255,0.12)" : "transparent",
          fontFamily: FONT,
          fontWeight: 700,
          fontSize: fitFontSize(item, { max: 32, min: 26, width: SIDEBAR - 60, maxLines: 1 }),
          color: item === active ? "#fff" : "rgba(255,255,255,0.6)",
        }}
      >
        {item}
      </div>
    ))}
  </div>
);

const ElementEnter: React.FC<{ delay: number; style: React.CSSProperties; children: React.ReactNode }> = ({ delay, style, children }) => {
  const p = useEnter(delay);
  return (
    <div style={{ opacity: Math.min(1, p), transform: `translateY(${(1 - p) * 40}px)` }}>
      <div style={style}>{children}</div>
    </div>
  );
};

/** Frame around one element, with the accent border and glow when it is lit. */
const box = ({ palette, lit, k }: Look, style: React.CSSProperties = {}): React.CSSProperties => ({
  position: "relative",
  boxSizing: "border-box",
  minHeight: 78 * k,
  padding: `${14 * k}px ${26 * k}px`,
  display: "flex",
  alignItems: "center",
  borderRadius: 18,
  border: `3px solid ${lit > 0.05 ? palette.primary : LINE}`,
  boxShadow: lit > 0.05 ? `0 0 ${44 * lit}px ${palette.glow}` : "none",
  fontFamily: FONT,
  fontWeight: 700,
  color: "#fff",
  ...style,
});

const Element: React.FC<{ e: ScreenElement; look: Look }> = ({ e, look }) => {
  const { palette, k, width, since, lit } = look;
  const size = (text: string, max: number, w = width - 60, maxLines = 1) => fitFontSize(text, { max: max * k, min: 28, width: w, maxLines });
  /** 0 before the cue, 1 after it (and always 1 without a cue). */
  const done = interpolate(since, [0, 6], [0, 1], clamp);
  switch (e.type) {
    case "label":
      return <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: size(e.text, 36), color: lit > 0.05 ? palette.primary : "rgba(255,255,255,0.75)" }}>{e.text}</div>;
    case "input":
      return <div style={box(look, { background: "rgba(0,0,0,0.35)", fontSize: size(e.text, 36), color: lit > 0.05 ? "#fff" : "rgba(255,255,255,0.6)" })}>{e.text}</div>;
    case "button": {
      const pressed = e.cue !== null && done > 0.5;
      return (
        <div style={{ display: "flex" }}>
          <div style={box(look, { fontSize: size(e.text, 38), padding: `${14 * k}px ${44 * k}px`, background: pressed ? palette.primary : "rgba(255,255,255,0.12)", color: pressed ? "#0b0b12" : "#fff" })}>
            {e.text}
            <Cursor look={look} />
          </div>
        </div>
      );
    }
    case "menu":
      return <Menu e={e} look={look} size={size} />;
    case "toggle": {
      const on = e.on ? done : 1 - done;
      return (
        <div style={box(look, { justifyContent: "space-between", fontSize: size(e.text, 36, width - 190) })}>
          {e.text}
          <div style={{ position: "relative", width: 92 * k, height: 50 * k, borderRadius: 25, background: on > 0.5 ? palette.primary : "rgba(255,255,255,0.22)", flexShrink: 0 }}>
            <div style={{ position: "absolute", top: 5 * k, left: (5 + 42 * on) * k, width: 40 * k, height: 40 * k, borderRadius: 20, background: "#fff" }} />
            <Cursor look={look} />
          </div>
        </div>
      );
    }
    case "tabs":
      return (
        <div style={{ display: "flex", borderBottom: `3px solid ${LINE}` }}>
          {e.items.map((t) => {
            const active = t === e.active && done > 0.5;
            return (
              <div
                key={t}
                style={{
                  position: "relative",
                  flex: 1,
                  height: 74 * k,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: -3,
                  borderBottom: `5px solid ${active ? palette.primary : "transparent"}`,
                  fontFamily: FONT,
                  fontWeight: 700,
                  fontSize: size(t, 34, width / e.items.length - 20),
                  color: active ? "#fff" : "rgba(255,255,255,0.6)",
                }}
              >
                {t}
                {t === e.active && <Cursor look={look} />}
              </div>
            );
          })}
        </div>
      );
    case "row":
      return (
        <div style={box(look, { justifyContent: "space-between", gap: 20, background: "rgba(255,255,255,0.05)" })}>
          <span style={{ fontSize: size(e.text, 36, width - 60 - (e.detail ? 200 : 0)) }}>{e.text}</span>
          {e.detail && <span style={{ fontSize: 30, color: palette.primary, whiteSpace: "nowrap" }}>{e.detail}</span>}
        </div>
      );
    case "message": {
      // A message with a cue is the answer the narrator announces: it is typed from that word on.
      const shown = e.cue ? Math.floor(interpolate(since, [0, 24], [0, e.text.length], clamp)) : e.text.length;
      const ai = e.from === "ai";
      const bubble = width * 0.88;
      return (
        <div style={{ display: "flex", justifyContent: ai ? "flex-start" : "flex-end" }}>
          <div
            style={box(look, {
              display: "block",
              width: e.text.length > 26 ? bubble : undefined,
              background: ai ? "rgba(255,255,255,0.08)" : `${palette.primary}33`,
              fontSize: size(e.text, 34, bubble - 60, 3),
              lineHeight: 1.3,
              opacity: e.cue ? interpolate(since, [-4, 2], [0.25, 1], clamp) : 1,
            })}
          >
            {e.text.slice(0, shown)}
            {/* Keeps the bubble at its final size while it is typed. */}
            <span style={{ opacity: 0 }}>{e.text.slice(shown)}</span>
          </div>
        </div>
      );
    }
    case "terminal": {
      const total = e.lines.reduce((n, l) => n + l.length, 0);
      const typed = e.cue ? Math.floor(interpolate(since, [0, 30], [0, total], clamp)) : total;
      return (
        <div style={box(look, { display: "block", background: "#05050a", fontFamily: MONO, fontWeight: 500, fontSize: fitMonoSize(e.lines, { max: 36 * k, min: 26, width: width - 60 }), lineHeight: 1.6 })}>
          {e.lines.map((l, i) => {
            const before = e.lines.slice(0, i).reduce((n, x) => n + x.length, 0);
            return (
              <div key={i} style={{ whiteSpace: "pre", minHeight: "1.6em", color: /^[$>]/.test(l) ? "#fff" : "rgba(255,255,255,0.65)" }}>
                {l.slice(0, Math.max(0, typed - before))}
              </div>
            );
          })}
        </div>
      );
    }
  }
};

/** Closed until just before its cue, then it drops open and the pick lights up on the spoken word. */
const Menu: React.FC<{ e: Extract<ScreenElement, { type: "menu" }>; look: Look; size: (text: string, max: number, w?: number) => number }> = ({ e, look, size }) => {
  const { palette, k, width, since, lit } = look;
  const open = interpolate(since, [-14, -4], [0, 1], clamp);
  const picked = since >= 0;
  const row = 70 * k;
  const listWidth = width * 0.82;
  return (
    <div>
      <div style={{ display: "flex" }}>
        <div style={box({ ...look, lit: 0 }, { gap: 14, background: "rgba(255,255,255,0.12)", fontSize: size(e.text, 36, width - 120) })}>
          {e.text}
          <ChevronDown size={34 * k} color="rgba(255,255,255,0.7)" strokeWidth={3} style={{ transform: `rotate(${e.cue ? 180 * open : 0}deg)` }} />
        </div>
      </div>
      {e.cue && (
        <div style={{ height: (row * e.options.length + 24) * open, marginTop: 10 * open, width: listWidth }}>
          <div style={{ boxSizing: "border-box", border: `2px solid ${LINE}`, borderRadius: 18, background: "#1e1e2a", padding: 10, opacity: open, transform: `scaleY(${open})`, transformOrigin: "top" }}>
            {e.options.map((o) => {
              const on = picked && o === e.pick;
              return (
                <div
                  key={o}
                  style={{
                    position: "relative",
                    height: row,
                    boxSizing: "border-box",
                    padding: "0 22px",
                    display: "flex",
                    alignItems: "center",
                    borderRadius: 12,
                    border: `3px solid ${on ? palette.primary : "transparent"}`,
                    background: on ? `${palette.primary}33` : "transparent",
                    boxShadow: on ? `0 0 ${40 * lit}px ${palette.glow}` : "none",
                    fontFamily: FONT,
                    fontWeight: 700,
                    fontSize: size(o, 36, listWidth - 90),
                    color: on ? "#fff" : "rgba(255,255,255,0.7)",
                  }}
                >
                  {o}
                  {o === e.pick && <Cursor look={look} />}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

/** Flies in to the part's lower right corner and clicks on the cue word. */
const Cursor: React.FC<{ look: Look }> = ({ look: { since, lit, palette } }) => {
  if (!Number.isFinite(since) || since < -16) return null;
  const p = interpolate(since, [-16, -1], [0, 1], clamp);
  const away = (1 - p) ** 3;
  const ring = interpolate(since, [0, 14], [0, 1], clamp);
  return (
    <div style={{ position: "absolute", right: -8, bottom: -46, zIndex: 2, opacity: since < 0 ? p : Math.max(lit, 1 - since / 4), transform: `translate(${away * 200}px, ${away * 240}px)` }}>
      <div style={{ position: "absolute", left: -34, top: -34, width: 76, height: 76, borderRadius: 38, border: `4px solid ${palette.primary}`, opacity: since < 0 ? 0 : 1 - ring, transform: `scale(${0.3 + ring})` }} />
      <MousePointer2 size={58} color="#0b0b12" fill="#fff" strokeWidth={1.6} />
    </div>
  );
};
