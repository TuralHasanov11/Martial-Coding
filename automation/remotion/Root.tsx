import type React from "react";
import { useEffect, useState } from "react";
import { Composition, continueRender, delayRender } from "remotion";
import { sampleProps } from "./sample";
import type { VideoProps } from "./props";
import { FPS, HEIGHT, WIDTH } from "./theme";
import { MartialShort, Thumbnail } from "./Video";

/** Blocks rendering until the bundled fonts are ready, so no frame uses a fallback font. */
const FontGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [handle] = useState(() => delayRender("Loading fonts"));
  useEffect(() => {
    document.fonts.ready.then(() => continueRender(handle));
  }, [handle]);
  return <>{children}</>;
};

const WithFonts = <P extends object>(C: React.FC<P>): React.FC<P> => {
  const Wrapped: React.FC<P> = (props) => (
    <FontGate>
      <C {...props} />
    </FontGate>
  );
  return Wrapped;
};

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="MartialShort"
      component={WithFonts(MartialShort)}
      width={WIDTH}
      height={HEIGHT}
      fps={FPS}
      durationInFrames={sampleProps.timeline.totalFrames}
      defaultProps={sampleProps as VideoProps}
      calculateMetadata={({ props }) => ({ durationInFrames: props.timeline.totalFrames, fps: props.timeline.fps })}
    />
    <Composition
      id="Thumbnail"
      component={WithFonts(Thumbnail)}
      width={WIDTH}
      height={HEIGHT}
      fps={FPS}
      durationInFrames={1}
      defaultProps={sampleProps as VideoProps}
    />
  </>
);
