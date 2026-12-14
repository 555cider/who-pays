import React, { memo } from 'react';
import { CharacterSprite } from '../../components/character/MemberCharacter';
import type { Mood } from '../../data/roster';
import type { Participant } from '../../types';

/** The fixed parts of the prize wheel (stand, rim, hub, pointer) and the numbers that place them on the field. */

export const TAU = Math.PI * 2;
/** Wheel drawing units: the colored face has radius `FACE`, the rim reaches `RIM`, the pointer pivots at `PIVOT` */
export const FACE = 100;
export const RIM = 113;
export const PIVOT = 124;
const HUB = 19;
/** Pegs stand on the slice borders at this radius; the pointer's tip reaches a little past them */
export const PEG = 95;
export const BULBS = 28;

/** Slice colors, ordered so neighbours contrast; deep enough for white names */
export const PALETTE = [
  '#E5384F',
  '#1E88E5',
  '#F59F0A',
  '#7C4DDB',
  '#12A37B',
  '#EC5A9C',
  '#2F55C8',
  '#F0702C',
  '#0E9FB5',
  '#B23AB8',
  '#6BA51F',
  '#C2365A',
];

/** Angle clockwise from 12 o'clock → SVG point */
const pt = (a: number, r: number) => `${(Math.sin(a) * r).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}`;

export function slicePath(start: number, width: number, r = FACE) {
  if (width <= 1e-4) return '';
  if (width >= TAU - 1e-4) return `M ${pt(0, r)} A ${r} ${r} 0 1 1 ${pt(Math.PI, r)} A ${r} ${r} 0 1 1 ${pt(0, r)} Z`;
  return `M 0 0 L ${pt(start, r)} A ${r} ${r} 0 ${width > Math.PI ? 1 : 0} 1 ${pt(start + width, r)} Z`;
}

/** Rough text width in em: Hangul/CJK ≈ 1em, others ≈ 0.62em */
export function emWidth(s: string) {
  let w = 0;
  for (const ch of s) w += /[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af]/.test(ch) ? 1 : 0.62;
  return w;
}

/** Largest size up to `max` that fits `width`; below `min` the name is cut instead */
export function fitText(text: string, width: number, max: number, min: number) {
  const fs = Math.min(Math.max(max, min), width / Math.max(1, emWidth(text)));
  if (fs >= min) return { text, fs };
  const chars = [...text];
  while (chars.length > 1 && (emWidth(chars.join('')) + 0.62) * min > width) chars.pop();
  return { text: `${chars.join('')}…`, fs: min };
}

/**
 * Where a slice's character stands: in the circle that fits the slice between hub and rim. `r` = its distance from
 * the wheel's centre, `s` = its size, 1 for the half wheel of the last two. The only one left moves to the middle.
 */
export function seatOf(slices: number) {
  if (slices <= 1) return { r: 0, s: 1.3 };
  const sin = Math.sin(Math.PI / slices);
  const fit = Math.min((FACE * sin) / (1 + sin), FACE * 0.4);
  return { r: FACE - fit * 1.04, s: fit / (FACE * 0.4) };
}

/**
 * The scene in field pixels. Wide field: the wheel fills the height and its pointer comes in from the left, held out
 * toward the person it points at. Tall field (phone): the person stands over the wheel and the pointer hangs down.
 */
export interface WheelScene {
  wide: boolean;
  /** Pixels per wheel unit */
  u: number;
  cx: number;
  cy: number;
  /** Direction of the pointer seen from the wheel's centre (radians clockwise from 12 o'clock) */
  at: number;
  /** Where the camera closes in: the pointer's tip */
  tip: { x: number; y: number };
  /** The person's box: left, top, width, height */
  guest: { x: number; y: number; w: number; h: number };
  /** Field height */
  h: number;
}

export function sceneOf(w: number, h: number): WheelScene {
  const wide = w > h * 1.36;
  if (wide) {
    const ro = h * 0.468;
    const u = ro / RIM;
    const arm = (PIVOT + 8 - RIM) * u;
    const col = Math.min(w - 2 * ro - arm, ro * 1.6);
    const x = (w - col - arm - 2 * ro) / 2;
    const cx = x + col + arm + ro;
    const cy = h * 0.474;
    return { wide, u, cx, cy, at: -Math.PI / 2, tip: { x: cx - PEG * u, y: cy }, guest: { x, y: 0, w: col, h }, h };
  }
  const strip = Math.min(h * 0.24, 130);
  const ro = Math.min((h - strip) / 2.26, w * 0.47);
  const u = ro / RIM;
  const cy = strip + (PIVOT + 8) * u;
  return { wide, u, cx: w / 2, cy, at: 0, tip: { x: w / 2, y: cy - PEG * u }, guest: { x: 0, y: 0, w, h: strip }, h };
}

