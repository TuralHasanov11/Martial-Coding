import type React from "react";
import { useMemo } from "react";
import { AbsoluteFill, Audio, Freeze, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Background2D, Background3D } from "./components/Background3D";
import { Captions } from "./components/Captions";
import { IconTile } from "./components/motion";
import type { VideoProps } from "./props";
import { SceneView } from "./scenes/Scenes";
import { FONT, PALETTES, type Palette, SAFE } from "./theme";
import { fitFontSize } from "./fit";
import { HOLD_ENTER_FRAMES, SFX_VOLUME, TRANSITION_FRAMES, holdFrames, planScenes } from "./timing";

export const MartialShort: React.FC<VideoProps> = ({ storyboard, timeline, narrationFile, sfxFile, enable3d }) => {
  const frame = useCurrentFrame();
  const palette = PALETTES[storyboard.accent];
  const starts = timeline.scenes.map((s) => s.startFrame);
  const plans = useMemo(() => planScenes(storyboard.scenes, timeline), [storyboard, timeline]);
  // The last HOLD_SECONDS are a still, thumbnail-grade frame: everything ambient freezes.
  const holdStart = timeline.totalFrames - holdFrames(timeline.fps);
  const holding = frame >= holdStart;
  return (
    <AbsoluteFill lang="en" style={{ background: `linear-gradient(180deg, ${palette.bgTop}, ${palette.bgBottom})`, overflow: "hidden" }}>
      <Freeze frame={holdStart} active={holding}>
        {enable3d ? <Background3D palette={palette} sceneStarts={starts} /> : <Background2D palette={palette} />}
        <Vignette />
        <GridFloor color={palette.primary} />
      </Freeze>
      <ContentScrim />
      {storyboard.scenes.map((scene, i) => {
        const t = timeline.scenes[i];
        const plan = plans[i];
        if (!t || !plan) return null;
        const isLast = i === storyboard.scenes.length - 1;
        return (
          <Sequence key={i} from={t.startFrame} durationInFrames={isLast ? plan.visibleFrames + TRANSITION_FRAMES : t.durationFrames + TRANSITION_FRAMES} layout="none">
            <SceneTransition duration={plan.visibleFrames} isLast={false}>
              <SceneView scene={scene} palette={palette} plan={plan} />
            </SceneTransition>
          </Sequence>
        );
      })}
      <Sequence from={holdStart} layout="none">
        <FinalCard storyboard={storyboard} palette={palette} />
      </Sequence>
      {!holding && <Captions words={timeline.words} palette={palette} />}
      <BrandBug color={palette.primary} />
      <ProgressBar color={palette.primary} total={holdStart} />
      {narrationFile && <Audio src={staticFile(narrationFile)} startFrom={0} volume={1} />}
      {sfxFile && <Audio src={staticFile(sfxFile)} volume={SFX_VOLUME} />}
    </AbsoluteFill>
  );
};

/**
 * The final frame, also used as the thumbnail. Shorts loop and pause on it, so on its
 * own it names the topic (dominant text), shows a visual anchor (the hook icon), the
 * outcome (outro takeaway), the brand, and a smaller call to action. It settles within
 * HOLD_ENTER_FRAMES and then stays perfectly still.
 */
