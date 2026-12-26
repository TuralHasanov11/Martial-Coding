import type React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { blinkAmount, breath, hopAmount, mouthOpen, nodAmount, type SpokenWord } from "../avatar-motion";
import { AVATAR } from "../theme";

/**
 * The presenter: a cartoon of the channel's author (drawn from docs/avatar-cartoon.svg),
 * standing in the lower-left corner beside the subtitles. It talks along with the
 * narration's word timings, blinks, breathes, nods on emphasis words and hops on scene changes.
 */
export const Avatar: React.FC<{ words: readonly SpokenWord[]; sceneStarts: readonly number[]; endStart: number }> = ({ words, sceneStarts, endStart }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  const enter = spring({ frame: frame - 4, fps, config: { damping: 13, stiffness: 140 } });
  const exit = interpolate(frame, [endStart - 8, endStart + 4], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const hop = hopAmount(t, sceneStarts.map((s) => s / fps));
  const nod = nodAmount(t, words);
  const breathe = breath(t);

  const y = (1 - enter) * 340 + exit * 340 - hop * 18 + breathe * 2;
  return (
    <div
      style={{
        position: "absolute",
        left: AVATAR.left,
        top: AVATAR.top,
        width: AVATAR.width,
        height: AVATAR.width * (530 / 400),
        translate: `0px ${y}px`,
        opacity: Math.min(enter * 1.5, 1 - exit),
        filter: "drop-shadow(0 10px 22px rgba(0,0,0,0.55))",
        // The torso has no waist: fade it out instead of ending on a hard edge.
        maskImage: "linear-gradient(180deg, black 90%, transparent 100%)",
      }}
    >
      <Figure mouth={mouthOpen(t, words)} blink={blinkAmount(t)} nod={nod} breathe={breathe} sway={Math.sin(t * 1.3) * 1.2} />
    </div>
  );
};

const INK = "#0d0d1a";
const line = { stroke: INK, strokeWidth: 4, strokeLinejoin: "round" } as const;
const HAIR = "#1f1714";
const CREASE = "#bf835f";

/** The drawing itself; every moving part takes its pose from the props. */
const Figure: React.FC<{ mouth: number; blink: number; nod: number; breathe: number; sway: number }> = ({ mouth, blink, nod, breathe, sway }) => (
  <svg viewBox="0 40 400 530" width="100%" height="100%" style={{ overflow: "visible" }}>
    <defs>
      <linearGradient id="mcav-brand" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#a78bfa" />
        <stop offset="1" stopColor="#22d3ee" />
      </linearGradient>
      <linearGradient id="mcav-skin" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ebbd9c" />
        <stop offset="1" stopColor="#dca582" />
      </linearGradient>
      <linearGradient id="mcav-arm" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#eebf9e" />
        <stop offset="1" stopColor="#d39a76" />
      </linearGradient>
      <linearGradient id="mcav-tee" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#23222e" />
        <stop offset="1" stopColor="#121119" />
      </linearGradient>
    </defs>

    {/* torso: the chest rises a little with each breath */}
    <g transform={`translate(0 ${-breathe * 1.5})`}>
      <path d="M38 570 L50 410 C60 386 96 374 140 366 L162 356 L238 356 L260 366 C304 374 340 386 350 410 L362 570 Z" fill="url(#mcav-tee)" {...line} />
      <path d="M160 286 L160 360 C178 386 222 386 240 360 L240 286 Z" fill="#d49b78" {...line} />
      <path d="M160 328 C188 352 212 352 240 328 L240 298 L160 298 Z" fill="#b97f5f" opacity={0.6} />
      <path d="M154 360 C176 398 224 398 246 360" fill="none" stroke="#33313f" strokeWidth={9} strokeLinecap="round" />
      <text x="200" y="420" textAnchor="middle" fontFamily="Inter, Arial, sans-serif" fontWeight={900} fontSize={28} fill="url(#mcav-brand)">
        {"<MC>"}
      </text>
      <Arms />
    </g>

    <g transform={`rotate(${nod * 6 + sway} 200 330) translate(0 ${nod * 3})`}>
      <Head mouth={mouth} blink={blink} browLift={nod} />
    </g>
  </svg>
);

const Arms: React.FC = () => (
  <g>
    <g transform="translate(0 46)">
      <path d="M56 478 C120 468 220 466 314 470 L316 510 C220 514 120 516 62 514 Z" fill="#d39a76" {...line} />
    </g>
    <path d="M50 422 C34 456 38 512 58 548 L114 544 C104 506 102 462 108 426 Z" fill="url(#mcav-arm)" {...line} />
    <path d="M48 446 C42 470 44 494 50 512" fill="none" stroke="#fbd6bb" strokeWidth={4} strokeLinecap="round" opacity={0.8} />
    <path d="M350 422 C366 456 362 512 342 548 L286 544 C296 506 298 462 292 426 Z" fill="url(#mcav-arm)" {...line} />
    <path d="M352 446 C358 470 356 494 350 512" fill="none" stroke="#fbd6bb" strokeWidth={4} strokeLinecap="round" opacity={0.8} />
    <path d="M140 366 C98 372 66 382 54 402 L46 430 C66 440 92 440 112 432 L116 396 Z" fill="url(#mcav-tee)" {...line} />
    <path d="M260 366 C302 372 334 382 346 402 L354 430 C334 440 308 440 288 432 L284 396 Z" fill="url(#mcav-tee)" {...line} />
    <path d="M48 428 C68 437 92 437 110 430" fill="none" stroke="#33313f" strokeWidth={5} strokeLinecap="round" />
    <path d="M352 428 C332 437 308 437 290 430" fill="none" stroke="#33313f" strokeWidth={5} strokeLinecap="round" />
    <g transform="translate(0 46)">
      <path d="M348 452 C282 438 180 434 112 438 L110 476 C180 480 282 484 346 494 Z" fill="url(#mcav-arm)" {...line} />
      <path d="M300 452 C250 446 190 446 150 448" fill="none" stroke="#fbd6bb" strokeWidth={4} strokeLinecap="round" opacity={0.7} />
      <path d="M118 437 L142 436 L142 478 L118 477 Z" fill="url(#mcav-brand)" {...line} />
      <path d="M120 436 C96 430 72 432 62 444 C56 456 58 470 70 478 C86 482 104 480 120 476 Z" fill="url(#mcav-arm)" {...line} />
      <path d="M66 450 L94 450 M64 462 L94 462 M68 473 L94 472" stroke={CREASE} strokeWidth={3} strokeLinecap="round" />
    </g>
  </g>
);

const Head: React.FC<{ mouth: number; blink: number; browLift: number }> = ({ mouth, blink, browLift }) => (
  <g>
    <ellipse cx={117} cy={218} rx={15} ry={25} fill="#dca582" {...line} />
    <ellipse cx={283} cy={218} rx={15} ry={25} fill="#dca582" {...line} />
    <path d="M286 206 C279 212 279 226 286 232" fill="none" stroke="#b97f5f" strokeWidth={3} strokeLinecap="round" />
    <path d="M120 168 C120 106 280 106 280 168 L280 236 C280 264 268 288 248 306 C234 318 220 325 200 325 C180 325 166 318 152 306 C132 288 120 264 120 236 Z" fill="url(#mcav-skin)" {...line} />
    <ellipse cx={148} cy={252} rx={14} ry={8} fill="#e58f7a" opacity={0.25} />
    <ellipse cx={252} cy={252} rx={14} ry={8} fill="#e58f7a" opacity={0.25} />

    {/* hair: tapered sides, short top combed to one side with the fringe over the forehead */}
    <path d="M121 206 C117 180 118 160 124 146 L136 152 L134 206 Z" fill="#2a1f1a" opacity={0.6} />
    <path d="M280 204 C284 180 284 160 278 144 L266 146 L268 204 Z" fill="#2a1f1a" opacity={0.6} />
    <path d="M124 190 C114 156 116 122 134 100 C156 76 206 68 244 76 C276 84 294 110 288 146 L282 152 C278 140 270 134 262 134 C236 132 200 136 172 144 C154 150 140 160 132 176 Z" fill={HAIR} {...line} />
    <path d="M266 100 C236 88 196 90 160 104" fill="none" stroke="#3b2d26" strokeWidth={4} strokeLinecap="round" />
    <path d="M272 118 C240 106 200 108 166 122" fill="none" stroke="#3b2d26" strokeWidth={3.5} strokeLinecap="round" />
    <path d="M238 86 C210 80 176 84 148 98" fill="none" stroke="#3b2d26" strokeWidth={3} strokeLinecap="round" />

    <g transform={`translate(0 ${-browLift * 6})`} fill={HAIR}>
      <path d="M138 188 C152 180 172 179 188 182 L187 193 C172 191 154 192 140 197 Z" />
      <path d="M262 188 C248 180 228 179 212 182 L213 193 C228 191 246 192 260 197 Z" />
    </g>

    <g transform={`translate(0 212) scale(1 ${1 - blink * 0.92}) translate(0 -212)`}>
      <Eye cx={165} />
      <Eye cx={235} />
    </g>

    <path d="M198 220 C195 236 188 248 193 255 C198 259 206 259 210 255" fill="none" stroke="#a8694d" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
    <Mouth open={mouth} />
  </g>
);

/** One eye with its heavy, relaxed upper lid; `cx` is the iris centre. */
const Eye: React.FC<{ cx: number }> = ({ cx }) => {
  const x = (dx: number) => cx + dx;
  return (
    <g>
      <path d={`M${x(-19)} 212 C${x(-11)} 203 ${x(11)} 203 ${x(17)} 212 C${x(11)} 220 ${x(-11)} 220 ${x(-19)} 212 Z`} fill="#fbf7f2" />
      <circle cx={cx} cy={213} r={7.5} fill="#5a3a26" />
      <circle cx={cx} cy={213} r={3.6} fill="#120c09" />
      <circle cx={x(2.5)} cy={210.5} r={1.8} fill="#fff" />
      <path d={`M${x(-25)} 198 L${x(23)} 198 L${x(19)} 210 C${x(12)} 205 ${x(-12)} 205 ${x(-21)} 210 Z`} fill="#e6b593" />
      <path d={`M${x(-21)} 210 C${x(-12)} 205 ${x(12)} 205 ${x(19)} 210`} fill="none" stroke={HAIR} strokeWidth={4.5} strokeLinecap="round" />
    </g>
  );
};

/** Closed: the resting smile line. Open: a rounded mouth whose height follows `open` (0..1). */
const Mouth: React.FC<{ open: number }> = ({ open }) => {
  if (open < 0.12) {
    return (
      <g>
        <path d="M180 287 C192 291 208 291 220 287" fill="none" stroke="#7d3f35" strokeWidth={4} strokeLinecap="round" />
        <path d="M188 297 C196 300 204 300 212 297" fill="none" stroke="#b97f5f" strokeWidth={3} strokeLinecap="round" />
      </g>
    );
  }
  const h = 4 + open * 14;
  const w = 20 - open * 4;
  return (
    <g>
      <path d={`M${200 - w} 287 C${200 - w} ${287 + h} ${200 + w} ${287 + h} ${200 + w} 287 C${200 + w * 0.5} 284 ${200 - w * 0.5} 284 ${200 - w} 287 Z`} fill="#5a2424" stroke="#7d3f35" strokeWidth={3.5} strokeLinejoin="round" />
      {open > 0.45 && <ellipse cx={200} cy={287 + h * 0.62} rx={w * 0.5} ry={h * 0.22} fill="#c75b5b" />}
    </g>
  );
};