const BOX = 130;
const box = (u: number): React.CSSProperties => ({
  left: -BOX * u,
  top: -BOX * u,
  width: 2 * BOX * u,
  height: 2 * BOX * u,
});

/** An SVG layer centred on the wheel, in wheel units */
export const WheelSvg: React.FC<{ u: number; children: React.ReactNode }> = ({ u, children }) => (
  <svg
    viewBox={`${-BOX} ${-BOX} ${2 * BOX} ${2 * BOX}`}
    className="absolute overflow-visible"
    style={box(u)}
    aria-hidden
  >
    {children}
  </svg>
);

/** A-frame and the glow behind the wheel */
export const WheelStand: React.FC<{ u: number }> = memo(({ u }) => (
  <WheelSvg u={u}>
    <defs>
      <radialGradient id="wheel-glow">
        <stop offset="0.6" stopColor="#FFC85A" stopOpacity="0.6" />
        <stop offset="1" stopColor="#FFC85A" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="wheel-wood" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#8A4B25" />
        <stop offset="0.5" stopColor="#C27A3E" />
        <stop offset="1" stopColor="#6E3A1C" />
      </linearGradient>
    </defs>
    <circle r="150" fill="url(#wheel-glow)" />
    <ellipse cy="121" rx="112" ry="7" fill="#07030F" opacity="0.55" />
    <path d="M-10 0 L10 0 L-62 121 L-86 121 Z" fill="url(#wheel-wood)" stroke="#3A1D0E" strokeWidth="1.6" />
    <path d="M-10 0 L10 0 L86 121 L62 121 Z" fill="url(#wheel-wood)" stroke="#3A1D0E" strokeWidth="1.6" />
  </WheelSvg>
));

/** The rim ring with its bulb sockets, and the hub: nothing here turns */
export const WheelFrame: React.FC<{ u: number }> = memo(({ u }) => (
  <WheelSvg u={u}>
    <defs>
      <linearGradient id="wheel-rim" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#E0304A" />
        <stop offset="0.5" stopColor="#B3142F" />
        <stop offset="1" stopColor="#7A0A22" />
      </linearGradient>
      <linearGradient id="wheel-gold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FFF0B8" />
        <stop offset="0.45" stopColor="#F5B62E" />
        <stop offset="1" stopColor="#A8650F" />
      </linearGradient>
      <radialGradient id="wheel-hub" cx="0.4" cy="0.32" r="0.75">
        <stop offset="0" stopColor="#FFF6D2" />
        <stop offset="0.45" stopColor="#F8C445" />
        <stop offset="1" stopColor="#A3600C" />
      </radialGradient>
      <radialGradient id="wheel-shade">
        <stop offset="0.72" stopColor="#1B0620" stopOpacity="0" />
        <stop offset="1" stopColor="#1B0620" stopOpacity="0.35" />
      </radialGradient>
    </defs>
    {/* the rim's shadow on the face, then the rim: red between two gold bands */}
    <circle r={FACE} fill="url(#wheel-shade)" />
    <circle r={(FACE + RIM) / 2} fill="none" stroke="url(#wheel-rim)" strokeWidth={RIM - FACE} />
    <circle r={FACE} fill="none" stroke="url(#wheel-gold)" strokeWidth="2.6" />
    <circle r={RIM - 1} fill="none" stroke="url(#wheel-gold)" strokeWidth="3.4" />
    <circle r={RIM + 0.8} fill="none" stroke="#4A0A1A" strokeWidth="1" />
    {Array.from({ length: BULBS }, (_, i) => {
      const [x, y] = pt((i / BULBS) * TAU, (FACE + RIM) / 2).split(' ');
      return <circle key={i} cx={x} cy={y} r="2.9" fill="#7C4A1B" stroke="#4A0A1A" strokeWidth="0.8" />;
    })}
    <circle r={HUB} cy="1.6" fill="#1B0620" opacity="0.4" />
    <circle r={HUB} fill="url(#wheel-hub)" stroke="#7A430A" strokeWidth="1.2" />
    <circle r={HUB * 0.74} fill="#C91F3C" stroke="#FFE9A8" strokeWidth="1.4" />
    <path
      d={`M${Array.from({ length: 10 }, (_, i) => pt((i / 10) * TAU, i % 2 ? HUB * 0.25 : HUB * 0.56)).join(' L')} Z`}
      fill="#FFE08A"
      stroke="#8A4E0B"
      strokeWidth="0.8"
      strokeLinejoin="round"
    />
  </WheelSvg>
));

