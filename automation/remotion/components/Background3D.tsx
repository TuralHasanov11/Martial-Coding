import { ThreeCanvas } from "@remotion/three";
import type React from "react";
import { useMemo } from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { Color } from "three";
import type { Palette } from "../theme";

/** Deterministic pseudo-random in [0,1) from an integer. */
const rnd = (i: number) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

interface Floater {
  kind: "octa" | "box" | "tetra" | "torus";
  pos: [number, number, number];
  scale: number;
  speed: number;
  phase: number;
}

/**
 * Persistent 3D layer behind all scenes: a slowly orbiting camera around a
 * wireframe icosahedron "core" and glossy floating primitives. Every scene cut
 * sends a pulse through the scene (scale + spin burst) so the 3D world reacts
 * to the edit.
 */
export const Background3D: React.FC<{ palette: Palette; sceneStarts: number[] }> = ({ palette, sceneStarts }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const t = frame / fps;

  const lastCut = [...sceneStarts].reverse().find((s) => s <= frame) ?? 0;
  const sinceCut = (frame - lastCut) / fps;
  const pulse = Math.exp(-sinceCut * 3.2);

  const floaters = useMemo<Floater[]>(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        kind: (["octa", "box", "tetra", "torus"] as const)[i % 4]!,
        pos: [(rnd(i) - 0.5) * 9, (rnd(i + 50) - 0.5) * 15, -2 - rnd(i + 100) * 7],
        scale: 0.12 + rnd(i + 150) * 0.3,
        speed: 0.2 + rnd(i + 200) * 0.6,
        phase: rnd(i + 250) * Math.PI * 2,
      })),
    [],
  );

  const primary = useMemo(() => new Color(palette.primary), [palette.primary]);
  const secondary = useMemo(() => new Color(palette.secondary), [palette.secondary]);
  // Gentle sway (not a full orbit), so floaters never pass right in front of the camera.
  const camAngle = Math.sin(t * 0.15) * 0.45;
  const camZ = 10 - pulse * 0.6;
  const coreScale = 2.3 + pulse * 0.3 + Math.sin(t * 1.3) * 0.05;
  const coreY = interpolate(Math.sin(t * 0.5), [-1, 1], [2.4, 3.0]);

  return (
    <ThreeCanvas
      width={width}
      height={height}
      style={{ position: "absolute", inset: 0 }}
      gl={{ alpha: true, antialias: true }}
      camera={{ fov: 50, position: [0, 0, 10] }}
    >
      <fog attach="fog" args={[palette.bgBottom, 7, 18]} />
      <ambientLight intensity={0.35} />
      <pointLight position={[5, 6, 6]} intensity={70} color={primary} />
      <pointLight position={[-6, -4, 4]} intensity={45} color={secondary} />
      <directionalLight position={[0, 5, 8]} intensity={0.8} />
      {/* The core stays outside the orbiting group so it never swings in front of the camera. */}
      <mesh position={[0, coreY, camZ - 13]} rotation={[t * 0.25 + pulse, t * 0.35 + pulse * 1.5, 0]} scale={coreScale}>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color={primary} emissive={primary} emissiveIntensity={0.5 + pulse} wireframe transparent opacity={0.4} />
      </mesh>
      <mesh position={[0, coreY, camZ - 13]} rotation={[-t * 0.2, t * 0.15, 0]} scale={coreScale * 0.62}>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color={secondary} metalness={0.85} roughness={0.3} emissive={secondary} emissiveIntensity={0.05} transparent opacity={0.55} />
      </mesh>
      <group rotation={[0, camAngle, 0]} position={[0, 0, camZ - 10]}>
        {floaters.map((f, i) => {
          const y = f.pos[1] + Math.sin(t * f.speed + f.phase) * 0.6;
          const rot = t * f.speed + f.phase + pulse * 2;
          const color = i % 2 ? primary : secondary;
          return (
            <mesh key={i} position={[f.pos[0], y, f.pos[2]]} rotation={[rot, rot * 0.7, 0]} scale={f.scale * (1 + pulse * 0.25)}>
              {f.kind === "octa" && <octahedronGeometry args={[1, 0]} />}
              {f.kind === "box" && <boxGeometry args={[1.2, 1.2, 1.2]} />}
              {f.kind === "tetra" && <tetrahedronGeometry args={[1, 0]} />}
              {f.kind === "torus" && <torusGeometry args={[0.8, 0.28, 12, 32]} />}
              <meshStandardMaterial color={color} metalness={0.7} roughness={0.3} emissive={color} emissiveIntensity={0.12} />
            </mesh>
          );
        })}
      </group>
    </ThreeCanvas>
  );
};

/** Cheap 2D fallback used for fast previews (no WebGL). */
export const Background2D: React.FC<{ palette: Palette }> = ({ palette }) => {
  const frame = useCurrentFrame();
  const a = frame * 0.4;
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            width: 900,
            height: 900,
            borderRadius: "50%",
            left: 90 + Math.sin((a + i * 120) * (Math.PI / 180)) * 260,
            top: 300 + i * 420 + Math.cos((a + i * 90) * (Math.PI / 180)) * 160,
            background: `radial-gradient(circle, ${i % 2 ? palette.secondary : palette.primary}44, transparent 65%)`,
            filter: "blur(30px)",
          }}
        />
      ))}
    </div>
  );
};
