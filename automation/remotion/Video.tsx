import type React from "react";
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Background2D, Background3D } from "./components/Background3D";
import { Captions } from "./components/Captions";
import { IconTile, KineticText } from "./components/motion";
import type { VideoProps } from "./props";
import { SceneView } from "./scenes/Scenes";
import { FONT, PALETTES, SAFE } from "./theme";
import { TRANSITION_FRAMES } from "./timing";

export const MartialShort: React.FC<VideoProps> = ({ storyboard, timeline, narrationFile, sfxFile, enable3d }) => {
  const palette = PALETTES[storyboard.accent];
  const starts = timeline.scenes.map((s) => s.startFrame);
  return (
    <AbsoluteFill lang="en" style={{ background: `linear-gradient(180deg, ${palette.bgTop}, ${palette.bgBottom})`, overflow: "hidden" }}>
      {enable3d ? <Background3D palette={palette} sceneStarts={starts} /> : <Background2D palette={palette} />}
      <Vignette />
      <GridFloor color={palette.primary} />
      <ContentScrim />
      {storyboard.scenes.map((scene, i) => {
        const t = timeline.scenes[i];
        if (!t) return null;
        return (
          <Sequence key={i} from={t.startFrame} durationInFrames={t.durationFrames + (i < storyboard.scenes.length - 1 ? TRANSITION_FRAMES : 0)} layout="none">
            <SceneTransition duration={t.durationFrames} isLast={i === storyboard.scenes.length - 1}>
              <SceneView scene={scene} palette={palette} duration={t.durationFrames} />
            </SceneTransition>
          </Sequence>
        );
      })}
      <Captions words={timeline.words} palette={palette} />
      <BrandBug color={palette.primary} />
      <ProgressBar color={palette.primary} total={timeline.totalFrames} />
      {narrationFile && <Audio src={staticFile(narrationFile)} startFrom={0} volume={1} />}
      {sfxFile && <Audio src={staticFile(sfxFile)} volume={0.9} />}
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

const BrandBug: React.FC<{ color: string }> = ({ color }) => (
  <div
    style={{
      position: "absolute",
      top: 110,
      left: SAFE.left,
      display: "flex",
      alignItems: "center",
      gap: 14,
      fontFamily: FONT,
      fontWeight: 900,
      fontSize: 30,
      letterSpacing: 5,
      color: "rgba(255,255,255,0.85)",
    }}
  >
    <div style={{ width: 16, height: 16, borderRadius: 8, background: color, boxShadow: `0 0 16px ${color}` }} />
    MARTIAL CODING
  </div>
);

const ProgressBar: React.FC<{ color: string; total: number }> = ({ color, total }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ position: "absolute", top: 84, left: SAFE.left, right: 1080 - SAFE.right, height: 6, borderRadius: 3, background: "rgba(255,255,255,0.12)" }}>
      <div style={{ width: `${(frame / Math.max(1, total - 1)) * 100}%`, height: "100%", borderRadius: 3, background: color, boxShadow: `0 0 12px ${color}` }} />
    </div>
  );
};

/** Poster frame used as the Drive thumbnail (and later the YouTube thumbnail). */
export const Thumbnail: React.FC<VideoProps> = ({ storyboard }) => {
  const palette = PALETTES[storyboard.accent];
  const hook = storyboard.scenes[0];
  const { width } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 35%, ${palette.primary}55, ${palette.bgTop} 55%, ${palette.bgBottom})` }}>
      <Background2D palette={palette} />
      <Vignette />
      <GridFloor color={palette.primary} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 60, padding: 80, width }}>
        {hook?.type === "hook" && <IconTile name={hook.icon} size={260} palette={palette} progress={1} />}
        <KineticText text={storyboard.thumbnail_text.toLocaleUpperCase("en-US")} size={140} highlight={palette.primary} delay={-100} />
      </AbsoluteFill>
      <BrandBug color={palette.primary} />
    </AbsoluteFill>
  );
};