/** The foot in front of the rim, striped like a market awning */
export const WheelPlinth: React.FC<{ u: number }> = memo(({ u }) => (
  <WheelSvg u={u}>
    <path d="M-66 106 H66 L74 124 H-74 Z" fill="#F6E7C6" stroke="#4A1426" strokeWidth="1.6" strokeLinejoin="round" />
    {[-3, -1, 1, 3].map((i) => (
      <path key={i} d={`M${i * 14.6 - 7.3} 106 h14.6 L${(i * 14.6 + 7.3) * 1.13} 124 h-16.5 Z`} fill="#D92B45" />
    ))}
    <rect x="-70" y="103" width="140" height="5.5" rx="2.7" fill="url(#wheel-gold)" stroke="#6E3A0A" strokeWidth="1" />
  </WheelSvg>
));

/** Hangs from its pivot above the rim, tip on the pegs; the caller turns it around (0, -PIVOT) */
export const WheelPointer: React.FC = memo(() => (
  <>
    <defs>
      <linearGradient id="wheel-pointer" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#FFFFFF" />
        <stop offset="0.5" stopColor="#FFE08A" />
        <stop offset="1" stopColor="#E08A12" />
      </linearGradient>
    </defs>
    <path
      d={`M-10 ${-PIVOT} A10 10 0 0 1 10 ${-PIVOT} Q9 ${-PIVOT + 12} 0 ${-PEG + 6} Q-9 ${-PIVOT + 12} -10 ${-PIVOT} Z`}
      fill="url(#wheel-pointer)"
      stroke="#3A1206"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <circle cy={-PIVOT} r="4.6" fill="#C91F3C" stroke="#3A1206" strokeWidth="1.4" />
    <circle cx="-1.3" cy={-PIVOT - 1.3} r="1.3" fill="#FFD3DA" />
  </>
));

/** The little round stage the person at the pointer stands on, in a soft cone of light */
export const GuestStage: React.FC<{ w: number; y: number; h: number }> = memo(({ w, y, h }) => {
  const rx = w * 0.47;
  const ry = rx * 0.24;
  const cx = w / 2;
  const deep = h * 0.13;
  return (
    <svg className="absolute inset-0 w-full h-full overflow-visible" aria-hidden>
      <defs>
        <linearGradient id="wheel-cone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.1" stopColor="#FFE7A6" stopOpacity="0" />
          <stop offset="0.45" stopColor="#FFE7A6" stopOpacity="0.32" />
          <stop offset="1" stopColor="#FFE7A6" stopOpacity="0.12" />
        </linearGradient>
        <linearGradient id="wheel-drum" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7A0A22" />
          <stop offset="0.4" stopColor="#D92B45" />
          <stop offset="1" stopColor="#6A081C" />
        </linearGradient>
      </defs>
      <path
        d={`M${cx - rx * 0.3} ${-h * 0.1} H${cx + rx * 0.3} L${cx + rx} ${y} H${cx - rx} Z`}
        fill="url(#wheel-cone)"
      />
      <path
        d={`M${cx - rx} ${y} v${deep} a${rx} ${ry} 0 0 0 ${rx * 2} 0 v${-deep} Z`}
        fill="url(#wheel-drum)"
        stroke="#3A0612"
        strokeWidth="2"
      />
      <ellipse cx={cx} cy={y} rx={rx} ry={ry} fill="#F5B62E" stroke="#3A0612" strokeWidth="2" />
      <ellipse cx={cx} cy={y - ry * 0.06} rx={rx * 0.9} ry={ry * 0.84} fill="#FFE9B8" />
    </svg>
  );
});

/** A member's character that only re-renders when its face changes (the HUD timer re-renders the game 10×/s) */
export const Snack: React.FC<{ p: Participant; mood: Mood; crown?: boolean }> = memo(({ p, mood, crown }) => (
  <CharacterSprite character={p.character} color={p.color} accessory={p.accessory} mood={mood} crown={crown} />
));

/** Thick dark edge around white names; `text-shadow` so old TV browsers draw it too */
export const OUTLINE: React.CSSProperties = {
  textShadow: Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * TAU;
    return `${(Math.cos(a) * 0.1).toFixed(3)}em ${(Math.sin(a) * 0.1).toFixed(3)}em 0 #24102E`;
  }).join(','),
};
