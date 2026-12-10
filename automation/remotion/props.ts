import type { Timeline } from "../src/captions/timeline";
import type { Storyboard } from "../src/storyboard/schema";

/** Input props of the MartialShort composition (serialized to JSON by the renderer). */
export interface VideoProps {
  storyboard: Storyboard;
  timeline: Timeline;
  /** File names inside the bundle's public dir, or null for a silent preview. */
  narrationFile: string | null;
  sfxFile: string | null;
  /** Render the WebGL 3D background (disable for fast previews). */
  enable3d: boolean;
  [key: string]: unknown;
}
