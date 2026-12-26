import type React from "react";
import { useMemo } from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { GlassCard, useEnter } from "../components/motion";
import { fitMonoSize } from "../fit";
import { type CodeToken, EDITOR, highlightCode, indentUnit, normalizeCode, sliceTokens, tabName } from "../highlight";
import { FONT, MONO, type Palette } from "../theme";
import { ENTER_FRAMES } from "../timing";
import { Heading, type Props, Stage, spotOf, useSpotlight, W } from "./shared";

/** JetBrains Mono advances 0.6 em per character. */
const CHAR_EM = 0.6;
/** Characters reserved for the line-number gutter. */
const GUTTER_CHARS = 4;
const PAD_X = 22;

/**
 * Code as it looks in VS Code: Dark+ colours from the real grammar, an editor tab,
 * line numbers, indent guides, the current-line highlight and a typing cursor.
 */
export const CodeScene: React.FC<Props<"code">> = ({ scene, palette, plan }) => {
  const frame = useCurrentFrame();
  const { lines, tokens, unit } = useMemo(() => {
    const lines = normalizeCode(scene.code).split("\n");
    return { lines, tokens: highlightCode(scene.code, scene.language), unit: indentUnit(lines) };
  }, [scene.code, scene.language]);
  const p = useEnter(ENTER_FRAMES - 6);
  const spot = useSpotlight(plan, lines.length);
  const size = fitMonoSize(lines.map((l) => `${" ".repeat(GUTTER_CHARS)}${l}`), { max: 40, min: 26, width: W - 2 * PAD_X - 20 });
  const charW = size * CHAR_EM;
  const lineH = Math.round(size * 1.55);

  return (
    <Stage>
      <Heading kicker="Code" text={scene.heading} palette={palette} size={64} />
      <GlassCard progress={p} palette={palette} style={{ padding: 0, overflow: "hidden", background: EDITOR.background, borderRadius: 22 }}>
        <EditorTab name={tabName(scene.language)} palette={palette} />
        <div style={{ padding: "22px 0 26px", fontFamily: MONO, fontVariantLigatures: "none", fontWeight: 500, fontSize: size, lineHeight: `${lineH}px`, color: EDITOR.text }}>
          {lines.map((line, i) => {
            const start = plan.items[i] ?? 0;
            const chars = Math.floor(interpolate(frame, [start, start + 10], [0, line.length], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
            const typing = frame >= start && chars < line.length;
            const hi = spotOf(spot, i);
            const levels = Math.floor((line.match(/^ */)![0].length) / unit);
            return (
              <div
                key={i}
                style={{
                  position: "relative",
                  display: "flex",
                  height: lineH,
                  padding: `0 ${PAD_X}px`,
                  whiteSpace: "pre",
                  background: hi > 0.01 ? `rgba(255,255,255,${0.04 * hi})` : "transparent",
                  boxShadow: hi > 0.01 ? `inset 0 0 0 2px rgba(255,255,255,${0.07 * hi}), inset 5px 0 0 ${palette.primary}` : "none",
                }}
              >
                <span style={{ width: charW * GUTTER_CHARS, flexShrink: 0, textAlign: "right", paddingRight: charW * 1.4, boxSizing: "border-box", color: hi > 0.5 ? EDITOR.activeLineNumber : EDITOR.lineNumber }}>
                  {i + 1}
                </span>
                <span style={{ position: "relative" }}>
                  {Array.from({ length: chars > 0 ? levels : 0 }, (_, l) => (
                    <span key={l} style={{ position: "absolute", left: l * unit * charW, top: 0, bottom: 0, width: 2, background: EDITOR.indentGuide }} />
                  ))}
                  <Tokens tokens={sliceTokens(tokens[i] ?? [], chars)} />
                  {typing && <span style={{ display: "inline-block", width: 3, height: size * 1.15, marginLeft: 1, verticalAlign: "middle", background: EDITOR.cursor }} />}
                </span>
              </div>
            );
          })}
        </div>
      </GlassCard>
    </Stage>
  );
};

const Tokens: React.FC<{ tokens: CodeToken[] }> = ({ tokens }) => (
  <>
    {tokens.map((t, i) => (
      <span key={i} style={{ color: t.color, fontStyle: t.italic ? "italic" : "normal", fontWeight: t.bold ? 700 : 500 }}>
        {t.text}
      </span>
    ))}
  </>
);

/** The open file's tab, VS Code style: accent line on top, file name, close mark. */
const EditorTab: React.FC<{ name: string; palette: Palette }> = ({ name, palette }) => (
  <div style={{ display: "flex", background: EDITOR.tabStrip, borderBottom: `1px solid ${EDITOR.tabBorder}` }}>
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "16px 30px 18px",
        background: EDITOR.background,
        borderTop: `3px solid ${palette.primary}`,
        fontFamily: FONT,
        fontWeight: 500,
        fontSize: 28,
        color: "#ffffff",
      }}
    >
      <FileBadge name={name} />
      {name}
      <span style={{ marginLeft: 10, color: "rgba(255,255,255,0.45)", fontSize: 26 }}>×</span>
    </div>
  </div>
);

/** Small coloured file-type mark, like VS Code's file icons. */
const FileBadge: React.FC<{ name: string }> = ({ name }) => {
  const ext = name.split(".").pop() ?? "";
  const [label, color] = BADGES[ext] ?? [ext.slice(0, 2).toUpperCase(), "#8a8a8a"];
  return <span style={{ fontFamily: MONO, fontWeight: 700, fontSize: 22, color, letterSpacing: -1 }}>{label}</span>;
};

const BADGES: Record<string, [string, string]> = {
  cs: ["C#", "#a179dc"],
  fs: ["F#", "#378bba"],
  razor: ["@", "#a179dc"],
  ts: ["TS", "#3178c6"],
  tsx: ["TSX", "#3178c6"],
  js: ["JS", "#f1dd35"],
  py: ["PY", "#3572a5"],
  sh: ["$_", "#89e051"],
  ps1: [">_", "#3e8bd5"],
  json: ["{}", "#cbcb41"],
  yaml: ["Y", "#cb171e"],
  java: ["J", "#e76f00"],
  kt: ["K", "#a97bff"],
  go: ["GO", "#00add8"],
  rs: ["RS", "#dea584"],
  sql: ["DB", "#e38c00"],
  html: ["<>", "#e44d26"],
  xml: ["<>", "#e37933"],
  css: ["#", "#563d7c"],
  txt: ["≡", "#8a8a8a"],
};
