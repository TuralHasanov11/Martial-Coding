// Config for the Remotion CLI (`npm run studio`). Programmatic renders in
// src/render/render.ts pass the same options explicitly, because this file
// is not read by @remotion/renderer.
import { Config } from "@remotion/cli/config";

Config.setVideoImageFormat("jpeg");
Config.setChromiumOpenGlRenderer("angle");