const FinalCard: React.FC<{ storyboard: VideoProps["storyboard"]; palette: Palette; settled?: boolean }> = ({ storyboard, palette, settled = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = settled ? 1 : Math.min(1, spring({ frame, fps, durationInFrames: HOLD_ENTER_FRAMES, config: { damping: 200 } }));
  const hook = storyboard.scenes[0];
  const outro = storyboard.scenes.at(-1);
  const topic = storyboard.thumbnail_text.toLocaleUpperCase("en-US");
  const width = SAFE.right - SAFE.left;
  return (
    <AbsoluteFill style={{ opacity: p }}>
      <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 38%, ${palette.primary}44, transparent 60%)` }} />
      <div
        style={{
          position: "absolute",
          left: SAFE.left,
          right: 1080 - SAFE.right,
          top: SAFE.top + 40,
          height: 1040,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 48,
          transform: `scale(${0.94 + 0.06 * p})`,
        }}
      >
        {hook?.type === "hook" && <IconTile name={hook.icon} size={230} palette={palette} progress={1} />}
        <div
          style={{
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: fitFontSize(topic, { max: 150, min: 110, width, maxLines: 3, em: 0.64 }),
            lineHeight: 1.0,
            letterSpacing: -3,
            textAlign: "center",
            color: "#fff",
            textShadow: `0 0 50px ${palette.glow}, 0 8px 30px rgba(0,0,0,0.6)`,
          }}
        >
          {topic}
        </div>
        {outro?.type === "outro" && (
          <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: fitFontSize(outro.headline, { max: 54, min: 42, width, maxLines: 2, em: 0.55 }), color: palette.primary, textAlign: "center" }}>
            {outro.headline}
          </div>
        )}
        {outro?.type === "outro" && (
          <div
            style={{
              padding: "20px 42px",
              borderRadius: 999,
              border: `3px solid ${palette.primary}`,
              color: "#fff",
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: 44,
            }}
          >
            {outro.cta}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};

/**
 * Each scene zooms/blurs in, and in its last TRANSITION_FRAMES it pushes back
 * into depth while the next scene arrives on top: a 3D "dolly" cut.
 */
const SceneTransition: React.FC<{ duration: number; isLast: boolean; children: React.ReactNode }> = ({ duration, isLast, children }) => {
  const frame = useCurrentFrame();
  const inP = interpolate(frame, [0, TRANSITION_FRAMES], [0, 1], { extrapolateRight: "clamp" });
  const outP = isLast ? 0 : interpolate(frame, [duration - 2, duration + TRANSITION_FRAMES], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const easeIn = 1 - (1 - inP) ** 3;
  const scale = interpolate(easeIn, [0, 1], [1.18, 1]) * interpolate(outP, [0, 1], [1, 0.72]);
  const blur = (1 - easeIn) * 18 + outP * 16;
  const opacity = Math.min(easeIn * 1.4, 1 - outP);
  const rotate = outP * -12;
  return (
    <AbsoluteFill style={{ perspective: 1600 }}>
      <AbsoluteFill style={{ transform: `scale(${scale}) rotateX(${rotate}deg) translateZ(${-outP * 200}px)`, filter: `blur(${blur}px)`, opacity }}>
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** Soft darkening behind the content column so text always reads over the 3D layer. */
const ContentScrim: React.FC = () => (
  <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0) 8%, rgba(0,0,0,0.38) 22%, rgba(0,0,0,0.38) 62%, rgba(0,0,0,0) 80%)" }} />
);

const Vignette: React.FC = () => (
  <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 40%, transparent 35%, rgba(0,0,0,0.75) 100%)" }} />
);

/** Retro perspective grid at the bottom of the frame, slowly scrolling. */
const GridFloor: React.FC<{ color: string }> = ({ color }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ position: "absolute", left: -400, right: -400, bottom: -200, height: 900, perspective: 600, opacity: 0.35 }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: "rotateX(72deg)",
          backgroundImage: `linear-gradient(${color}55 2px, transparent 2px), linear-gradient(90deg, ${color}55 2px, transparent 2px)`,
          backgroundSize: "90px 90px",
          backgroundPosition: `0 ${(frame * 2) % 90}px`,
          maskImage: "linear-gradient(transparent, black 60%)",
        }}
      />
    </div>
  );
};

/** Channel mark, top-left: big enough (>= 40 px) that a screenshot of any frame traces back to the channel. */
const BrandBug: React.FC<{ color: string }> = ({ color }) => (
  <div
    style={{
      position: "absolute",
      top: 108,
      left: SAFE.left,
      display: "flex",
      alignItems: "center",
      gap: 16,
      fontFamily: FONT,
      fontWeight: 900,
      fontSize: 36,
      letterSpacing: 5,
      color: "rgba(255,255,255,0.9)",
    }}
  >
    <div style={{ width: 22, height: 22, borderRadius: 11, background: color, boxShadow: `0 0 18px ${color}` }} />
    MARTIAL CODING
  </div>
);

/** Fills up to the start of the final hold, then stays full (the final frame is a still). */
const ProgressBar: React.FC<{ color: string; total: number }> = ({ color, total }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ position: "absolute", top: 84, left: SAFE.left, right: 1080 - SAFE.right, height: 6, borderRadius: 3, background: "rgba(255,255,255,0.12)" }}>
      <div style={{ width: `${Math.min(1, frame / Math.max(1, total - 1)) * 100}%`, height: "100%", borderRadius: 3, background: color, boxShadow: `0 0 12px ${color}` }} />
    </div>
  );
};

/** Poster frame used as the Drive thumbnail (and later the YouTube thumbnail): the same still the video ends on. */
export const Thumbnail: React.FC<VideoProps> = ({ storyboard }) => {
  const palette = PALETTES[storyboard.accent];
  return (
    <AbsoluteFill style={{ background: `linear-gradient(180deg, ${palette.bgTop}, ${palette.bgBottom})` }}>
      <Background2D palette={palette} />
      <Vignette />
      <GridFloor color={palette.primary} />
      <FinalCard storyboard={storyboard} palette={palette} settled />
      <BrandBug color={palette.primary} />
    </AbsoluteFill>
  );
};
